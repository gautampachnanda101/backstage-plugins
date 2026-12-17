#!/usr/bin/env node
/**
 * Checks what the publisher sent to the Confluence stub, and what the stub answered, against Atlassian's published
 * OpenAPI definitions (CONF-STUB-3). The definitions are downloaded by the caller and never committed.
 *
 *   node scripts/check-confluence-contract.mjs <exchanges.json> <openapi-v1.json> <openapi-v2.json>
 */
import Ajv from 'ajv';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/**
 * OpenAPI schemas as JSON Schema: `oneOf` becomes `anyOf`, because Atlassian's alternatives overlap, and `nullable`
 * without a type, which no value needs, is dropped.
 */
function plain(node) {
  if (Array.isArray(node)) return node.map(plain);
  if (!node || typeof node !== 'object') return node;
  const out = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === 'discriminator' || key === 'xml') continue;
    if (key === 'nullable' && !node.type) continue;
    out[key === 'oneOf' ? 'anyOf' : key] = plain(value);
  }
  return out;
}

const follow = (doc, node) =>
  node?.$ref
    ? node.$ref
        .slice(2)
        .split('/')
        .reduce((at, key) => at?.[key], doc)
    : node;

/** The definition's path that matches, preferring the one with the most fixed segments. */
function operationFor(definitions, { method, path }) {
  const v2 = path.startsWith('/api/v2/');
  const doc = v2 ? definitions.v2 : definitions.v1;
  const wanted = (v2 ? path.slice('/api/v2'.length) : `/wiki${path}`).split(
    '/',
  );
  let best;
  for (const [template, item] of Object.entries(doc.paths)) {
    const parts = template.split('/');
    if (parts.length !== wanted.length) continue;
    let fixed = 0;
    const fits = parts.every((part, at) => {
      if (part.startsWith('{')) return true;
      fixed++;
      return part === wanted[at];
    });
    const operation = item[method.toLowerCase()];
    if (fits && operation && (!best || fixed > best.fixed)) {
      best = {
        doc,
        operation,
        fixed,
        parameters: [
          ...(item.parameters ?? []),
          ...(operation.parameters ?? []),
        ].map(p => follow(doc, p)),
      };
    }
  }
  return best;
}

function validate(doc, schema, value) {
  const ajv = new Ajv({ strict: false, validateFormats: false });
  const root = plain({ ...schema, components: doc.components });
  try {
    const check = ajv.compile(root);
    return check(value) ? undefined : ajv.errorsText(check.errors);
  } catch (error) {
    return `the definition could not be read: ${error.message}`;
  }
}

function problemsOf(definitions, exchange) {
  const found = operationFor(definitions, exchange);
  if (!found) return ['is not an operation in the definitions'];
  const { doc, operation, parameters } = found;
  const problems = [];

  const inQuery = parameters.filter(p => p.in === 'query');
  for (const name of Object.keys(exchange.query)) {
    if (!inQuery.some(p => p.name === name))
      problems.push(`query parameter "${name}" is not defined`);
  }
  for (const p of inQuery) {
    if (p.required && !(p.name in exchange.query))
      problems.push(`query parameter "${p.name}" is required`);
  }

  const wanted = follow(doc, operation.requestBody);
  const content = Object.values(wanted?.content ?? {})[0];
  if (content?.schema) {
    if (exchange.body === undefined) problems.push('request body is missing');
    else {
      const multipart = Boolean(wanted.content['multipart/form-data']);
      const schema = follow(doc, content.schema);
      // multipart values are only recorded by name, so only the names are checked
      const error = validate(
        doc,
        multipart ? { type: 'object', required: schema.required } : schema,
        exchange.body,
      );
      if (error) problems.push(`request body: ${error}`);
      if (schema.properties && !Array.isArray(exchange.body)) {
        for (const name of Object.keys(exchange.body)) {
          if (!(name in schema.properties))
            problems.push(`request field "${name}" is not defined`);
        }
      }
    }
  }

  const answer = follow(doc, operation.responses?.[exchange.status]);
  if (!answer) problems.push(`status ${exchange.status} is not defined`);
  const schema = answer?.content?.['application/json']?.schema;
  if (schema && exchange.status < 300) {
    const error = validate(doc, schema, exchange.response);
    if (error) problems.push(`response: ${error}`);
  }
  return problems;
}

/** Every difference, once, as "METHOD path: what is wrong". */
export function checkExchanges(definitions, exchanges) {
  return [
    ...new Set(
      exchanges.flatMap(e =>
        problemsOf(definitions, e).map(p => `${e.method} ${e.path}: ${p}`),
      ),
    ),
  ];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [exchanges, v1, v2] = process.argv
    .slice(2)
    .map(file => JSON.parse(readFileSync(file, 'utf8')));
  const problems = checkExchanges({ v1, v2 }, exchanges);
  problems.forEach(p => console.log(p));
  console.log(
    `${exchanges.length} exchanges checked, ${problems.length} difference(s)`,
  );
  process.exit(problems.length ? 1 : 0);
}

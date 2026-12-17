import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkExchanges } from './check-confluence-contract.mjs';

const json = schema => ({ content: { 'application/json': { schema } } });
const id = { name: 'id', in: 'path', required: true };

const definitions = {
  v2: {
    paths: {
      '/pages': {
        post: {
          requestBody: { $ref: '#/components/requestBodies/PageCreate' },
          responses: {
            200: json({ $ref: '#/components/schemas/Page' }),
            400: {},
          },
        },
      },
      '/pages/{id}': {
        get: {
          parameters: [id, { name: 'body-format', in: 'query' }],
          responses: { 200: json({ $ref: '#/components/schemas/Page' }) },
        },
      },
    },
    components: {
      requestBodies: {
        PageCreate: json({
          type: 'object',
          required: ['spaceId'],
          properties: {
            spaceId: { type: 'string' },
            // two shapes that both match a plain body, as Atlassian's do
            body: {
              oneOf: [
                { type: 'object', properties: { value: { type: 'string' } } },
                { type: 'object' },
              ],
            },
            owner: { nullable: true },
          },
        }),
      },
      schemas: {
        Page: {
          type: 'object',
          required: ['id'],
          properties: { id: { type: 'string' } },
        },
      },
    },
  },
  v1: {
    paths: {
      '/wiki/rest/api/content/{id}/child/attachment': {
        put: {
          parameters: [id, { name: 'kind', in: 'query', required: true }],
          requestBody: {
            content: {
              'multipart/form-data': {
                schema: { type: 'object', required: ['file', 'minorEdit'] },
              },
            },
          },
          responses: { 200: {} },
        },
      },
    },
  },
};

const exchange = over => ({
  method: 'POST',
  path: '/api/v2/pages',
  query: {},
  body: { spaceId: '1', body: { value: 'x' }, owner: 'a' },
  status: 200,
  response: { id: '1' },
  ...over,
});

const problems = over => checkExchanges(definitions, [exchange(over)]);

test('T-CONF-STUB-4 accepts exchanges that follow the definitions', () => {
  assert.deepEqual(problems(), []);
  assert.deepEqual(
    problems({
      method: 'GET',
      path: '/api/v2/pages/7',
      query: { 'body-format': 'storage' },
      body: undefined,
    }),
    [],
  );
});

test('T-CONF-STUB-4 names an operation, parameter, status or field that is not defined', () => {
  const cases = [
    [{ path: '/api/v2/nothing' }, /is not an operation/],
    [{ method: 'DELETE' }, /is not an operation/],
    [{ query: { nope: '1' } }, /query parameter "nope" is not defined/],
    [{ body: { spaceId: '1', extra: 1 } }, /field "extra" is not defined/],
    [{ status: 201 }, /status 201 is not defined/],
    [{ body: { spaceId: 5 } }, /request body.*spaceId.*string/],
    [{ body: undefined }, /request body is missing/],
    [{ response: {} }, /response.*id/],
  ];
  for (const [over, expected] of cases) {
    const found = problems(over);
    assert.match(found.join('\n'), expected, JSON.stringify(over));
  }
});

test('T-CONF-STUB-4 checks multipart field names and required query parameters', () => {
  const found = problems({
    method: 'PUT',
    path: '/rest/api/content/9/child/attachment',
    body: { file: 'sent' },
    response: undefined,
  }).join('\n');
  assert.match(found, /query parameter "kind" is required/);
  assert.match(found, /request body.*minorEdit/);
});

test('T-CONF-STUB-4 an error answer is checked for its status only', () => {
  assert.deepEqual(problems({ status: 400, response: { any: 'thing' } }), []);
});

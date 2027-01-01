#!/usr/bin/env node
/**
 * A Confluence on this machine only (CONF-STUB-4): the contract-checked stub of the tests, served over HTTP, with a
 * plain preview of what was published. The preview is not Confluence's own rendering.
 *
 *   yarn demo:confluence     then open http://localhost:8099/wiki/preview
 */
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { getResponse } from 'msw';
import { ConfluenceStub } from '../plugins/decision-records-backend-module-confluence/src/__testUtils__/confluenceStub.ts';

const escape = text =>
  String(text).replace(
    /[&<>"]/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]),
  );

const MACRO =
  /<ac:structured-macro ac:name="([^"]+)"[^>]*>((?:(?!<ac:structured-macro)[\s\S])*?)<\/ac:structured-macro>/;

/** Storage format as ordinary HTML, near enough to read a page. */
export function preview(storage, pageId) {
  let html = storage.replace(
    /<ac:image([^>]*)><ri:attachment ri:filename="([^"]*)"\s*\/><\/ac:image>/g,
    (_, attributes, file) =>
      `<img alt="${
        /ac:alt="([^"]*)"/.exec(attributes)?.[1] ?? ''
      }" src="/wiki/preview/attachments/${pageId}/${file}">`,
  );
  for (let at = MACRO.exec(html); at; at = MACRO.exec(html)) {
    const [whole, name, inside] = at;
    const code = /<!\[CDATA\[([\s\S]*)\]\]>/.exec(inside);
    const rich = /<ac:rich-text-body>([\s\S]*)<\/ac:rich-text-body>/.exec(
      inside,
    );
    let shown = `<p><em>Confluence draws the "${escape(
      name,
    )}" macro here.</em></p>`;
    if (code)
      shown = `<pre>${escape(
        code[1].replaceAll(']]]]><![CDATA[>', ']]>'),
      )}</pre>`;
    else if (rich) shown = `<aside>${rich[1]}</aside>`;
    html = html.replace(whole, () => shown);
  }
  return html.replace(/<\/?(?:ac|ri):[^>]*>/g, '');
}

const STYLE = `body{font:15px/1.6 system-ui,sans-serif;max-width:60rem;margin:2rem auto;padding:0 1rem}
img{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #bbb;padding:.3rem .6rem;text-align:left}
pre{background:#f4f5f7;padding:.8rem;overflow:auto}aside{background:#e9f2ff;padding:.2rem 1rem}`;

const document = (title, body) =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><title>${escape(
    title,
  )}</title><style>${STYLE}</style><body>
<p><a href="/wiki/preview">All pages</a> · local preview, not Confluence's own rendering</p><h1>${escape(
    title,
  )}</h1>${body}`;

/** The pages below `parent`, in the order the publisher left them. */
function tree(stub, parent) {
  const children = [...stub.pages.values()]
    .filter(p => p.parentId === parent)
    .sort((a, b) => a.position - b.position);
  if (!children.length) return '';
  return `<ul>${children
    .map(
      p =>
        `<li><a href="/wiki/preview/pages/${p.id}">${escape(p.title)}</a>${tree(
          stub,
          p.id,
        )}</li>`,
    )
    .join('')}</ul>`;
}

function view(stub, path) {
  if (path === '/wiki/preview') {
    return { body: document('Published pages', tree(stub, undefined)) };
  }
  const file = /^\/wiki\/preview\/attachments\/(\d+)\/([^/]+)$/.exec(path);
  if (file) {
    const found = stub.pages
      .get(file[1])
      ?.attachments.find(a => a.title === decodeURIComponent(file[2]));
    return (
      found && { body: Buffer.from(found.data, 'base64'), type: found.type }
    );
  }
  const at = /^\/wiki\/(?:preview|spaces\/[^/]+)\/pages\/(\d+)/.exec(path);
  const page = at && stub.pages.get(at[1]);
  return (
    page && {
      body: document(
        page.title,
        preview(page.body, page.id) + tree(stub, page.id),
      ),
    }
  );
}

/** This machine only, unless the demo image's container says otherwise so that its port can be mapped (CONF-STUB-4). */
export const listenHost = env => env.CONFLUENCE_LOCAL_HOST ?? '127.0.0.1';

/** An HTTP server answering as Confluence Cloud does for the calls the publisher makes. */
export function createConfluence(stub = new ConfluenceStub()) {
  const handlers = stub.handlers();
  return createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost:8099');
    if (
      url.pathname.startsWith('/wiki/preview') ||
      url.pathname.startsWith('/wiki/spaces/')
    ) {
      const found = view(stub, url.pathname);
      res.writeHead(found ? 200 : 404, {
        'content-type': found?.type ?? 'text/html; charset=utf-8',
        // pages come from repository files: nothing in them may run
        'content-security-policy':
          "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
        'x-content-type-options': 'nosniff',
      });
      res.end(found?.body ?? 'Not found');
      return;
    }
    const parts = [];
    for await (const part of req) parts.push(part);
    const request = new Request(url, {
      method: req.method,
      headers: req.headers,
      body: parts.length ? Buffer.concat(parts) : undefined,
    });
    const response = await getResponse(handlers, request);
    if (!response) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  createConfluence().listen(8099, listenHost(process.env), () =>
    console.log('Local Confluence: http://localhost:8099/wiki/preview'),
  );
}

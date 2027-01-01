import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createConfluence, listenHost, preview } from './confluence-local.mjs';

test('T-CONF-STUB-5 the preview shows images, code and tables, and marks what only Confluence can draw', () => {
  const html = preview(
    '<h2>Design</h2><table><tbody><tr><td>a</td></tr></tbody></table>' +
      '<ac:image ac:alt="A to B"><ri:attachment ri:filename="d.png" /></ac:image>' +
      '<ac:structured-macro ac:name="code"><ac:parameter ac:name="language">sql</ac:parameter>' +
      '<ac:plain-text-body><![CDATA[SELECT 1 < 2]]></ac:plain-text-body></ac:structured-macro>' +
      '<ac:structured-macro ac:name="info"><ac:rich-text-body><p>note</p></ac:rich-text-body></ac:structured-macro>' +
      '<ac:structured-macro ac:name="children"></ac:structured-macro>',
    '42',
  );
  assert.match(html, /<td>a<\/td>/);
  assert.match(
    html,
    /<img alt="A to B" src="\/wiki\/preview\/attachments\/42\/d\.png">/,
  );
  assert.match(html, /<pre>SELECT 1 &lt; 2<\/pre>/);
  assert.match(html, /<aside><p>note<\/p><\/aside>/);
  assert.match(html, /Confluence draws the "children" macro here/);
  assert.doesNotMatch(html, /ac:|CDATA/);
});

let server;
let base;
before(async () => {
  server = createConfluence();
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${server.address().port}/wiki`;
});
after(() => server.close());

const auth = `Basic ${Buffer.from('svc@acme.io:tok').toString('base64')}`;
const api = (path, init = {}) =>
  fetch(`${base}${path}`, {
    ...init,
    headers: { authorization: auth, ...init.headers },
  });

test('T-CONF-STUB-6 takes a page and its image over HTTP and shows them, with scripts switched off', async () => {
  const made = await api('/api/v2/pages', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      spaceId: '10',
      parentId: '100',
      title: 'Outbox <b>',
      body: {
        representation: 'storage',
        value:
          '<ac:image ac:alt="x"><ri:attachment ri:filename="d.png" /></ac:image>',
      },
    }),
  });
  const { id } = await made.json();
  const form = new FormData();
  form.append('file', new Blob(['PNGDATA'], { type: 'image/png' }), 'd.png');
  form.append('comment', 'h');
  form.append('minorEdit', 'true');
  await api(`/rest/api/content/${id}/child/attachment`, {
    method: 'PUT',
    headers: { 'x-atlassian-token': 'no-check' },
    body: form,
  });

  const tree = await (await fetch(`${base}/preview`)).text();
  assert.match(tree, /Outbox &lt;b&gt;/);
  const page = await fetch(`${base}/spaces/ARCH/pages/${id}`);
  assert.match(
    page.headers.get('content-security-policy'),
    /default-src 'none'/,
  );
  assert.match(await page.text(), /attachments\/\d+\/d\.png/);
  const image = await fetch(`${base}/preview/attachments/${id}/d.png`);
  assert.equal(image.headers.get('content-type'), 'image/png');
  assert.equal(await image.text(), 'PNGDATA');
  assert.equal((await fetch(`${base}/preview/pages/999999`)).status, 404);
  assert.equal((await fetch(`${base}/api/v2/pages/100`)).status, 401);
});

test('T-CONF-STUB-7 the stub listens on this machine only, unless its container names another address', () => {
  assert.equal(listenHost({}), '127.0.0.1');
  assert.equal(listenHost({ CONFLUENCE_LOCAL_HOST: '0.0.0.0' }), '0.0.0.0');
});

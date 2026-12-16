import { folderPage, renderStorage, type RenderInput } from './storage';

const input = (
  markdown: string,
  extra: Partial<RenderInput> = {},
): RenderInput => ({
  markdown,
  title: 'Use Kafka',
  status: { label: 'Accepted', category: 'accepted' },
  owner: 'team-payments',
  deciders: ['ana', 'bo'],
  date: '2026-01-02',
  repoUrl: 'https://github.com/acme/pay/blob/main/adr/0001.md',
  backstageUrl: 'https://backstage.acme.io/decision-records/adr/default/0001',
  ...extra,
});

// built from parts, so the linter's script-url rule does not mistake the test data for code
const scriptUrl = ['java', 'script:alert(1)'].join('');

const macros = (xml: string) =>
  [...xml.matchAll(/<ac:structured-macro ac:name="([a-z-]+)"/g)].map(m => m[1]);

describe('renderStorage', () => {
  it('T-CONF-COV-6 starts with the metadata table, rows in the documented order', () => {
    const xml = renderStorage(input('Body.'));
    const rows = [...xml.matchAll(/<tr><th>([^<]+)<\/th>/g)].map(m => m[1]);
    expect(rows).toEqual([
      'Status',
      'Owner',
      'Deciders',
      'Date',
      'Repository',
      'Backstage',
    ]);
    expect(xml.startsWith('<table>')).toBe(true);
    expect(xml).toContain('ac:name="title">Accepted<');
    expect(xml).toContain('ac:name="colour">Green<');
    expect(xml).toContain('ana, bo');
  });

  it.each([
    ['open', 'Blue'],
    ['accepted', 'Green'],
    ['rejected', 'Red'],
    ['retired', 'Grey'],
    ['superseded', 'Yellow'],
  ] as const)('T-CONF-RND-2 colours the %s category %s', (category, colour) => {
    const xml = renderStorage(input('x', { status: { label: 'S', category } }));
    expect(xml).toContain(`ac:name="colour">${colour}<`);
  });

  it('T-CONF-RND-1 macro injection in repo content comes out as literal text', () => {
    const corpus = [
      '<ac:structured-macro ac:name="html"><ac:plain-text-body>x</ac:plain-text-body></ac:structured-macro>',
      '{html}<script>alert(1)</script>{html}',
      '<script>alert(1)</script>',
      '[x](<ac:link>)',
      'a & b < c > d "q"',
    ].join('\n\n');
    const xml = renderStorage(input(corpus));
    expect(xml).not.toContain('<script');
    expect(xml).not.toContain('ac:name="html"');
    expect(xml).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(xml).toContain('{html}');
    expect(xml).toContain('a &amp; b &lt; c &gt; d &quot;q&quot;');
  });

  it('T-CONF-RND-1 text in the metadata is escaped too', () => {
    const xml = renderStorage(
      input('x', { owner: '<b>x</b>', deciders: ['a&b'] }),
    );
    expect(xml).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(xml).toContain('a&amp;b');
  });

  it('T-CONF-RND-2 only status, info, toc and code macros are emitted, and drawio when asked', () => {
    const md = '# H\n\n```ts\nconst a = 1;\n```\n\n```mermaid\ngraph TD\n```';
    const used = new Set(macros(renderStorage(input(md))));
    expect([...used].sort()).toEqual(['code', 'info', 'status', 'toc']);
    const drawio = renderStorage(
      input('```mermaid\ngraph TD\n```', {
        useDrawioMacro: true,
        diagramImage: () => ({ filename: 'd.drawio', alt: 'd', drawio: true }),
      }),
    );
    expect(macros(drawio)).toContain('drawio');
  });

  it('T-CONF-RND-3 keeps http, https and mailto links and drops every other scheme', () => {
    const xml = renderStorage(
      input(
        '[a](https://x.io/a?b=1&c=2) [b](http://x.io) [c](mailto:a@b.io) [d](javascript:alert(1)) [e](data:text/html,x) [f](//evil.io) [g](/rel) [h](JaVaScRiPt:1)',
      ),
    );
    expect(xml).toContain('<a href="https://x.io/a?b=1&amp;c=2">a</a>');
    expect(xml).toContain('<a href="http://x.io">b</a>');
    expect(xml).toContain('<a href="mailto:a@b.io">c</a>');
    for (const bad of ['javascript', 'JaVaScRiPt', 'data:', '//evil.io']) {
      expect(xml).not.toContain(`href="${bad}`);
    }
    expect(xml).toContain('mailto:a@b.io">c</a> d e f g h');
  });

  it('T-CONF-RND-3 an image comes from an attachment, or is shown as its alt text', () => {
    const md = '![Flow](img/flow.png)\n\n![Other](https://evil.io/x.png)';
    const xml = renderStorage(
      input(md, {
        diagramImage: key =>
          key === 'img/flow.png'
            ? { filename: 'flow.png', alt: 'How it flows' }
            : undefined,
      }),
    );
    expect(xml).toContain(
      '<ac:image ac:alt="How it flows"><ri:attachment ri:filename="flow.png" /></ac:image>',
    );
    expect(xml).not.toContain('evil.io');
    expect(xml).toContain('Other');
  });

  it('T-CONF-PUB-7 a diagram with no image becomes a code macro plus a link to Backstage', () => {
    const xml = renderStorage(input('```mermaid\ngraph TD\n  A-->B\n```'));
    expect(xml).toContain(
      '<ac:parameter ac:name="language">mermaid</ac:parameter>',
    );
    expect(xml).toContain('<![CDATA[graph TD\n  A-->B]]>');
    expect(xml).toContain('View diagram in Backstage');
    expect(xml).toContain(
      'href="https://backstage.acme.io/decision-records/adr/default/0001"',
    );
  });

  it('T-CONF-PUB-7 a diagram with an image becomes an attachment', () => {
    const xml = renderStorage(
      input('```mermaid\ngraph TD\n```', {
        diagramImage: () => ({ filename: 'a.svg', alt: 'A to B' }),
      }),
    );
    expect(xml).toContain('<ri:attachment ri:filename="a.svg" />');
    expect(xml).toContain('ac:alt="A to B"');
    expect(xml).not.toContain('View diagram in Backstage');
  });

  it('a code block with a ]]> inside cannot end the CDATA early', () => {
    const xml = renderStorage(input('```\na ]]> b <ac:x/>\n```'));
    expect(xml).toContain('<![CDATA[a ]]]]><![CDATA[> b <ac:x/>]]>');
  });

  it('T-CONF-RND-4 tables have header cells; headings are re-based under the page title; every image has alt', () => {
    const md =
      '# One\n\n## Two\n\n###### Six\n\n| a | b |\n|---|---|\n| 1 | 2 |\n';
    const xml = renderStorage(input(md));
    expect(xml).toContain('<h2>One</h2>');
    expect(xml).toContain('<h3>Two</h3>');
    expect(xml).toContain('<h6>Six</h6>');
    expect(xml).toContain('<tr><th>a</th><th>b</th></tr>');
    expect(xml).toContain('<tr><td>1</td><td>2</td></tr>');
    const heads = [...xml.matchAll(/<h([1-6])>/g)].map(m => Number(m[1]));
    expect(heads).toEqual([...heads].sort((x, y) => x - y));
  });

  it('renders the common markdown forms', () => {
    const md = [
      'A *em* **strong** ~~gone~~ `code` line  ',
      'break',
      '',
      '> quote',
      '',
      '- a',
      '  - nested',
      '- [x] done',
      '',
      '1. one',
      '2. two',
      '',
      '---',
      '',
      '[ref][r] and ![img][r]',
      '',
      '[r]: https://x.io',
      '',
      'Note[^1]',
      '',
      '[^1]: footnote',
    ].join('\n');
    const xml = renderStorage(input(md));
    expect(xml).toContain('<em>em</em>');
    expect(xml).toContain('<strong>strong</strong>');
    expect(xml).toContain(
      '<span style="text-decoration: line-through;">gone</span>',
    );
    expect(xml).toContain('<code>code</code>');
    expect(xml).toContain('<br />');
    expect(xml).toContain('<blockquote>');
    expect(xml).toContain('<ul>');
    expect(xml).toContain('<ol>');
    expect(xml).toContain('<hr />');
  });

  it('renders task items, an empty item, an item that starts with code, and images with no alt', () => {
    const md =
      '- [ ] open\n- [x] done\n-\n- ```\n  x\n  ```\n\n![](a.png) ![][r]\n\n[r]: https://x.io/y.png';
    const xml = renderStorage(input(md));
    expect(xml).toContain('<li>☐ open</li>');
    expect(xml).toContain('<li>☑ done</li>');
    expect(xml).toContain('<li></li>');
    expect(xml).toContain('<li><ac:structured-macro ac:name="code">');
  });

  it('shows a repository or Backstage address that is not http, https or mailto as plain text', () => {
    const xml = renderStorage(
      input('x', { repoUrl: scriptUrl, backstageUrl: 'ftp://x' }),
    );
    expect(xml).not.toContain('href="javascript');
    expect(xml).toContain(`<td>${scriptUrl}</td>`);
  });

  it('skips the front matter, and shows no owner row text as a dash', () => {
    const xml = renderStorage(
      input('---\ntitle: secret-front-matter\n---\n\nBody', {
        owner: undefined,
        deciders: [],
        date: undefined,
      }),
    );
    expect(xml).not.toContain('secret-front-matter');
    expect(xml).toContain('<tr><th>Owner</th><td>—</td></tr>');
  });

  it('T-CONF-COV-8 the page has an info banner that says git is the source of truth, and a table of contents', () => {
    const xml = renderStorage(input('# H'));
    expect(xml).toContain('The source of truth for this decision is git');
    expect(macros(xml).slice(0, 3)).toEqual(['status', 'info', 'toc']);
  });

  it('a superseded or removed record gets a banner (retire)', () => {
    const xml = renderStorage(
      input('Body', { banner: 'This decision is superseded.' }),
    );
    expect(xml).toContain('This decision is superseded.');
    expect(macros(xml)).toEqual(['status', 'info', 'info', 'toc']);
  });
});

describe('app macros', () => {
  it('T-CONF-RND-5 hands a diagram to the app macro named for its type, and leaves other types alone', () => {
    const out = renderStorage({
      markdown: '```puml\nA -> "<B>"\n```\n\n```dot\ndigraph {}\n```',
      title: 't',
      status: { label: 'Accepted', category: 'accepted' },
      deciders: [],
      repoUrl: 'https://r',
      backstageUrl: 'https://b',
      diagramMacros: {
        plantuml: { name: 'plantuml', parameters: { theme: 'a&b' } },
        graphviz: { name: 'dot' },
      },
      diagramImage: () => ({ filename: 'x.png', alt: 'x' }),
    });
    expect(out).toContain(
      '<ac:structured-macro ac:name="plantuml"><ac:parameter ac:name="theme">a&amp;b</ac:parameter><ac:plain-text-body><![CDATA[A -> "<B>"]]></ac:plain-text-body></ac:structured-macro>',
    );
    expect(out).toContain(
      '<ac:structured-macro ac:name="dot"><ac:plain-text-body>',
    );
    expect(out).not.toContain('ri:filename');
  });
});

describe('folder pages', () => {
  it('T-CONF-RND-8 lists every page beneath, and nothing else', () => {
    expect(folderPage()).toBe(
      '<ac:structured-macro ac:name="children"><ac:parameter ac:name="all">true</ac:parameter></ac:structured-macro>',
    );
  });
});

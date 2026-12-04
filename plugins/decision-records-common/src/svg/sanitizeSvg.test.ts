/* eslint-disable no-script-url -- the XSS fixtures below intentionally contain javascript: URLs */
import createDOMPurify from 'dompurify';
import { JSDOM } from 'jsdom';
import { SVG_SANITIZE_CONFIG, sanitizeSvg } from './sanitizeSvg';

const purify = createDOMPurify(
  new JSDOM('').window as unknown as Window & typeof globalThis,
);

const svg = (inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10">${inner}</svg>`;

describe('sanitizeSvg', () => {
  it('T-COM-SVG-2 leaves a benign Mermaid-style SVG intact', () => {
    const input = svg(
      '<style>.a{fill:red}</style><g class="a"><rect x="1" y="1" width="5" height="5"/><text x="2" y="3">Hello</text></g><a href="#node1"><circle r="1"/></a>',
    );
    const r = sanitizeSvg(input, purify);
    expect(r.removed).toBe(0);
    expect(r.svg).toContain('<rect');
    expect(r.svg).toContain('Hello');
    expect(r.svg).toContain('href="#node1"');
  });

  const corpus: Array<[string, string, RegExp]> = [
    ['script element', svg('<script>alert(1)</script><rect/>'), /<script/i],
    [
      'onload attribute',
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect/></svg>',
      /onload/i,
    ],
    [
      'onclick attribute',
      svg('<rect onclick="alert(1)" width="1" height="1"/>'),
      /onclick/i,
    ],
    [
      'foreignObject',
      svg(
        '<foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject>',
      ),
      /foreignObject/i,
    ],
    [
      'javascript: href',
      svg('<a href="javascript:alert(1)"><rect/></a>'),
      /javascript:/i,
    ],
    [
      'javascript: xlink:href',
      svg('<a xlink:href="javascript:alert(1)"><rect/></a>'),
      /javascript:/i,
    ],
    [
      'external href',
      svg('<image href="https://evil.example/x.png"/>'),
      /evil\.example/,
    ],
    [
      'external xlink:href',
      svg('<use xlink:href="https://evil.example/s.svg#a"/>'),
      /evil\.example/,
    ],
    [
      'data: html',
      svg('<a href="data:text/html;base64,PHNjcmlwdD4=">x</a>'),
      /data:text\/html/,
    ],
    ['iframe', svg('<iframe src="https://evil.example"></iframe>'), /iframe/i],
    ['embedded object', svg('<object data="x.swf"></object>'), /<object/i],
    [
      'animate to javascript',
      svg(
        '<a><animate attributeName="href" values="javascript:alert(1)"/></a>',
      ),
      /javascript:/i,
    ],
  ];
  it.each(corpus)('T-COM-SVG-1 removes: %s', (_name, input, forbidden) => {
    const r = sanitizeSvg(input, purify);
    expect(r.svg).not.toMatch(forbidden);
    expect(r.removed).toBeGreaterThan(0);
  });

  it('T-COM-SVG-1 keeps data:image/png hrefs and #fragment references', () => {
    const r = sanitizeSvg(
      svg(
        '<image href="data:image/png;base64,AAAA" width="1" height="1"/><use href="#x"/>',
      ),
      purify,
    );
    expect(r.svg).toContain('data:image/png');
    expect(r.svg).toContain('href="#x"');
  });

  it('T-COM-SVG-3 the config is a shared frozen object with the documented forbidden tags', () => {
    expect(Object.isFrozen(SVG_SANITIZE_CONFIG)).toBe(true);
    expect(SVG_SANITIZE_CONFIG.FORBID_TAGS).toEqual(
      expect.arrayContaining([
        'script',
        'foreignObject',
        'iframe',
        'embed',
        'object',
      ]),
    );
    expect(SVG_SANITIZE_CONFIG.USE_PROFILES).toEqual({
      svg: true,
      svgFilters: true,
    });
  });

  it('T-COM-SVG-3 repeated calls do not accumulate state or mutate the shared config', () => {
    const before = JSON.stringify(SVG_SANITIZE_CONFIG);
    const bad = svg('<script>1</script><rect/>');
    const first = sanitizeSvg(bad, purify).removed;
    for (let i = 0; i < 3; i++)
      expect(sanitizeSvg(bad, purify).removed).toBe(first);
    expect(JSON.stringify(SVG_SANITIZE_CONFIG)).toBe(before);
    expect(SVG_SANITIZE_CONFIG.FORBID_TAGS).toContain('foreignObject');
  });

  it('T-COM-SVG-3 registers the href hook once per DOMPurify instance', () => {
    const calls: string[] = [];
    const fake = {
      sanitize: (s: string) => s,
      removed: [] as any[],
      addHook: (name: string) => calls.push(name),
    };
    sanitizeSvg('<svg/>', fake as any);
    sanitizeSvg('<svg/>', fake as any);
    expect(calls).toEqual(['uponSanitizeAttribute']);
  });

  it('T-COM-SVG-1 ignores non-href attributes in the hook and keeps same-document hrefs', () => {
    const r = sanitizeSvg(
      svg(
        '<rect width="3" height="3" fill="url(#g)"/><a xlink:href="#g"><rect/></a>',
      ),
      purify,
    );
    expect(r.svg).toContain('width="3"');
    expect(r.svg).toContain('xlink:href="#g"');
  });
});

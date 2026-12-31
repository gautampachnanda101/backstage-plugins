/*
 * Copyright 2026 The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { describeSvg, sanitiseSvg } from './svg';
import { SHOP_CONTAINER_SVG } from './testFixtures';

const svg = (inner: string, attrs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${inner}</svg>`;

describe('sanitiseSvg', () => {
  it('T-TOPO-FILE-3 keeps what topo draws: shapes, text, styles, markers and the data attributes', () => {
    const out = sanitiseSvg(SHOP_CONTAINER_SVG);
    expect(out).toContain('data-path="shop.web"');
    expect(out).toContain('data-id="n0"');
    expect(out).toContain('data-from=');
    expect(out).toContain('marker-end="url(#arrow)"');
    expect(out).toContain('<style>');
    expect(out).toContain('role="img"');
    expect(out).toContain('aria-labelledby="t d"');
    expect(out).toContain('<title');
    expect(out).toContain('<marker');
    expect(out).toContain('<text');
  });

  it('T-TOPO-FILE-3 removes scripts, and everything inside them, and the other ways to run or embed code', () => {
    for (const bad of [
      '<script>alert(1)</script>',
      '<SCRIPT>alert(1)</SCRIPT>',
      '<foreignObject><div onclick="x()">hi</div></foreignObject>',
      '<iframe src="https://evil.example"></iframe>',
      '<object data="x"></object>',
      '<embed src="x"/>',
      '<animate attributeName="href" values="javascript:alert(1)"/>',
      '<set attributeName="onclick" to="alert(1)"/>',
      '<a href="https://evil.example"><text>x</text></a>',
    ]) {
      const out = sanitiseSvg(svg(`${bad}<text>kept</text>`));
      expect(out).toContain('kept');
      expect(out).not.toMatch(
        /alert|evil|script|foreignObject|iframe|object|embed|animate|<set|<a /i,
      );
    }
  });

  it('T-TOPO-FILE-3 removes event handlers, links outside the document and style values that fetch', () => {
    const out = sanitiseSvg(
      svg(
        [
          '<rect onclick="alert(1)" onload=alert(2) x="1"/>',
          '<rect href="https://evil.example/x" id="a"/>',
          '<use xlink:href="https://evil.example/x#a"/>',
          '<use href="#a" id="u"/>',
          '<rect style="fill:url(https://evil.example/x)" id="b"/>',
          '<rect style="fill:#fff;stroke:#000" id="c"/>',
          '<rect style="background:url(javascript:alert(1))" id="d"/>',
          '<rect style="width:expression(alert(1))" id="e"/>',
          '<rect fill="url(https://evil.example)" id="f"/>',
          '<rect fill="url(#grad)" id="g"/>',
          '<rect href="java&#115;cript:alert(1)" id="h"/>',
          '<rect href=" &#x6a;avascript:alert(1)" id="i"/>',
          '<rect href="jav&Tab;ascript:alert(1)" id="j"/>',
        ].join(''),
      ),
    );
    expect(out).not.toMatch(/onclick|onload|evil|alert|javascript|expression/i);
    expect(out).toContain('<use href="#a"');
    expect(out).toContain('style="fill:#fff;stroke:#000"');
    expect(out).toContain('fill="url(#grad)"');
    expect(out).toContain('id="j"');
  });

  it('T-TOPO-FILE-3 drops a style element that fetches or imports, and keeps a plain one', () => {
    expect(
      sanitiseSvg(svg('<style>@import "https://evil.example/x.css";</style>')),
    ).not.toMatch(/evil|import|style/i);
    expect(
      sanitiseSvg(svg('<style>rect{fill:url(https://evil.example/a)}</style>')),
    ).not.toMatch(/evil|<style/i);
    expect(sanitiseSvg(svg('<style>rect{fill:url(#g)}</style>'))).toContain(
      '<style>rect{fill:url(#g)}</style>',
    );
    expect(sanitiseSvg(svg('<style>rect{fill:red}</style>'))).toContain(
      'rect{fill:red}',
    );
  });

  it('T-TOPO-FILE-3 keeps an inline picture and drops one that is fetched or is itself a document', () => {
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    expect(sanitiseSvg(svg(`<image href="${png}"/>`))).toContain(png);
    for (const href of [
      'https://evil.example/a.png',
      'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      'data:text/html,<script>1</script>',
    ]) {
      expect(sanitiseSvg(svg(`<image href="${href}"/>`))).not.toContain(
        '<image',
      );
    }
  });

  it('T-TOPO-FILE-3 drops comments, processing instructions, doctypes and CDATA markup, and keeps text safe', () => {
    const out = sanitiseSvg(
      '<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x "y">]><!-- hi --><svg xmlns="http://www.w3.org/2000/svg"><text><![CDATA[<script>1</script>]]></text></svg>',
    );
    expect(out).not.toMatch(/<\?|DOCTYPE|ENTITY|<!--|CDATA|<script/i);
    expect(out).toContain('&lt;script&gt;1&lt;/script&gt;');
  });

  it('T-TOPO-FILE-3 keeps text and escapes it again, so what is written cannot become a tag', () => {
    const out = sanitiseSvg(
      svg('<text>a &amp; b &lt;i&gt; &#60;b&#62; &bogus; 5 > 3</text>'),
    );
    expect(out).toContain(
      '<text>a &amp; b &lt;i&gt; &lt;b&gt; &amp;bogus; 5 &gt; 3</text>',
    );
  });

  it('T-TOPO-FILE-3 keeps only the SVG namespace, and gives back a well formed document for broken input', () => {
    expect(sanitiseSvg(svg('', 'xmlns:x="http://evil.example"'))).not.toContain(
      'evil',
    );
    expect(
      sanitiseSvg('<svg xmlns="http://www.w3.org/2000/svg"><g><text>x</g>'),
    ).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg"><g><text>x</text></g></svg>',
    );
    expect(sanitiseSvg('</g><svg xmlns="http://www.w3.org/2000/svg"/>')).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg"/>',
    );
    expect(sanitiseSvg('not svg at all')).toBe('');
    expect(sanitiseSvg('<svg a="unterminated')).toBe('');
    expect(
      sanitiseSvg(
        '<svg xmlns="http://www.w3.org/2000/svg" a b=c d=\'e\'><g></svg>',
      ),
    ).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" a="" b="c" d="e"><g/></svg>',
    );
  });

  it('T-TOPO-FILE-3 keeps data-, aria- and role attributes and drops others that are not plain names', () => {
    const out = sanitiseSvg(
      svg('<g data-path="a.b" aria-label="x" role="img" bad!name="1" 9x="2"/>'),
    );
    expect(out).toContain('data-path="a.b" aria-label="x" role="img"');
    expect(out).not.toMatch(/bad|9x/);
  });
});

describe('sanitiseSvg on broken input', () => {
  it('T-TOPO-FILE-3 gives nothing for text that stops part way, and never throws', () => {
    for (const broken of [
      '<svg><!-- never closed',
      '<svg><![CDATA[ never closed',
      '<svg><?pi never closed',
      '<!DOCTYPE svg',
      '<!DOCTYPE svg [ <!ENTITY x "y"',
      '<svg></g',
      '<svg><g',
      '<svg><g a',
      '<svg><g a=',
      '<svg><g a="x',
      '<svg><g a=x',
    ]) {
      expect(sanitiseSvg(broken)).toBe('');
    }
  });

  it('T-TOPO-FILE-3 reads stray characters inside a tag, and a lone < in text, without being fooled', () => {
    expect(
      sanitiseSvg(
        '<svg xmlns="http://www.w3.org/2000/svg" = / a="1"><text>a < b</text></svg>',
      ),
    ).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" a="1"><text>a &lt; b</text></svg>',
    );
    expect(
      sanitiseSvg(
        '<svg xmlns="http://www.w3.org/2000/svg"><text>x</text></svg><',
      ),
    ).toBe('<svg xmlns="http://www.w3.org/2000/svg"><text>x</text></svg>');
    expect(sanitiseSvg('<svg a = "1" ></svg>')).toBe('<svg a="1"/>');
  });

  it('T-TOPO-FILE-3 gives nothing when the first element is not svg, and drops an image with no address', () => {
    expect(sanitiseSvg('<g/>')).toBe('');
    expect(
      sanitiseSvg(
        '<svg><image x="1"/><image x="2"><title>t</title></image></svg>',
      ),
    ).toBe('<svg/>');
  });

  it('T-TOPO-FILE-3 reads character references that are out of range as nothing', () => {
    expect(
      sanitiseSvg('<svg><text>a&#0;b&#99999999;c&#x41;</text></svg>'),
    ).toBe('<svg><text>abcA</text></svg>');
  });

  it('T-TOPO-FILE-3 closes elements that were left open, and ignores what follows the root', () => {
    expect(sanitiseSvg('<svg xmlns="http://www.w3.org/2000/svg">')).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg"/>',
    );
    expect(sanitiseSvg('<svg/><svg><text>second</text></svg>')).toBe('<svg/>');
    expect(sanitiseSvg('<svg><style>rect{fill:red}</svg>')).toBe(
      '<svg><style>rect{fill:red}</style></svg>',
    );
  });
});

describe('describeSvg', () => {
  it('T-TOPO-TEXT-1 lists the elements and connections of a real picture, in words', () => {
    const text = describeSvg(SHOP_CONTAINER_SVG);
    expect(text.title).toBe('Container: Shop');
    expect(text.elements.map(e => e.path)).toContain('shop.web');
    const web = text.elements.find(e => e.path === 'shop.web');
    expect(web?.label).toMatch(/^Web\./);
    expect(text.connections.length).toBeGreaterThan(0);
    const c = text.connections[0];
    expect(c.from).toBeTruthy();
    expect(c.to).toBeTruthy();
    expect(c.label).toContain(' to ');
  });

  it('T-TOPO-TEXT-1 says what it has when a picture has no elements, and when it has no text at all', () => {
    expect(
      describeSvg(svg('<title>Empty</title><desc>Nothing here</desc>')),
    ).toEqual({
      title: 'Empty',
      description: 'Nothing here',
      elements: [],
      connections: [],
    });
    expect(describeSvg('not svg')).toEqual({
      title: '',
      description: '',
      elements: [],
      connections: [],
    });
  });

  it('T-TOPO-TEXT-1 names a connection by the elements it joins, with its label', () => {
    const text = describeSvg(
      svg(
        '<g data-id="n0" data-path="a"><title>A box</title></g><g data-id="n1" data-path="b"><title>B box</title></g>' +
          '<g data-from="n0" data-to="n1"><title>A box to B box: sends</title></g><g data-from="n0" data-to="zz"/><g data-from="yy" data-to="n1"/>',
      ),
    );
    expect(text.connections).toEqual([
      { from: 'a', to: 'b', label: 'A box to B box: sends' },
      { from: 'a', to: 'zz', label: '' },
      { from: 'yy', to: 'b', label: '' },
    ]);
  });
});

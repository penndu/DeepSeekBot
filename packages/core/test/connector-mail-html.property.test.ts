// @vitest-environment jsdom
import fc from 'fast-check';
import { expect, it } from 'vitest';

import { parseConnectorActionSummary } from '@botharness/host-protocol/connector-action';
import { composioActionSummary } from '../src/connectors/action-summary.js';
import { htmlBudget, htmlText } from '../src/connectors/mail-html.js';

const tags =
  'a area b blockquote body button caption center div font form frameset h1 head html i iframe k li math o:p ol option p plaintext pre q script select span style svg table td template textarea title tr u ul xmp'.split(
    ' ',
  );
const space = fc.constantFrom(' ', '\n', '\t', '\f', ' ', ' ', '/');
const attribute = fc.oneof(
  fc.constant(''),
  fc
    .tuple(
      space,
      fc.constantFrom(
        'hidden',
        'href="WORD"',
        "href='WORD'",
        'href=WORD',
        'xlink:href="WORD"',
        'xlink:href=WORD',
        'x=">"',
        'HREF="WORD"',
        'title="WORD"',
      ),
    )
    .map((pair) => pair.join('')),
);
const name = fc.oneof(
  fc.constantFrom(...tags),
  fc.constantFrom('K', 'İ', 'STYLE', 'Script', 'p ', 'b '),
);
const token = fc.oneof(
  { weight: 5, arbitrary: fc.constant('WORD ') },
  { weight: 5, arbitrary: fc.tuple(name, attribute).map(([tag, rest]) => `<${tag}${rest}>`) },
  { weight: 5, arbitrary: fc.tuple(name, attribute).map(([tag, rest]) => `</${tag}${rest}>`) },
  {
    weight: 2,
    arbitrary: fc.constantFrom(
      '<!-- WORD -->',
      '<!WORD>',
      '<?WORD?>',
      '</ WORD>',
      '<!--',
      '-->',
      '--!>',
      '<![CDATA[WORD]]>',
      '<!doctype html>',
      '<br>',
      '<img alt="WORD">',
      '<input value="WORD">',
      '&amp;',
      '&lt;b&gt;',
      '< ',
      '"',
      '\n',
    ),
  },
);

function opened(element: Element | null, root: Element): string | undefined {
  for (let at = element; at !== null && at !== root; at = at.parentElement) {
    const svg = at.namespaceURI === 'http://www.w3.org/2000/svg';
    const html = at.namespaceURI === 'http://www.w3.org/1999/xhtml';
    if (!(at.localName === 'a' && (svg || html)) && !(at.localName === 'area' && html)) continue;
    const plain = at.getAttributeNS(null, 'href');
    const target =
      plain ?? (svg ? at.getAttributeNS('http://www.w3.org/1999/xlink', 'href') : null);
    if (target !== null) return target;
  }
  return undefined;
}

const found = (text: string): string[] => text.match(/w\d+q/gu) ?? [];

it('shows every text node and link target a browser reads, or counts it', () => {
  fc.assert(
    fc.property(fc.array(token, { maxLength: 24 }), (tokens) => {
      let count = 0;
      const source = tokens.join('').replace(/WORD/gu, () => `w${count++}q`);
      const root = document.implementation.createHTMLDocument('').createElement('div');
      root.innerHTML = source;
      const read = htmlText(source, htmlBudget(10_000))!;
      const counted = [...read.also.values()].reduce((sum, one) => sum + one, 0);
      const shown = read.parts.map(({ text }) => text).join('\n');
      const links = read.parts.map(({ link }) => link);
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const unseen = node.parentElement!.closest('iframe,noembed,noframes,script,style,title');
        if (unseen === null)
          for (const word of found(node.nodeValue ?? '')) expect(shown, source).toContain(word);
        else if (found(node.nodeValue ?? '').length > 0) expect(counted, source).toBeGreaterThan(0);
      }
      for (const element of root.querySelectorAll('*'))
        for (const { name: key, value } of element.attributes)
          if ((key === 'href' || key === 'xlink:href') && found(value).length > 0)
            expect(links, source).toContain(value);
      for (let node = walker.currentNode; node !== null; node = walker.previousNode()!) {
        if (node.nodeType !== Node.TEXT_NODE || found(node.nodeValue ?? '').length === 0) continue;
        if (node.parentElement!.closest('iframe,noembed,noframes,script,style,title')) continue;
        const expected = opened(node.parentElement, root);
        for (const word of found(node.nodeValue ?? ''))
          for (const part of read.parts.filter(({ text }) => found(text).includes(word)))
            expect(part.link, source).toBe(expected);
      }
      for (const element of root.querySelectorAll('img,input'))
        for (const key of ['alt', 'value'])
          for (const word of found(element.getAttribute(key) ?? ''))
            expect(shown, source).toContain(word);
      const comments = document.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
      let seen = 0;
      while (comments.nextNode() !== null) seen++;
      expect(read.also.get('comments') ?? 0, source).toBe(seen);
      const summary = composioActionSummary(
        { tools: [{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: { body: source, is_html: true } }] },
        { services: ['gmail'], appName: () => 'Gmail', accounts: [] },
      );
      expect(parseConnectorActionSummary(JSON.parse(JSON.stringify(summary)))).toEqual(summary);
    }),
    { numRuns: 2_000 },
  );
});

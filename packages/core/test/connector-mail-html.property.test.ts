// @vitest-environment jsdom
import fc from 'fast-check';
import { expect, it } from 'vitest';

import { htmlParts } from '../src/connectors/mail-html.js';

const tags = [
  'a',
  'b',
  'blockquote',
  'body',
  'caption',
  'center',
  'dd',
  'del',
  'div',
  'dl',
  'dt',
  'font',
  'form',
  'h1',
  'h2',
  'head',
  'html',
  'i',
  'li',
  'ol',
  'p',
  'pre',
  'q',
  's',
  'section',
  'span',
  'strong',
  'sup',
  'svg',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'title',
  'tr',
  'u',
  'ul',
  'x-y',
];
const attribute = fc.constantFrom(
  '',
  '',
  ' hidden',
  ' style="display:none"',
  ' href="https://WORD.example/"',
  ' class="x"',
);
const token = fc.oneof(
  { weight: 4, arbitrary: fc.constant('WORD ') },
  {
    weight: 4,
    arbitrary: fc
      .tuple(fc.constantFrom(...tags), attribute)
      .map(([tag, rest]) => `<${tag}${rest}>`),
  },
  { weight: 4, arbitrary: fc.constantFrom(...tags).map((tag) => `</${tag}>`) },
  {
    weight: 1,
    arbitrary: fc.constantFrom('<br>', '<hr>', '<img alt="">', ' ', '\n', '&amp;', '< '),
  },
);
const nested = fc.letrec<{ node: string }>((tie) => ({
  node: fc.oneof(
    { maxDepth: 6 },
    fc.constant('WORD '),
    fc
      .tuple(
        fc.constantFrom(...tags),
        attribute,
        fc.array(tie('node'), { maxLength: 4 }),
        fc.boolean(),
      )
      .map(
        ([tag, rest, inner, close]) =>
          `<${tag}${rest}>${inner.join('')}${close ? `</${tag}>` : ''}`,
      ),
    fc
      .array(
        fc.array(tie('node'), { maxLength: 3 }).map((cell) => `<td>${cell.join('')}</td>`),
        { maxLength: 3 },
      )
      .map((cells) => `<table><tr>${cells.join('')}</tr></table>`),
  ),
}));

interface Seen {
  hidden: boolean;
  link: string | undefined;
}

function browser(source: string): Map<string, Seen> {
  const document = new DOMParser().parseFromString(source, 'text/html');
  const walker = document.createTreeWalker(document, NodeFilter.SHOW_TEXT);
  const seen = new Map<string, Seen>();
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    let hidden = false;
    let link: string | undefined;
    for (let up = node.parentElement; up !== null; up = up.parentElement) {
      hidden ||=
        up.hasAttribute('hidden') ||
        up.getAttribute('style') === 'display:none' ||
        up.tagName === 'TITLE';
      if (link === undefined && up.tagName === 'A') link = up.getAttribute('href') ?? undefined;
    }
    for (const [word] of (node.textContent ?? '').matchAll(/w\d+q/gu))
      seen.set(word, { hidden, link });
  }
  return seen;
}

it('never shows hidden text as plain text and never loses a link a browser would open', () => {
  let decided = 0;
  fc.assert(
    fc.property(
      fc.oneof(
        fc.array(token, { maxLength: 18 }).map((parts) => parts.join('')),
        fc.array(nested.node, { maxLength: 3 }).map((parts) => parts.join('')),
      ),
      (shape) => {
        let count = 0;
        const source = shape.replace(/WORD/gu, () => `w${count++}q`);
        const read = htmlParts(source, true);
        if (read === undefined) return;
        const real = browser(source);
        if (real.size > 0) decided++;
        for (const part of read.parts)
          for (const [word] of part.text.matchAll(/w\d+q/gu)) {
            const seen = real.get(word);
            expect(seen, `${source} drops ${word}`).toBeDefined();
            if (seen!.hidden) expect(part.hidden, `${source} shows ${word}`).toBe(true);
            expect(part.link, `${source} links ${word}`).toBe(seen!.link);
          }
        const shown = read.parts.map(({ text }) => text).join(' ');
        for (const word of real.keys()) expect(shown, source).toContain(word);
      },
    ),
    { numRuns: 3_000 },
  );
  expect(decided).toBeGreaterThan(300);
});

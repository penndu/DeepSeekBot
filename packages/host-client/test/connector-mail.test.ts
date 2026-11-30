import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { ConnectorMailPart } from '@botharness/host-protocol/connector-action';
import {
  connectorMailLinks,
  connectorMailPreview,
  connectorMailShown,
} from '../src/shared/connector-mail';

const misleading = (text: string, link: string) =>
  connectorMailLinks({ parts: [{ text, link }] }).misleading;

describe('email preview', () => {
  it('shows a short message whole and collapses a long one to its opening', () => {
    expect(connectorMailPreview({ parts: [{ text: 'Hi' }] })).toBeUndefined();
    expect(connectorMailPreview({ parts: [{ text: 'x\n'.repeat(11) }] })).toBeUndefined();
    expect(connectorMailPreview({ parts: [{ text: 'x\n'.repeat(12) }] })).toEqual([
      { text: Array(7).fill('x').join('\n') },
    ]);
    expect(connectorMailPreview({ parts: [{ text: 'x'.repeat(701) }] })?.[0]?.text).toHaveLength(
      360,
    );
    expect(
      connectorMailPreview({
        parts: [{ text: 'Hi ' }, { text: 'x', link: 'y'.repeat(900) }, { text: 'z' }],
      }),
    ).toEqual([{ text: 'Hi' }]);
  });

  it('is always an exact opening of the message', () => {
    const part: fc.Arbitrary<ConnectorMailPart> = fc.record(
      {
        text: fc.string({ unit: fc.constantFrom('a', '\n', ' ', '🙂'), maxLength: 300 }),
        link: fc.string({ maxLength: 200 }),
        hidden: fc.constant(true as const),
      },
      { requiredKeys: ['text'] },
    );
    fc.assert(
      fc.property(fc.array(part, { maxLength: 12 }), (parts) => {
        const before = structuredClone(parts);
        const preview = connectorMailPreview({ parts });
        expect(parts).toEqual(before);
        if (preview === undefined) return;
        preview.forEach((shown, index) => {
          const { text, ...rest } = shown;
          const { text: whole, ...facts } = parts[index]!;
          expect(rest).toEqual(facts);
          expect(whole.startsWith(text)).toBe(true);
          expect(text).not.toMatch(/\p{Cs}/u);
        });
        const size = preview.reduce((sum, { text }) => sum + text.length, 0);
        expect(size).toBeLessThanOrEqual(360);
        expect(
          preview
            .map(({ text }) => text)
            .join('')
            .split('\n').length,
        ).toBeLessThanOrEqual(7);
      }),
    );
  });
});

describe('email links', () => {
  it.each([
    ['https://bank.example/secure', 'https://pay.evil.example/x'],
    ['Go to https://bank.example now', 'https://evil.example'],
    ['www.bank.example', 'https://evil.example'],
    ['bank.example', 'https://evil.example'],
    ['bank.example/login', 'https://evil.example/bank.example'],
    ['https://bank.example', 'https://bank.example@evil.example'],
    ['https://bank.example', 'javascript:alert(1)'],
    ['https://bank.example', 'https:\\\\evil.example'],
    ['https://bank.example', 'https://bank.example.evil.example'],
    ['https://bank.example', 'https://notbank.example'],
    ['bank.example', 'mailto:ann@evil.example'],
  ])('warns when the text %s opens %s', (text, link) => {
    expect(misleading(text, link)).toBe(true);
  });

  it.each([
    ['https://bank.example/a', 'https://bank.example/b'],
    ['bank.example', 'https://www.bank.example/login'],
    ['https://www.bank.example', 'https://bank.example'],
    ['bank.example', 'https://login.bank.example'],
    ['https://evil.example', 'https://bank.example@evil.example'],
    ['Pay now', 'https://evil.example'],
    ['agenda.pdf', 'https://files.example/1'],
    ['https://a.example', 'https://a.example'],
    ['Version 2.10', 'https://a.example'],
  ])('stays quiet when the text %s opens %s', (text, link) => {
    expect(misleading(text, link)).toBe(false);
  });

  it('reports an unusual address apart from a misleading one', () => {
    expect(
      connectorMailLinks({ parts: [{ text: 'x', link: 'https://а.example', marked: true }] }),
    ).toEqual({ misleading: false, unusual: true });
  });
});

it('never collapses a marked address or the first address of a key', () => {
  fc.assert(
    fc.property(
      fc.array(fc.record({ mark: fc.boolean(), label: fc.constantFrom('to', 'cc', 'x') }), {
        maxLength: 40,
      }),
      (people) => {
        const values = people.map((_person, index) => `p${index}`);
        const marked = people.flatMap(({ mark }, index) => (mark ? [index] : []));
        const labels = people.map(({ label }) => label);
        const shown = connectorMailShown({ values, marked, labels });
        if (people.length <= 5) expect(shown).toBeUndefined();
        if (shown === undefined) return;
        for (const index of marked) expect(shown).toContain(index);
        for (const label of labels) expect(shown).toContain(labels.indexOf(label));
        expect(shown.length).toBeLessThan(values.length);
      },
    ),
  );
});

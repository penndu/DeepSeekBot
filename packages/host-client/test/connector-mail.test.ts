import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { ConnectorMailPart } from '@botharness/host-protocol/connector-action';
import { connectorMailPreview, connectorMailWarnings } from '../src/shared/connector-mail';

const misleading = (text: string, link: string) =>
  connectorMailWarnings({ parts: [{ text, link }] }).misleading;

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
        parts: [{ text: 'Pay', link: `https://x.example/${'y'.repeat(900)}` }],
      }),
    ).toBeUndefined();
  });

  it('never starts empty and always names the host of a link', () => {
    const text = 'z'.repeat(800);
    for (const link of [
      `https://x.example/${'y'.repeat(1_900)}`,
      `https://${'u'.repeat(900)}@x.example/${'y'.repeat(900)}`,
      `https://${'u'.repeat(900)}@x.example`,
    ]) {
      const [first] = connectorMailPreview({ parts: [{ text, link }] })!;
      expect(first!.text).toHaveLength(360);
      expect(first!.link).toContain('x.example');
      expect(first!.link!.length).toBeLessThan(170);
      const [flagged] = connectorMailWarnings({ parts: [{ text: 'bank.example', link }] }).links;
      expect(flagged!.link).toContain('x.example');
      expect(flagged!.link.length).toBeLessThan(250);
    }
  });

  it('collapses a body of many small parts or images', () => {
    const parts = Array.from({ length: 40 }, () => ({ text: '', image: true as const }));
    expect(connectorMailPreview({ parts })!.length).toBeLessThanOrEqual(12);
    expect(
      connectorMailPreview({ parts: parts.map(() => ({ text: '', link: 'https://x.example' })) })!
        .length,
    ).toBeLessThanOrEqual(12);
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
          const { text, link, ...rest } = shown;
          const { text: whole, link: target, ...facts } = parts[index]!;
          expect(rest).toEqual(facts);
          if (target === undefined || target.length <= 160) expect(link).toBe(target);
          else expect(link).toContain('…');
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
    ['ann@bank.example', 'mailto:ann@evil.example'],
    ['ann@bank.example', 'mailto:eve@bank.example'],
    ['ann@bank.example', 'https://bank.example'],
    ['Sign in to bank.example today', 'https://evil.example'],
    ['Go to bank.example.', 'https://evil.example'],
    ['(bank.example)', 'https://evil.example'],
    ['\u00abbank.example\u00bb', 'https://evil.example'],
    ['\u300cbank.example\u300d', 'https://evil.example'],
    ['see:bank.example/login', 'https://evil.example'],
    ['https://evil.example/bank.example', 'https://evil.example/x'],
    ['bank\uff0eexample', 'https://evil.example'],
    [`${'x '.repeat(9_000)}bank.example`, 'https://evil.example'],
    ['https://paypal.zip', 'https://evil.example'],
    ['www.paypal.zip', 'https://evil.example'],
    ['https://bank.unknowntld', 'https://evil.example'],
    ['+1 (555) 010-0100', 'tel:+15550100199'],
    ['bank.example', 'tel:+15550100199'],
    ['ann@bank.example', 'tel:+15550100199'],
    ['\uff42ank.example', 'https://evil.example'],
    ['bank\ufffd.example', 'https://evil.example'],
    ['BANK.EXAMPLE', 'https://evil.example'],
    ['10.0.0.1', 'https://evil.example'],
    ['bank.example', '/relative'],
    ['bank.example', 'https://bank.example%2eevil.example'],
    ['bank.example', 'https:evil.example'],
    ['bank.example', 'https:///evil.example'],
    ['bank.example', 'data:text/html,bank.example'],
  ])('warns when the text %s opens %s', (text, link) => {
    expect(misleading(text, link)).toBe(true);
  });

  it.each([
    ['https://bank.example/a', 'https://bank.example/b'],
    ['bank.example', 'https://www.bank.example/login'],
    ['https://www.bank.example', 'https://bank.example'],
    ['bank.example', 'https://login.bank.example'],
    ['https://evil.example', 'https://bank.example@evil.example'],
    ['ann@bank.example', 'mailto:ann@bank.example?subject=Hi'],
    ['bank.example.', 'https://bank.example./x'],
    ['Write to ann@bank.example or bo@bank.example', 'mailto:ann@bank.example,bo@bank.example'],
    ['\uff42ank.example', 'https://bank.example'],
    ['Pay now', 'https://evil.example'],
    ['\u8bae\u7a0b\u3002\u8c22\u8c22', 'https://a.example'],
    ['Done.Please read', 'https://a.example'],
    ['Order now.Online only', 'https://a.example'],
    ['We met Mr.Smith at 3.30', 'https://a.example'],
    ['Use node.js or e.g. main.py', 'https://a.example'],
    ['St.North', 'https://a.example'],
    ['ok.so be it', 'https://a.example'],
    ['paypal.zip', 'https://files.example'],
    ['+1 (555) 010-0199', 'tel:+15550100199'],
    ['555-010-0199', 'tel:+15550100199'],
    ['Call us', 'tel:+15550100199'],
    ['agenda.pdf', 'https://files.example/1'],
    ['https://a.example', 'https://a.example'],
    ['Version 2.10', 'https://a.example'],
  ])('stays quiet when the text %s opens %s', (text, link) => {
    expect(misleading(text, link)).toBe(false);
  });

  it('reads a link as one even when chips split it', () => {
    const warnings = connectorMailWarnings({
      parts: [
        { text: 'https://bank', link: 'https://evil.example' },
        { text: '.example', link: 'https://evil.example', image: true },
        { text: ' then ' },
        { text: 'x', link: 'https://\u0430.example', marked: true },
      ],
    });
    expect(warnings).toMatchObject({
      misleading: true,
      unusual: true,
      links: [
        { text: 'https://bank.example', link: 'https://evil.example', unusual: false },
        { text: 'x', link: 'https://\u0430.example', unusual: true },
      ],
      more: 0,
    });
    expect([...warnings.flagged]).toEqual([0, 1, 3]);
  });

  it('names a few of many flagged links, counts the rest and stays fast', () => {
    const many = connectorMailWarnings({
      parts: Array.from({ length: 900 }, (_, index) => ({
        text: 'bank.example',
        link: `https://evil${index}.example`,
      })),
    });
    expect(many).toMatchObject({ misleading: true, unusual: false, more: 897 });
    expect(many.links).toHaveLength(3);
    const started = performance.now();
    for (const text of [
      '.',
      '-',
      ',',
      'a.',
      '@',
      'a@',
      ';.',
      '\n',
      ' ',
      '\ufffd',
      '1',
      '1 ',
      'https://',
      'http:',
    ].map((unit) => unit.repeat(32_000 / unit.length))) {
      connectorMailWarnings({ parts: [{ text, link: `https://${text}` }] });
      connectorMailWarnings({ parts: [{ text, link: `mailto:${text}` }] });
      connectorMailWarnings({ parts: [{ text, link: `tel:${text}` }] });
      connectorMailPreview({ parts: [{ text, link: `https://${text}` }] });
    }
    expect(performance.now() - started).toBeLessThan(800);
  });
});

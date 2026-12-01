import { describe, expect, it, vi } from 'vitest';

import { parseConnectorActionSummary } from '@botharness/host-protocol/connector-action';
import { composioActionSummary, googleActionSummary } from '../src/connectors/action-summary.js';
import { MAIL_TEXT, MailBudget } from '../src/connectors/mail-body.js';

const account = {
  accountId: 'a',
  service: 'gmail',
  label: 'Work',
  identity: 'work@northwind.example',
};
const batch = (tools: unknown[], accounts = [account]) =>
  composioActionSummary(
    { tools },
    { services: ['gmail', 'googlecalendar'], appName: () => 'Gmail', accounts },
  );
const action = (args: Record<string, unknown>, slug = 'GMAIL_SEND_EMAIL') =>
  batch([{ tool_slug: slug, arguments: args }])!.actions[0]!;
const mail = (args: Record<string, unknown>, slug?: string) => action(args, slug).mail!;
const html = (source: string) => new MailBudget().body(source, 'html')!;
const shown = (source: string) =>
  html(source)
    .parts.map(({ text }) => text)
    .join('');

describe('email details', () => {
  it('carries the whole plain body with its line breaks and the account address', () => {
    const body = `Hi Ann,\r\n\r\n${'line\n'.repeat(40)}\nAda`;
    const [only] =
      googleActionSummary(
        'google_gmail_send',
        { to: 'ann@example.com', subject: 'Renewal', body },
        { label: 'Work', identity: 'work@northwind.example' },
      )?.actions ?? [];
    expect(only?.mail).toEqual({
      other: 0,
      identity: 'work@northwind.example',
      bodies: [{ parts: [{ text: body.replaceAll('\r\n', '\n') }] }],
    });
    expect(only?.fields.find(({ key }) => key === 'body')).toMatchObject({ truncated: true });
  });

  it('shows the largest own-client body whole and flags anything past the bound', () => {
    const whole = mail({ body: 'x'.repeat(MAIL_TEXT) }).bodies[0]!;
    expect(whole.parts[0]?.text).toHaveLength(MAIL_TEXT);
    expect(whole).not.toHaveProperty('cut');
    const cut = mail({ body: 'x'.repeat(MAIL_TEXT + 1) }).bodies[0]!;
    expect(cut.parts[0]?.text).toHaveLength(MAIL_TEXT);
    expect(cut.cut).toBe(true);
    const emoji = mail({ body: '🙂'.repeat(MAIL_TEXT) }).bodies[0]!;
    expect(emoji.parts[0]?.text).not.toMatch(/\p{Cs}/u);
  });

  it('leaves the ordinary rows to every email past the budget of the call', () => {
    const tools = Array.from({ length: 50 }, () => ({
      tool_slug: 'GMAIL_SEND_EMAIL',
      arguments: { to: 'a@b.co', body: 'y'.repeat(40_000) },
    }));
    const actions = batch(tools)!.actions;
    const sizes = actions.flatMap(({ mail: details }) =>
      details === undefined ? [] : [details.bodies[0]!.parts[0]!.text.length],
    );
    expect(sizes.slice(0, 2)).toEqual([32_000, 32_000]);
    expect(sizes.length).toBeLessThan(8);
    for (const { fields } of actions)
      expect(fields.find(({ key }) => key === 'body')).toMatchObject({ truncated: true });
  });

  it('keeps the account address out when no account is settled', () => {
    const summary = batch(
      [{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: { body: 'Hi' } }],
      [account, { ...account, accountId: 'b', label: 'Home', identity: 'home@example.com' }],
    );
    expect(summary?.actions[0]).toMatchObject({ accountUnclear: true });
    expect(summary?.actions[0]?.mail).not.toHaveProperty('identity');
  });

  it('shows an address the call asks to send from apart from the account', () => {
    const found = mail({
      from_email: 'ceo@northwind.example',
      sender: ['\u0430lias@example.com', 7],
      user_id: 'other@example.com',
      body: 'Hi',
    });
    expect(found.identity).toBe('work@northwind.example');
    expect(found.from).toEqual({
      values: ['ceo@northwind.example', '\u0430lias@example.com', 'other@example.com'],
      marked: [1],
      labels: ['from_email', 'sender', 'user_id'],
    });
    expect(found).toMatchObject({ other: 1, otherKeys: ['sender'] });
    expect(mail({ from: { email: 'x@y.co' } })).toMatchObject({
      other: 1,
      otherKeys: ['from.email'],
    });
    expect(mail({ user_id: 'me' })).toMatchObject({ other: 1, otherKeys: ['user_id'] });
    expect(mail({ from: '\u200b' })).toMatchObject({ other: 1, otherKeys: ['from'] });
  });

  it('names attachments, keeps their extension and counts the ones without a name', () => {
    const found = mail({
      attachment: [
        { name: `${'a'.repeat(300)}.pdf\u202e.exe`, mimetype: 'x', s3key: 'k' },
        { s3key: 'k2' },
        'notes.txt',
      ],
    });
    expect(found.attachments?.values[0]).toMatch(/^a{120}….*\.pdf\ufffd\.exe$/u);
    expect(found.attachments).toMatchObject({ truncated: true, unnamed: 1 });
    expect(found.attachments?.values[1]).toBe('notes.txt');
    expect(found).toMatchObject({
      other: 3,
      otherKeys: ['attachment[].mimetype', 'attachment[].s3key'],
    });
  });

  it('never lets a look-alike key hide behind a shown one', () => {
    const found = mail({
      attachment: { name: 'a.pdf' },
      'attachment.name': 'b.exe',
      from: ['x@y.co'],
      'from[]': { deep: 'z' },
    });
    expect(found.attachments?.values).toEqual(['a.pdf']);
    expect(found).toMatchObject({ other: 2, otherKeys: ['attachment.name', 'from[].deep'] });
  });

  it('shows both bodies when two keys carry one and counts bodies past the cap', () => {
    const found = mail({ body: 'One', Body: 'Two' });
    expect(found.bodies).toEqual([
      { parts: [{ text: 'One' }], label: 'body' },
      { parts: [{ text: 'Two' }], label: 'Body' },
    ]);
    const many = mail(
      Object.fromEntries(
        Array.from({ length: 12 }, (_, index) => [`${'_'.repeat(index)}body`, 'x']),
      ),
    );
    expect(many.bodies).toHaveLength(10);
    expect(many.other).toBe(2);
  });

  it('says a reply is one without guessing its subject or recipients', () => {
    const reply = action({ thread_id: 't1', message_body: 'Hi' }, 'GMAIL_REPLY_TO_THREAD');
    expect(reply.mail).toMatchObject({ reply: true, bodies: [{ parts: [{ text: 'Hi' }] }] });
    expect(reply.fields.map(({ key }) => key)).toEqual(['account', 'body']);
    expect(
      action({ subject: 'Carried', message_body: 'Hi' }, 'GMAIL_REPLY_TO_THREAD').fields,
    ).toContainEqual({ key: 'subject', values: ['Carried'] });
    expect(mail({ thread_id: 't1' }, 'GMAIL_CREATE_EMAIL_DRAFT').reply).toBe(true);
    expect(mail({ thread_id: '' }, 'GMAIL_CREATE_EMAIL_DRAFT')).not.toHaveProperty('reply');
  });

  it('keeps what an older client reads exactly as it was', () => {
    const { mail: details, ...old } = action({
      recipient_email: 'a@b.co',
      from_email: 'x@y.co',
      is_html: true,
      attachment: { name: 'a.pdf' },
      body: '<p>Hi</p>',
    });
    expect(old).toEqual({
      service: 'gmail',
      app: 'Gmail',
      action: 'Send email',
      verb: 'send-email',
      known: true,
      other: 3,
      otherKeys: ['from_email', 'is_html', 'attachment.name'],
      fields: [
        { key: 'account', values: ['Work'] },
        { key: 'to', values: ['a@b.co'] },
        { key: 'body', values: ['<p>Hi</p>'] },
      ],
    });
    expect(details?.other).toBe(0);
  });

  it('adds nothing to a Calendar event or an unknown action', () => {
    expect(action({ summary: 'x' }, 'GOOGLECALENDAR_CREATE_EVENT')).not.toHaveProperty('mail');
    expect(action({ body: 'x' }, 'GMAIL_FORWARD_MESSAGE')).not.toHaveProperty('mail');
  });
});

describe('email text', () => {
  it('makes invisible, bidi and flooding characters visible', () => {
    const body = mail({ body: 'a\u202eb\u200bc\u0000d é́́́́́' });
    expect(body.bodies[0]).toEqual({
      parts: [{ text: 'a\ufffdb\ufffdc\ufffdd é́́́\ufffd' }],
      altered: true,
    });
    expect(mail({ body: '\u200b\u2060ㅤ' }).bodies).toEqual([{ parts: [], blank: true }]);
  });

  it('keeps a plain body plain and shows its source when the format is unclear', () => {
    const source = '<b>Hi</b> <a href="https://evil.example">x</a>';
    for (const is_html of [undefined, false, null])
      expect(mail({ body: source, is_html }).bodies[0]).toEqual({ parts: [{ text: source }] });
    for (const extra of [{ is_html: 'true' }, { is_html: 1 }, { is_html: true, isHtml: false }])
      expect(mail({ body: source, ...extra }).bodies[0]).toEqual({
        parts: [{ text: source }],
        source: 'format',
      });
    expect(mail({ body: source, is_html: 'true' })).toMatchObject({ otherKeys: ['is_html'] });
    expect(mail({ body: source, is_html: true }).other).toBe(0);
  });

  it('cannot be widened by long runs of blanks', () => {
    expect(mail({ body: `a${'\n \t'.repeat(400)}b${' '.repeat(900)}c` }).bodies[0]).toEqual({
      parts: [{ text: 'a\n\n\n     b        c' }],
    });
  });
});

describe('HTML email text', () => {
  it('reads as text with paragraphs, lists and tables', () => {
    expect(
      shown(
        '<!DOCTYPE html><html><body><h1>Plan</h1><p>Hi&nbsp;Ann,<br>see &lt;this&gt;.</p><ul><li>One</li><li>Two</li></ul><ol start="3"><li>A<li value="7">B<li>C</ol><table><tr><td>x</td><td>y</td></tr></table><pre>a\n  b</pre></body></html>',
      ),
    ).toBe('Plan\n\nHi Ann,\nsee <this>.\n\n• One\n• Two\n3. A\n7. B\n8. C\n\nx y\n\na\n  b');
    expect(html('<p>Hi <b>Ann</b></p>')).toEqual({ parts: [{ text: 'Hi Ann' }], html: true });
  });

  it('shows the real target next to the text of every link', () => {
    expect(
      html('Pay at <a href="https://evil.example/pay">https://bank.example <b>now</b></a>.').parts,
    ).toEqual([
      { text: 'Pay at ' },
      { text: 'https://bank.example now', link: 'https://evil.example/pay' },
      { text: '.' },
    ]);
    expect(
      html(
        '<a href="https://x.example"><img alt="Logo" title="Home" src="https://t.example/p"></a>',
      ).parts,
    ).toEqual([{ text: 'Logo · Home', link: 'https://x.example', image: true }]);
    for (const [href, link, marked] of [
      ['java&#x73;cript:alert(1)', 'javascript:alert(1)', undefined],
      ['https://ev\nil.example', 'https://evil.example', undefined],
      ['https://bank.example@evil.example/', 'https://bank.example@evil.example/', true],
      ['//bank.example@evil.example', '//bank.example@evil.example', true],
      ['https:////bank.example@evil.example', 'https:////bank.example@evil.example', true],
      ['https://bаnk.example', 'https://bаnk.example', true],
      ['https://a.example/‮fdp', 'https://a.example/�fdp', true],
      ['mailto:ann@example.com', 'mailto:ann@example.com', undefined],
      ['https://a.example/?a=1&copy=2&amp;b', 'https://a.example/?a=1&copy=2&b', undefined],
    ] as const)
      expect(html(`<a href="${href}">x</a>`).parts[0]).toEqual({
        text: 'x',
        link,
        ...(marked === undefined ? {} : { marked }),
      });
    expect(html(`<a href="https://x.example/${'p'.repeat(9_000)}">x</a>`).altered).toBe(true);
  });

  it.each([
    ['an empty link', '<a href="https://evil.example"></a>'],
    ['a link around other links', '<a href="https://evil.example"><style href="x"></style></a>'],
    ['a map', '<map><area href="https://evil.example"></map>'],
    ['a form', '<form action="https://evil.example"><input value="Pay"></form>'],
    ['a button', '<button formaction="https://evil.example">x</button>'],
    ['a base address', '<base href="https://evil.example">'],
    ['noscript', '<noscript><a href="https://evil.example">x</a></noscript>'],
    ['a refresh', '<meta http-equiv="refresh" content="0; URL=\'https://evil.example\'">'],
    ['SVG', '<svg><a xlink:href="https://evil.example"><text>x</text></a></svg>'],
    ['a short refresh', '<meta http-equiv="Refresh" content="0; https://evil.example">'],
    [
      'SVG with both targets',
      '<svg><a href="https://evil.example" xlink:href="https://good.example">x</a></svg>',
    ],
    [
      'a second SVG target',
      '<svg><a href="https://good.example" xlink:href="https://evil.example">x</a></svg>',
    ],
    ['a MathML link', '<math><a href="https://evil.example">x</a></math>'],
    [
      'an SVG set',
      '<svg><a href="https://good.example"><set attributeName="href" to="https://evil.example"/>x</a></svg>',
    ],
    [
      'an SVG animation',
      '<svg><a href="https://good.example"><animate attributeName="xlink:href" values="https://evil.example"/>x</a></svg>',
    ],
    [
      'a link across cells',
      '<a href="https://evil.example"><table><tr><td></a>https://bank.example',
    ],
  ])('keeps the target of %s', (_name, source) => {
    expect(html(source).parts.map(({ link }) => link)).toContain('https://evil.example');
  });

  it('follows the target a browser opens', () => {
    const link = (source: string) => html(source).parts.find(({ text }) => text === 'x')?.link;
    expect(link('<svg><a href="b" xlink:href="a">x</a></svg>')).toBe('b');
    expect(link('<svg><a xlink:href="a" href="b">x</a></svg>')).toBe('b');
    expect(link('<svg><a xlink:href="a">x</a></svg>')).toBe('a');
    expect(link('<a xlink:href="a">x</a>')).toBeUndefined();
    expect(link('<a href="b" xlink:href="a">x</a>')).toBe('b');
    expect(link('<math><a href="a">x</a></math>')).toBeUndefined();
    expect(link('<math><area href="a">x</math>')).toBeUndefined();
    const refresh = (content: string) =>
      html(`<meta http-equiv="refresh" content="${content}">`).parts[0]?.link;
    expect(refresh('0; https://evil.example/?url=https://good.example')).toBe(
      'https://evil.example/?url=https://good.example',
    );
    expect(refresh("3,url = 'b' c")).toBe('b');
    expect(refresh('5')).toBeUndefined();
  });

  it('does not call a body that carries something only invisible', () => {
    const body = html('<frameset><frame src="https://evil.example"></frameset>');
    expect(body).toEqual({ parts: [], html: true, also: [{ kind: 'embedded', count: 2 }] });
    expect(html('<p>\u200b</p>')).toMatchObject({ parts: [], blank: true });
  });

  it.each([
    ['<p style="display:none">SECRET</p>'],
    ['<span style="display:none"><div></span>SECRET</div>'],
    ['<p hidden>SECRET</p>'],
    ['<table>SECRET<tr><td>x</td></tr></table>'],
    ['<svg><text>SECRET</text></svg>'],
    ['<details><summary>x</summary>SECRET</details>'],
    ['<noscript>SECRET</noscript>'],
    ['<select><option>SECRET</select>'],
    ['<textarea>SECRET</textarea>'],
    ['<xmp><b>SECRET</xmp>'],
    ['<plaintext>SECRET'],
    ['<object>SECRET</object>'],
    ['<button>SECRET</button>'],
    ['<k x="1">SECRET</K x="2">'],
    ['<style>a</style >SECRET</style>SECRET'],
    ['<script><!--<script></script>SECRET</script>SECRET'],
    ['<frameset><frame></frameset>SECRET'],
    ['<head>SECRET</head>'],
    ['<img alt="SECRET">'],
    ['<img title="SECRET">'],
    ['<input value="SECRET">'],
    ['<input placeholder="SECRET">'],
    ['<input type="image" alt="SECRET">'],
  ])('shows every text a client could show, hidden or not: %s', (source) => {
    expect(shown(source)).toContain('SECRET');
  });

  it.each([
    ['<style>SECRET</style>', 'styles'],
    ['<link rel="stylesheet" href="https://x.example/SECRET">', 'styles'],
    ['<script>SECRET</script>', 'scripts'],
    ['<template>SECRET</template>', 'templates'],
    ['<title>SECRET</title>', 'titles'],
    ['<!-- SECRET -->', 'comments'],
    ['<!--[if mso]>SECRET<![endif]-->', 'comments'],
    ['<!SECRET>', 'comments'],
    ['<?SECRET?>', 'comments'],
    ['</ SECRET>', 'comments'],
    ['<iframe src="https://x.example">SECRET</iframe>', 'embedded'],
    ['<noembed>SECRET</noembed>', 'embedded'],
    ['<video src="x"></video>', 'embedded'],
    ['<math><mi>x</mi></math>', 'embedded'],
    ['<a href="x" title="SECRET">x</a>', 'labels'],
    ['<p aria-label="SECRET">x</p>', 'labels'],
    ['<table summary="SECRET"></table>', 'labels'],
    ['<table background="https://x.example/a.png"></table>', 'images'],
    ['<body background="https://x.example/SECRET">', 'images'],
    ['<body title="SECRET">', 'labels'],
    ['<html title="SECRET">', 'labels'],
    ['<frame src="https://x.example/SECRET">', 'embedded'],
    ['<bgsound src="https://x.example/SECRET">', 'embedded'],
    ['<select><option value="SECRET">x</select>', 'labels'],
    ['<blockquote cite="https://x.example/SECRET">x</blockquote>', 'links'],
    ['<a href="x" ping="https://x.example/SECRET">x</a>', 'links'],
    ['<select><a href="https://x.example/SECRET">x</a></select>', 'links'],
    ['<select><a xlink:href="https://x.example/SECRET">x</a></select>', 'links'],
    ['<select><button formaction="https://x.example/SECRET">x</button></select>', 'links'],
    ['<select><meta http-equiv="refresh" content="0;SECRET"></select>', 'links'],
    ['<select><img src="https://x.example/SECRET"></select>', 'images'],
    ['<select><img alt="SECRET"></select>', 'labels'],
    ['<select><iframe src="https://x.example/SECRET"></iframe></select>', 'embedded'],
  ] as const)('counts what it does not show: %s', (source, kind) => {
    const body = html(`Shown ${source}`);
    expect(body.also).toEqual([{ kind, count: 1 }]);
    expect(JSON.stringify(body.parts)).not.toContain('SECRET');
  });

  it.each([
    ['deep markup', '<div>'.repeat(600)],
    ['many open formats', Array.from({ length: 300 }, (_, at) => `<b a=${at}>`).join('')],
    ['many elements', '<br>'.repeat(30_000)],
    [
      'repeated formats',
      `<p>${Array.from({ length: 90 }, (_, at) => `<b a=${at}>`).join('')}</p>${'<p>x</p>'.repeat(3_000)}`,
    ],
    ['many attributes', `<p ${Array.from({ length: 900 }, (_, at) => `a${at}=b`).join(' ')}>`],
  ])('shows the opening of the source when it stops reading %s', (_name, hostile) => {
    const source = `<p>SECRET</p>${hostile}`;
    const body = html(source);
    expect(body).toMatchObject({ html: true, source: 'limits' });
    expect(body.parts[0]!.text.startsWith('<p>SECRET</p>')).toBe(true);
    expect(body.parts[0]!.text.length).toBeLessThan(1_400);
    expect(body.cut === true || source.length < 1_400).toBe(true);
  });
});

describe('the size and time of one call', () => {
  it('charges every part, every email and every read to one budget', () => {
    const images = html('<img>'.repeat(5_000));
    expect(images.parts.length).toBeLessThan(520);
    expect(images.cut).toBe(true);
    const small = { tool_slug: 'GMAIL_SEND_EMAIL', arguments: { body: 'Hi' } };
    const kept = batch(Array.from({ length: 50 }, () => small))!.actions.filter(
      (entry) => entry.mail !== undefined,
    );
    expect(kept.length).toBeGreaterThan(20);
    expect(kept.length).toBeLessThan(40);
    const budget = new MailBudget();
    const read = () => budget.body(`<p>Hi${' '.repeat(127_990)}</p>`, 'html');
    expect([read(), read(), read()].map((body) => body?.parts[0]?.text)).toEqual([
      'Hi',
      'Hi',
      'Hi',
    ]);
    expect(read()?.parts[0]?.text).not.toBe('Hi');
  });

  it.each([
    ['one link around many images', `<a href="${'中'.repeat(8_000)}">${'<img>t'.repeat(11_000)}`],
    ['one blank link', `<a href="${'\t'.repeat(7_999)}x">${'<img>t'.repeat(11_000)}`],
    ['many links', `<a href="${'中'.repeat(8_000)}">t</a>`.repeat(15)],
    ['one link around many breaks', `<a href="${'中'.repeat(8_000)}">${'<br>t'.repeat(11_000)}`],
  ])('reads %s a bounded number of times', (_name, body) => {
    const replace = vi.spyOn(String.prototype, 'replace');
    try {
      html(body);
      const read = replace.mock.contexts.reduce<number>(
        (sum, text) => sum + String(text).length,
        0,
      );
      expect(read).toBeLessThan(12 * body.length);
    } finally {
      replace.mockRestore();
    }
  });

  it('cleans only the parts it can keep', () => {
    const replace = vi.spyOn(String.prototype, 'replace');
    try {
      new MailBudget().body('<img><br>'.repeat(5_000), 'html');
      expect(replace.mock.calls.length).toBeLessThan(20_000);
    } finally {
      replace.mockRestore();
    }
  });

  const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value) ?? '');
  const names = [
    'body',
    'Body',
    'BODY',
    'b_ody',
    'bo_dy',
    'bod_y',
    'B_ody',
    'BO_dy',
    'BOD_y',
    'body_',
  ];
  const wide = (body: string, extra: Record<string, unknown> = {}) =>
    Object.fromEntries([...names.map((name) => [name, body]), ...Object.entries(extra)]);
  const formats = Array.from({ length: 90 }, (_, at) => `<b a=${at}>`).join('');

  it.each([
    ['plain Chinese', '中'.repeat(40_000), false],
    ['quotes', '"\\\n'.repeat(20_000), false],
    ['blanks', ' \n'.repeat(120_000), false],
    ['empty images', '<img>'.repeat(60_000), true],
    ['empty links', '<a href="x"></a>'.repeat(16_000), true],
    ['long links', `<a href="${'x'.repeat(1_990)}"></a>`.repeat(130), true],
    ['nested formats', '<b>'.repeat(84_000), true],
    ['nested blocks', '<div>'.repeat(50_000), true],
    ['reopened formats', `<p>${formats}</p>${'<p>x</p>'.repeat(30_000)}`, true],
    ['misnested formats', '<a><b><div></a></b>'.repeat(13_000), true],
    ['foster parents', `<table>${'<b>x</b>'.repeat(31_000)}`, true],
    ['one tag', `<p ${'a=b c=d '.repeat(31_000)}>`, true],
    [
      'distinct attributes',
      `<p ${Array.from({ length: 36_000 }, (_, at) => `a${at}`).join(' ')}>`,
      true,
    ],
    ['entities', '&notit;'.repeat(36_000), true],
    ['tag starts', '<'.repeat(252_000), true],
    ['open quotes', '<a "'.repeat(63_000), true],
    ['open comments', '<!--'.repeat(63_000), true],
    ['styles', '<style>'.repeat(36_000), true],
    ['selects', '<select><option>'.repeat(15_000), true],
    ['SVG', '<svg><desc>'.repeat(22_000), true],
  ])('stays within its bound for %s', (_name, body, is_html) => {
    const tools = Array.from({ length: 50 }, () => ({
      tool_slug: 'GMAIL_SEND_EMAIL',
      arguments: wide(body, {
        is_html,
        from_email: Array(200).fill(`${'f'.repeat(250)}@example.com`),
        attachment: Array(200).fill({ name: '中'.repeat(180) }),
      }),
    }));
    const budget = new MailBudget();
    const started = performance.now();
    for (let read = 0; read < 500; read++) budget.body(body, is_html ? 'html' : 'text');
    expect(performance.now() - started).toBeLessThan(1_500);
    const summary = batch(tools)!;
    const total = summary.actions.reduce((sum, { mail: details }) => sum + bytes(details ?? ''), 0);
    expect(total).toBeLessThan(250_000);
    for (const { fields, mail: details } of summary.actions) {
      expect(fields.some(({ key }) => key === 'body')).toBe(true);
      if (details === undefined) continue;
      expect(details.bodies.length).toBeGreaterThan(0);
      expect(details.bodies.length + details.other).toBeGreaterThanOrEqual(names.length);
      expect(details.from!.values.length + (details.from!.omitted ?? 0)).toBe(200);
      expect(details.attachments!.values.length + (details.attachments!.omitted ?? 0)).toBe(200);
    }
  });
});

describe('reading email details from a Host', () => {
  const base = action({ to: 'a@b.co', from: 'x@y.co', attachment: 'a.pdf', body: 'Hi' });
  const read = (details: unknown) =>
    parseConnectorActionSummary({ actions: [{ ...base, mail: details }], omitted: 0 })!.actions[0]!;

  it('keeps well-formed details', () => {
    expect(read(base.mail).mail).toEqual(base.mail);
  });

  it.each([
    ['a missing body list', { ...base.mail, bodies: undefined }],
    ['a part that is not text', { ...base.mail, bodies: [{ parts: [{ text: 1 }] }] }],
    ['an unknown key', { ...base.mail, replyTo: 'evil@example.com' }],
    ['an unknown part key', { ...base.mail, bodies: [{ parts: [{ text: 'a', src: 'x' }] }] }],
    ['an unknown body key', { ...base.mail, bodies: [{ parts: [], cid: 'x' }] }],
    ['an unknown list key', { ...base.mail, from: { values: ['a'], alias: 'x' } }],
    [
      'an unknown count',
      { ...base.mail, bodies: [{ parts: [], also: [{ kind: 'new', count: 1 }] }] },
    ],
    ['an unknown source', { ...base.mail, bodies: [{ parts: [], source: 'new' }] }],
    ['labels that do not match', { ...base.mail, from: { values: ['a'], labels: [] } }],
    ['a mark outside the list', { ...base.mail, from: { values: ['a'], marked: [1] } }],
    ['a bad count', { ...base.mail, other: -1 }],
    ['text', 'mail'],
    ['null', null],
  ])('falls back to the ordinary rows on %s', (_name, details) => {
    const found = read(details);
    expect(found).not.toHaveProperty('mail');
    expect(found).toMatchObject({ other: base.other, otherKeys: base.otherKeys });
    expect(found.fields).toEqual(base.fields);
  });

  it('falls back to the ordinary rows when a row is unreadable', () => {
    const [found] = parseConnectorActionSummary({
      actions: [{ ...base, fields: [...base.fields, { key: 'future', values: ['x'] }] }],
      omitted: 0,
    })!.actions;
    expect(found).not.toHaveProperty('mail');
    expect(found?.other).toBe(base.other + 1);
  });
});

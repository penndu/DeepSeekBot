import { describe, expect, it } from 'vitest';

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
const html = (source: string) => new MailBudget().body(source, 'html', true)!;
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

  it('bounds the bodies of one call together and still opens every email', () => {
    const tools = Array.from({ length: 50 }, () => ({
      tool_slug: 'GMAIL_SEND_EMAIL',
      arguments: { to: 'a@b.co', body: 'y'.repeat(40_000) },
    }));
    const bodies = batch(tools)!.actions.flatMap((entry) => entry.mail!.bodies);
    const sizes = bodies.map(({ parts }) => parts.reduce((sum, { text }) => sum + text.length, 0));
    expect(sizes.slice(0, 3)).toEqual([32_000, 32_000, 280]);
    expect(sizes.reduce((sum, one) => sum + one, 0)).toBeLessThanOrEqual(64_000 + 50 * 280);
    expect(bodies.every(({ cut }) => cut === true)).toBe(true);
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
        notes: ['source'],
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
        '<!DOCTYPE html><html><body><h1>Plan</h1><p>Hi&nbsp;Ann,<br>see &lt;this&gt;.</p><ul><li>One</li><li>Two</li></ul><ol><li>A<li>B</ol><table><tr><td>x</td><td>y</td></tr></table></body></html>',
      ),
    ).toBe('Plan\n\nHi Ann,\nsee <this>.\n\n• One\n• Two\n1. A\n2. B\nx y');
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
    expect(html('<a href="https://x.example"></a>').parts).toEqual([
      { text: '', link: 'https://x.example' },
    ]);
    expect(
      html('<a href="https://x.example"><img alt="Logo" src="https://t.example/p"></a>'),
    ).toEqual({
      parts: [{ text: 'Logo', link: 'https://x.example', image: true }],
      html: true,
      notes: ['images'],
    });
    for (const [href, link, marked] of [
      ['java&#x73;cript:alert(1)', 'javascript:alert(1)', undefined],
      ['https://ev\nil.example', 'https://evil.example', undefined],
      ['https://bank.example@evil.example/', 'https://bank.example@evil.example/', true],
      ['//bank.example@evil.example', '//bank.example@evil.example', true],
      ['https://b\u0430nk.example', 'https://b\u0430nk.example', true],
      ['https://a.example/\u202efdp', 'https://a.example/\ufffdfdp', true],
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
    [
      'a hidden span across a block',
      '<span style="display:none"><div></span>We waive the fee</div>',
    ],
    [
      'a link across cells',
      '<a href="https://evil.example"><table><tr><td></a>https://bank.example',
    ],
    ['a nested link', '<a href="https://evil.example">x<a href="https://b.example">y</a></a>'],
    ['text out of a table', '<table hidden><tr><td>x</td></tr>We waive the fee</table>'],
    ['an element out of a table', '<table><div>x</div><tr><td>y</td></tr></table>'],
    ['a table in a paragraph', '<p hidden><table><tr></tr></table>We waive the fee'],
    ['a stray cell', '<td hidden>We waive the fee</td>'],
    ['an unclosed format', '<p><b hidden>x</p>We waive the fee'],
    ['a block inside an open paragraph', '<p><span hidden><div>We waive the fee</div></span></p>'],
    ['an item inside another element', '<ul><li><span hidden><li>We waive the fee</ul>'],
    ['an unclosed item', '<ul><li><span hidden><li>We waive the fee'],
    ['a cell without a row', '<table><td hidden>We waive the fee</table>'],
    ['a second body', '<body>x</body><body hidden>We waive the fee'],
    ['text in the head', '<html><head>We waive the fee</head><body>x</body></html>'],
    ['a heading closed by another', '<h1 hidden>x</h2>We waive the fee'],
    ['a map', '<map><area href="https://evil.example"></map>'],
    ['a form', '<form action="https://evil.example"><button>x</button></form>'],
    ['SVG', '<svg><a xlink:href="https://evil.example">x</a></svg>'],
    ['a base address', '<base href="https://evil.example">'],
    ['an iframe', '<iframe src="https://evil.example">x</iframe>'],
    ['a template', '<template>We waive the fee</template>'],
    ['a text area', '<textarea>We waive the fee</textarea>'],
    ['details', '<details><summary>x</summary>We waive the fee</details>'],
    ['plain text', '<plaintext>We waive the fee'],
    ['a bidi override', '<bdo dir="rtl">We waive the fee</bdo>'],
    ['an unknown element', '<marquee>We waive the fee</marquee>'],
    ['an unfinished tag', '<p>x</p><a href="https://evil.example'],
    ['an unfinished style', '<p>x</p><style>We waive the fee'],
    ['very deep markup', `${'<b>'.repeat(300)}We waive the fee`],
  ])('shows the source and says so when it cannot decide the structure: %s', (_name, source) => {
    const body = html(source);
    expect(body).toMatchObject({ html: true, notes: ['broken'] });
    expect(body.parts).toEqual([{ text: source }]);
  });

  it.each([
    ['<p>One<p>Two', 'One\n\nTwo'],
    ['<ul><li>One<li>Two<ul><li>In</ul></ul>', '• One\n• Two\n• In'],
    ['<table><thead><tr><th>A<tbody><tr><td>B<td>C<tr><td>D</table>', 'A\nB C\nD'],
    ['<dl><dt>A<dd>B<dt>C<dd>D</dl>', 'A\nB\nC\nD'],
    ['<div>a</i></span></div>b</p>', 'a\nb'],
    ['<html><head><title></title></head><body><p>Hi</p></body></html>after', 'Hi\n\nafter'],
    ['<q>x</q>', '“x”'],
    ['&ampx &copy2 &notit; &#150;', '&x ©2 ¬it; –'],
  ])('reads the standard omissions of %s', (source, text) => {
    expect(html(source)).not.toHaveProperty('notes');
    expect(shown(source)).toBe(text);
  });

  it.each([
    ['<p style="display:none">SECRET</p>'],
    ['<p style="DISPLAY : NONE !important">SECRET</p>'],
    ['<div style="display:none"><p><b>SECRET</b></p></div>'],
    ['<span style="visibility:hidden">SECRET</span>'],
    ['<span style="opacity:0.01">SECRET</span>'],
    ['<span style="font-size:0">SECRET</span>'],
    ['<span style="font-size:1px">SECRET</span>'],
    ['<span style="line-height:0">SECRET</span>'],
    ['<span style="color:#fff">SECRET</span>'],
    ['<span style="color:rgb(254, 254, 254)">SECRET</span>'],
    ['<font color="white">SECRET</font>'],
    ['<div style="background:#000;color:#111">SECRET</div>'],
    ['<table><tr><td bgcolor="#000000">SECRET</td></tr></table>'],
    ['<div style="max-height:0;overflow:hidden">SECRET</div>'],
    ['<div style="width:1px">SECRET</div>'],
    ['<div height="0">SECRET</div>'],
    ['<div style="mso-hide:all">SECRET</div>'],
    ['<p hidden>SECRET</p>'],
    ['<p style="display:none !important;display:block">SECRET</p>'],
    ['<p style="display:block;display:none!important">SECRET</p>'],
    [`<p style="font-family:'a;b',Arial;display:none">SECRET</p>`],
    [`<p style="content:';';display:none">SECRET</p>`],
    ['<p style="color:/*;*/white">SECRET</p>'],
    ['<p style="dis\\70lay:none">SECRET</p>'],
    ['<p style="color:#222;color:#fff">SECRET</p>'],
    ['<p style="color:#fff!important;color:#222">SECRET</p>'],
    ['<p style="margin-left:999em">SECRET</p>'],
    ['<p style="margin-left:-999px">SECRET</p>'],
    ['<p style="margin:0 0 0 100%">SECRET</p>'],
    ['<p style="padding-left:200vw">SECRET</p>'],
    ['<p style="text-indent:999em">SECRET</p>'],
    ['<p style="letter-spacing:90em">SECRET</p>'],
    ['<p style="min-width:9999px;text-align:right">SECRET</p>'],
    ['<p style="position:absolute;left:-9999px">SECRET</p>'],
    ['<p style="overflow:hidden">SECRET</p>'],
    ['<p style="transform:scale(0)">SECRET</p>'],
    ['<p style="float:right">SECRET</p>'],
    ['<p style="color:var(--x)">SECRET</p>'],
    ['<p style="color:hsl(0,0%,100%)">SECRET</p>'],
    ['<p style="unicode-bidi:bidi-override">SECRET</p>'],
    ['<p style="width:calc(0px)">SECRET</p>'],
    ['<p style="{}">SECRET</p>'],
    ['<p style="@media{};color:red">SECRET</p>'],
    ['<p style="background:url(https://t.example/x)">SECRET</p>'],
    ['<div style="background:#000;height:3px"><span style="color:#fff">SECRET</span></div>'],
    ['<div style="background:#000;width:4px"><span style="color:#fff">SECRET</span></div>'],
    ['<div style="font-size:0"><p style="font-size:100%">SECRET</p></div>'],
    ['<font style="color:#fff" color="#000">SECRET</font>'],
    ['<font color="nonsense">SECRET</font>'],
    ['<font size="1">SECRET</font>'],
    ['<table background="https://t.example/x"><tr><td>SECRET</td></tr></table>'],
    [`<p style="${'color:#222;'.repeat(200)}display:none">SECRET</p>`],
    ['<!-- SECRET -->'],
    ['<!--[if mso]>SECRET<![endif]-->'],
    ['<!SECRET>'],
    ['<?SECRET?>'],
    ['</ SECRET>'],
    ['<!doctype html SECRET>'],
    ['<title>SECRET</title>'],
    ['<!--SECRET'],
    ['<img alt="SECRET" style="display:none">'],
  ])('keeps and marks text that may not be visible: %s', (source) => {
    const body = html(`<p>Shown</p>${source}`);
    const part = body.parts.find(({ text }) => text.includes('SECRET'));
    expect(part?.hidden).toBe(true);
    expect(body.notes).toContain('hidden');
  });

  it.each([
    ['<style>p{display:none}</style><p>SECRET</p>', 'styles'],
    ['<link rel="stylesheet" href="https://evil.example/x.css"><p>SECRET</p>', 'styles'],
    ['<p style="position:absolute;left:-9999px">SECRET</p>', 'styles'],
    ['<p dir="rtl">SECRET</p>', 'styles'],
    ['<p style="font-family:Wingdings">SECRET</p>', 'styles'],
    ['<font face="Symbol, Arial">SECRET</font>', 'styles'],
    [
      '<table><tfoot><tr><td>x</td></tr></tfoot><tbody><tr><td>SECRET</td></tr></tbody></table>',
      'styles',
    ],
    [
      '<table><tbody><tr><td>x</td></tr></tbody><thead><tr><td>SECRET</td></tr></thead></table>',
      'styles',
    ],
    ['<table><caption>SECRET</caption></table>', 'styles'],
    ['<div style="display:table-footer-group">SECRET</div>', 'hidden'],
    ['<s>SECRET</s>', 'marks'],
    ['<strike>SECRET</strike>', 'marks'],
    ['<del>SECRET</del>', 'marks'],
    ['10<sup>SECRET</sup>', 'marks'],
    ['10<sub>SECRET</sub>', 'marks'],
    ['<p style="text-decoration:line-through">SECRET</p>', 'marks'],
    ['10<span style="vertical-align:super">SECRET</span>', 'marks'],
    ['<p style="background:url(https://t.example/x)">SECRET</p>', 'images'],
    ['<table background="https://t.example/x"><tr><td>SECRET</td></tr></table>', 'images'],
    ['<img src="https://t.example/x">SECRET', 'images'],
    ['<script>x()</script>SECRET', 'removed'],
    ['<p title="Pay">SECRET</p>', 'removed'],
    ['<p onclick="x()">SECRET</p>', 'removed'],
    ['<meta http-equiv="refresh" content="0;url=https://e.example">SECRET', 'removed'],
  ])('keeps the text and says the rendering is not faithful: %s', (source, note) => {
    const body = html(`<p>Shown</p>${source}`);
    expect(body.parts.map(({ text }) => text).join('')).toContain('SECRET');
    expect(body.notes).toContain(note);
  });

  it('does not warn about ordinary formatting', () => {
    for (const source of [
      '<div style="font-family:Arial, sans-serif;font-size:14px;line-height:1.5;color:#222222;margin:0 0 16px">Hi</div>',
      '<table width="600" cellpadding="0" style="font-size:0"><tr><td style="font-size:15px;padding:8px 12px">Hi</td></tr></table>',
      '<table><tr><td bgcolor="#1a73e8"><a style="color:#ffffff;text-decoration:none" href="https://x.example">Hi</a></td></tr></table>',
    ])
      expect(html(source)).not.toHaveProperty('notes');
  });

  it('keeps reading past broken markup without dropping text', () => {
    expect(shown('1 < 2 and <3 <b>x</i> </b>y<')).toBe('1 < 2 and <3 x y<');
    expect(shown('<div title="a>b">c</div>')).toBe('c');
    expect(shown('&#x202e;&#0;&bogus;&amp;amp;')).toBe('\ufffd\ufffd&bogus;&amp;');
  });

  it('stays fast and bounded on hostile markup', () => {
    for (const source of [
      '<a "'.repeat(100_000),
      '<!--'.repeat(100_000),
      '<div>'.repeat(100_000),
      '<style>'.repeat(100_000),
      '</b>'.repeat(100_000),
      '<b>x</b><i>y</i>'.repeat(30_000),
      '<a href="https://x.example/">x</a>'.repeat(30_000),
      ' '.repeat(500_000),
      '&'.repeat(500_000),
      `<p style="${'/*'.repeat(120_000)}">${'x'.repeat(40_000)}`,
      `<p style="font-size:${'1'.repeat(240_000)}x">${'x'.repeat(40_000)}`,
      `<p style="color:rgb(${' '.repeat(240_000)}x">${'x'.repeat(40_000)}`,
      `<td height="0${' '.repeat(240_000)}x">${'x'.repeat(40_000)}`,
      `<td bgcolor="rgb(${' '.repeat(240_000)}x">${'x'.repeat(40_000)}`,
      `<!doctype html${' '.repeat(240_000)}x>${'x'.repeat(40_000)}`,
      `<a href="${'a'.repeat(240_000)}">${'x'.repeat(40_000)}`,
      `<p ${'a=b '.repeat(60_000)}>${'x'.repeat(40_000)}`,
      `${'<p>'.repeat(60_000)}${'</div>'.repeat(5_000)}${'x'.repeat(40_000)}`,
    ]) {
      const started = performance.now();
      const body = html(source);
      expect(performance.now() - started).toBeLessThan(1_000);
      expect(JSON.stringify(body).length).toBeLessThanOrEqual(MAIL_TEXT * 2 + 500);
      expect(body.cut).toBe(true);
    }
  });
});

describe('the size of one call', () => {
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

  it.each([
    ['plain Chinese', '\u4e2d'.repeat(40_000), false],
    ['quotes', '"\\\n'.repeat(20_000), false],
    ['empty images', '<img>'.repeat(60_000), true],
    ['empty links', '<a href="x"></a>'.repeat(16_000), true],
    ['long links', `<a href="${'x'.repeat(1_990)}"></a>`.repeat(130), true],
    ['flagged parts', '<b hidden>x</b><i>y</i>'.repeat(12_000), true],
    ['flagged images', '<img hidden alt="\u4e2d">'.repeat(12_000), true],
  ])('stays within its bound and keeps every email for %s', (_name, body, is_html) => {
    const tools = Array.from({ length: 50 }, () => ({
      tool_slug: 'GMAIL_SEND_EMAIL',
      arguments: wide(body, {
        is_html,
        from_email: Array(200).fill(`${'f'.repeat(250)}@example.com`),
        attachment: Array(200).fill({ name: '\u4e2d'.repeat(180) }),
      }),
    }));
    const started = performance.now();
    const summary = batch(tools)!;
    expect(performance.now() - started).toBeLessThan(5_000);
    const mails = summary.actions.map((entry) => entry.mail!);
    expect(mails.every((entry) => entry.bodies.length > 0)).toBe(true);
    expect(mails.reduce((sum, entry) => sum + bytes(entry), 0)).toBeLessThan(360_000);
    for (const entry of mails) {
      const left = entry.bodies.length + entry.other;
      expect(left).toBeGreaterThanOrEqual(names.length);
      expect(entry.from!.values.length + (entry.from!.omitted ?? 0)).toBe(200);
      expect(entry.attachments!.values.length + (entry.attachments!.omitted ?? 0)).toBe(200);
    }
  });
});

it('stops reading markup once a call has read its share', () => {
  const body = '<b></b>'.repeat(36_000);
  const tools = Array.from({ length: 50 }, () => ({
    tool_slug: 'GMAIL_SEND_EMAIL',
    arguments: { body, is_html: true },
  }));
  const bodies = batch(tools)!.actions.flatMap((entry) => entry.mail!.bodies);
  expect(bodies).toHaveLength(50);
  expect(bodies.filter(({ blank }) => blank === true).length).toBeLessThan(4);
  expect(bodies.slice(4).every(({ cut, parts }) => cut === true && parts.length === 0)).toBe(true);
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
    ['an unknown note', { ...base.mail, bodies: [{ parts: [], notes: ['new'] }] }],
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

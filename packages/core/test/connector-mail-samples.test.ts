import { describe, expect, it } from 'vitest';

import { connectorMailWarnings } from '@botharness/host-client/shared/connector-mail';
import { MailBudget } from '../src/connectors/mail-body.js';

const samples: [name: string, html: string, text: string][] = [
  [
    'plain paragraphs',
    '<p>Hi Ann,</p><p>The agenda is below.</p><ul><li>Prototype</li><li>Feedback</li></ul><p>Thanks,<br>Ada</p>',
    'Hi Ann,\n\nThe agenda is below.\n\n• Prototype\n• Feedback\n\nThanks,\nAda',
  ],
  [
    'Outlook',
    `<html xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><!--[if gte mso 9]><xml><o:OfficeDocumentSettings/></xml><![endif]--><style><!-- p.MsoNormal {margin:0cm;font-size:11.0pt;font-family:"Calibri",sans-serif} --></style></head><body lang="EN-US" link="#0563C1" vlink="#954F72" style="word-wrap:break-word"><div class="WordSection1"><p class="MsoNormal"><span style="font-size:11.0pt;mso-fareast-language:EN-US">Hi Ann,<o:p></o:p></span></p><p class="MsoNormal"><o:p>&nbsp;</o:p></p><p class="MsoNormal">Please find the <b>report</b> attached.<o:p></o:p></p><p class="MsoNormal">Regards,<br>Li Wei<o:p></o:p></p></div></body></html>`,
    'Hi Ann,\n\n\nPlease find the report attached.\n\nRegards,\nLi Wei',
  ],
  [
    'Outlook list',
    `<div><p class="MsoListParagraph" style="text-indent:-18.0pt;mso-list:l0 level1 lfo1"><![if !supportLists]><span style="font-family:Symbol">·<span style="font:7.0pt 'Times New Roman'">&nbsp;&nbsp;&nbsp;</span></span><![endif]>First point<o:p></o:p></p></div>`,
    '·   First point',
  ],
  [
    'a Gmail reply',
    `<div dir="ltr"><div>Thursday works for me.</div><div><br></div><div>Ann</div></div><br><div class="gmail_quote gmail_quote_container"><div dir="ltr" class="gmail_attr">On Mon, Nov 30, 2026 at 9:12 AM Ada &lt;<a href="mailto:ada@northwind.example">ada@northwind.example</a>&gt; wrote:<br></div><blockquote class="gmail_quote" style="margin:0px 0px 0px 0.8ex;border-left:1px solid rgb(204,204,204);padding-left:1ex"><div dir="ltr">Is Thursday at 15:00 good?</div></blockquote></div>`,
    'Thursday works for me.\n\nAnn\n\nOn Mon, Nov 30, 2026 at 9:12 AM Ada <ada@northwind.example> wrote:\nIs Thursday at 15:00 good?',
  ],
  [
    'a Gmail signature',
    `<div dir="ltr">See you then.<br clear="all"><div><br></div><span class="gmail_signature_prefix">-- </span><br><div dir="ltr" class="gmail_signature" data-smartmail="gmail_signature"><div dir="ltr"><b>Ada</b><br><a href="https://northwind.example/" target="_blank">northwind.example</a></div></div></div>`,
    'See you then.\n\n--\nAda\nnorthwind.example',
  ],
  [
    'Apple Mail',
    `<html><head><meta http-equiv="content-type" content="text/html; charset=utf-8"></head><body style="overflow-wrap: break-word; -webkit-nbsp-mode: space; line-break: after-white-space;">Hello Ann,<div><br></div><div>The photos are in the <a href="https://files.northwind.example/a">shared folder</a>.</div><div><br id="lineBreakAtBeginningOfMessage"><div>Sent from my phone</div><br><blockquote type="cite"><div>On 30 Nov 2026, at 09:12, Ada wrote:</div><br class="Apple-interchange-newline"><div>Where are the photos?</div></blockquote></div></body></html>`,
    'Hello Ann,\n\nThe photos are in the shared folder.\n\nSent from my phone\n\nOn 30 Nov 2026, at 09:12, Ada wrote:\n\nWhere are the photos?',
  ],
  [
    'Mailchimp',
    `<!doctype html><html xmlns="http://www.w3.org/1999/xhtml"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Autumn news</title><style type="text/css">p{margin:10px 0;padding:0;}@media only screen and (max-width:480px){.mcnTextContent{width:100%!important}}</style></head><body style="height:100%;margin:0;background-color:#FAFAFA"><!--*|IF:MC_PREVIEW_TEXT|*--><span class="mcnPreviewText" style="display:none;font-size:0px;line-height:0px;max-height:0px;opacity:0;overflow:hidden;visibility:hidden;mso-hide:all">What is new this autumn</span><center><table align="center" border="0" cellpadding="0" cellspacing="0" height="100%" width="100%" id="bodyTable"><tbody><tr><td align="center" valign="top"><!--[if (gte mso 9)|(IE)]><table><tr><td><![endif]--><table class="templateContainer" style="max-width:600px!important"><tbody><tr><td><h1 style="color:#202020">Autumn news</h1><p>Read our <a href="https://northwind.list-manage.example/track/click?u=1&amp;id=2" target="_blank" style="color:#007C89">latest story</a>.</p></td></tr></tbody></table></td></tr><tr><td class="mcnTextContent"><em>Copyright © 2026 Northwind, All rights reserved.</em><br>Want to change how you receive these emails?<br>You can <a href="https://northwind.list-manage.example/unsubscribe">unsubscribe from this list</a>.</td></tr></tbody></table></center></body></html>`,
    'What is new this autumn\n\nAutumn news\n\nRead our latest story.\n\nCopyright © 2026 Northwind, All rights reserved.\nWant to change how you receive these emails?\nYou can unsubscribe from this list.',
  ],
  [
    'a receipt',
    `<table width="600" style="background:#fff"><thead><tr><th>Item</th><th>Qty</th><th>Price</th></tr></thead><tfoot><tr><td colspan="2"><strong>Total</strong></td><td>$30.00</td></tr></tfoot><tbody><tr><td>Notebook</td><td>2</td><td>$20.00</td></tr><tr><td>Pen</td><td>1</td><td><s>$12.00</s> $10.00</td></tr></tbody></table><img src="https://t.example/open.gif" width="1" height="1" alt="">`,
    'Item Qty Price\nTotal $30.00\nNotebook 2 $20.00\nPen 1 $12.00 $10.00',
  ],
  [
    'a button email',
    `<div style="padding:24px;background:#0b57d0;color:#fff"><a href="https://app.northwind.example/confirm?token=abc" style="display:inline-block;background:#fff;color:#0b57d0;padding:12px 24px;border-radius:4px;text-decoration:none">Confirm your address</a></div><p style="font-size:12px;color:#888">If the button does not work, open https://app.northwind.example/confirm?token=abc.</p>`,
    'Confirm your address\n\nIf the button does not work, open https://app.northwind.example/confirm?token=abc.',
  ],
  [
    'a calendar invitation',
    `<div><h2>Review</h2><p><span>When:</span> Thursday 3 Dec 2026 ⋅ 15:00 – 16:00<br><span>Where:</span> Room 3.1 (Main St.North wing)</p><p><a href="https://calendar.northwind.example/r?a=1">Yes</a> <a href="https://calendar.northwind.example/r?a=2">No</a></p></div>`,
    'Review\n\nWhen: Thursday 3 Dec 2026 ⋅ 15:00 – 16:00\nWhere: Room 3.1 (Main St.North wing)\n\nYes No',
  ],
  [
    'a Chinese newsletter',
    `<section style="font-size:16px"><p>各位好：</p><p>会议改到周四。请看<a href="https://northwind.example/agenda">议程。谢谢</a>，有问题请回复。</p></section>`,
    '各位好：\n\n会议改到周四。请看议程。谢谢，有问题请回复。',
  ],
  [
    'a Slack-style digest',
    `<table><tr><td><img alt="Ada" src="a.png" width="36"></td><td><strong>Ada</strong> <span>9:12 AM</span><br>Done.See the <a href="https://files.northwind.example/report.pdf">report.pdf</a> and e.g. node.js notes</td></tr></table>`,
    'Ada Ada 9:12 AM\nDone.See the report.pdf and e.g. node.js notes',
  ],
];

describe('realistic HTML emails', () => {
  it.each(samples)('reads %s as text without a false alarm', (_name, html, text) => {
    const body = new MailBudget().body(html, 'html')!;
    expect(body.source).toBeUndefined();
    expect(body.cut).toBeUndefined();
    expect(
      body.parts
        .map((part) => part.text)
        .join('')
        .trimEnd(),
    ).toBe(text);
    expect(connectorMailWarnings(body).links).toEqual([]);
  });
});

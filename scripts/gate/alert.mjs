const BODIES = {
  slack: (text) => ({ text }),
  discord: (text) => ({ content: text, allowed_mentions: { parse: [] } }),
  lark: (text) => ({ msg_type: 'text', content: { text } }),
};

export function webhookAlert({ kind, url, fetchImpl = fetch }) {
  const body = BODIES[kind];
  if (!body) throw new Error(`Unknown ops alert kind: ${kind}`);
  if (!URL.canParse(url)) throw new Error('The ops webhook URL is not valid');
  return async (text) => {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body(text)),
    });
    const reply = await response.text();
    const larkCode = kind === 'lark' && response.ok ? JSON.parse(reply).code : 0;
    if (!response.ok || larkCode !== 0)
      throw new Error(`The ops webhook returned ${response.status} (code ${String(larkCode)})`);
  };
}

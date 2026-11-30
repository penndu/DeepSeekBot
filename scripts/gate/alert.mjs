const BODIES = {
  slack: (text) => ({ text }),
  discord: (text) => ({ content: text, allowed_mentions: { parse: [] } }),
  lark: (text) => ({ msg_type: 'text', content: { text } }),
};
const TIMEOUT_MS = 15_000;

function usable(url) {
  if (!URL.canParse(url)) return false;
  const { protocol, username, password } = new URL(url);
  return protocol === 'https:' && !username && !password;
}

function post({ url, body, fetchImpl }) {
  const sent = fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return sent
    .then(async (response) => ({
      ok: response.ok,
      status: response.status,
      reply: await response.text(),
    }))
    .catch(({ name }) => ({ ok: false, status: name, reply: '' }));
}

function larkCode(reply) {
  try {
    const { code } = JSON.parse(reply);
    return Number.isInteger(code) ? code : 'none';
  } catch {
    return 'none';
  }
}

export function webhookAlert({ kind, url, fetchImpl = fetch }) {
  const body = BODIES[kind];
  if (!body) throw new Error(`Unknown ops alert kind: ${kind}`);
  if (!usable(url)) throw new Error('The ops webhook URL is not a plain https URL');
  return async (text) => {
    const { ok, status, reply } = await post({ url, body: body(text), fetchImpl });
    const code = kind === 'lark' ? larkCode(reply) : 0;
    if (!ok || code !== 0) throw new Error(`The ops webhook returned ${status} (code ${code})`);
  };
}

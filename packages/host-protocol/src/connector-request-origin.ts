import type { ConnectorRequester, ConnectorRequestOrigin } from './wire.js';

const INVISIBLE_CHARACTER =
  '[\\p{Cc}\\p{Cf}\\p{Cs}\\p{Co}\\p{Zl}\\p{Zp}\\u034f\\u115f\\u1160\\u17b4\\u17b5\\u180b-\\u180f\\u2065\\u2800\\u3164\\uffa0\\ufe00-\\ufe0f\\ufff0-\\ufff8\\u{e0000}-\\u{e0fff}]';
const BREAK = /[\p{Cc}\p{Zl}\p{Zp}]/gu;
const INVISIBLE = new RegExp(INVISIBLE_CHARACTER, 'gu');
const SEPARATOR = /[··•‧∙⋅●⸱・･|]/gu;
const USERNAME = /^[a-z0-9][a-z0-9._-]{1,31}$/u;

export function connectorOriginLabel(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const label = value
    .slice(0, 1024)
    .replace(BREAK, ' ')
    .replace(INVISIBLE, '')
    .replace(SEPARATOR, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  return [...label].slice(0, 128).join('').trim() || undefined;
}

export function connectorMember(name: unknown, username: unknown): ConnectorRequester {
  const label = connectorOriginLabel(name);
  return {
    kind: 'member',
    ...(label === undefined ? {} : { name: label }),
    ...(typeof username === 'string' && USERNAME.test(username) ? { username } : {}),
  };
}

function parseRequester(value: unknown, external: boolean): ConnectorRequester {
  if (value === null || typeof value !== 'object' || !('kind' in value)) return { kind: 'unknown' };
  const { kind } = value;
  if (kind === 'several') return { kind };
  if (external) return { kind: kind === 'outside' ? kind : 'unknown' };
  if (kind === 'owner') return { kind };
  if (kind !== 'member') return { kind: 'unknown' };
  return connectorMember(
    'name' in value ? value.name : undefined,
    'username' in value ? value.username : undefined,
  );
}

export function parseConnectorRequestOrigin(value: unknown): ConnectorRequestOrigin | undefined {
  if (value === null || typeof value !== 'object' || !('kind' in value)) return undefined;
  const { kind } = value;
  if (kind === 'ambiguous' || kind === 'unknown') return { kind };
  if (kind !== 'group' && kind !== 'dm' && kind !== 'external') return undefined;
  const name = connectorOriginLabel('name' in value ? value.name : undefined);
  return {
    kind,
    ...(name === undefined ? {} : { name }),
    requester: parseRequester(
      'requester' in value ? value.requester : undefined,
      kind === 'external',
    ),
  };
}

const copy = {
  en: {
    conversation: {
      group: 'Group',
      dm: 'Direct chat',
      external: 'External conversation',
      ambiguous: 'Several conversations',
      unknown: 'Unknown conversation',
    },
    requester: {
      owner: 'You (Owner)',
      member: 'Member',
      outside: 'Outside sender',
      several: 'Several people',
      unknown: 'Unknown sender',
    },
    from: (detail: string) => `From ${detail}`,
    by: (detail: string) => `Asked by: ${detail}`,
  },
  zh: {
    conversation: {
      group: '群聊',
      dm: '私聊',
      external: '外部会话',
      ambiguous: '多个会话',
      unknown: '来源会话未知',
    },
    requester: {
      owner: '你（Owner）',
      member: '成员',
      outside: '外部发件人',
      several: '多人',
      unknown: '发件人未知',
    },
    from: (detail: string) => `来自${detail}`,
    by: (detail: string) => `请求者：${detail}`,
  },
};

const isolated = (name: string) => `⁨${name}⁩`;

export function connectorRequestOriginText(origin: ConnectorRequestOrigin, locale: 'en' | 'zh') {
  const labels = copy[locale];
  const name = 'name' in origin ? origin.name : undefined;
  return labels.from(
    [labels.conversation[origin.kind], ...(name === undefined ? [] : [isolated(name)])].join(' · '),
  );
}

export function connectorRequesterText(
  origin: ConnectorRequestOrigin,
  locale: 'en' | 'zh',
): string | undefined {
  if (!('requester' in origin)) return undefined;
  const { requester } = origin;
  const labels = copy[locale];
  const label = labels.requester[requester.kind];
  if (requester.kind !== 'member') return labels.by(label);
  return labels.by(
    [
      requester.username === undefined ? label : `${label} @${requester.username}`,
      ...(requester.name === undefined ? [] : [isolated(requester.name)]),
    ].join(' · '),
  );
}

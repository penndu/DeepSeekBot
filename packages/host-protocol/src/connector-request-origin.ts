import { INVISIBLE_CHARACTER } from './connector-action.js';
import type { ConnectorRequestOrigin, ConnectorSender } from './wire.js';

const BREAK = /[\p{Cc}\p{Zl}\p{Zp}]/gu;
const INVISIBLE = new RegExp(INVISIBLE_CHARACTER, 'gu');
const SEPARATOR =
  /[|\u00a6\u00b7\u01c0\u01c1\u0387\u1427\u16eb\u2016\u2022-\u2024\u2027\u2043\u204c\u204d\u2219\u2223\u2225\u22c5\u23d0\u2500-\u2503\u25aa\u25ab\u25cb\u25cf\u25e6\u2758-\u275a\u2981\u2e31\u2e33\u30fb\ua78f\uff5c\uff65\uffe8\u{10101}]/gu;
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

export function connectorMember(name: unknown, username: unknown): ConnectorSender {
  const label = connectorOriginLabel(name);
  return {
    kind: 'member',
    ...(label === undefined ? {} : { name: label }),
    ...(typeof username === 'string' && USERNAME.test(username) ? { username } : {}),
  };
}

export function connectorOriginShared(origin: ConnectorRequestOrigin): boolean {
  return origin.kind === 'group' || (origin.kind === 'external' && origin.shared === true);
}

export function connectorSenderMixed(sender: ConnectorSender): boolean {
  return sender.kind === 'several' || sender.kind === 'mixed';
}

function parseSender(value: unknown, place: ConnectorRequestOrigin['kind']): ConnectorSender {
  if (value === null || typeof value !== 'object' || !('kind' in value)) return { kind: 'unknown' };
  const { kind } = value;
  if (kind === 'several' || kind === 'mixed' || kind === 'bot') return { kind };
  if (place === 'external') return { kind: kind === 'outside' ? kind : 'unknown' };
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
  const known = kind === 'group' || kind === 'dm' || kind === 'external';
  if (!known && kind !== 'ambiguous' && kind !== 'unknown') return undefined;
  const parsed = 'sender' in value ? parseSender(value.sender, kind) : undefined;
  if (!known)
    return { kind, ...(parsed && connectorSenderMixed(parsed) ? { sender: parsed } : {}) };
  const name = connectorOriginLabel('name' in value ? value.name : undefined);
  return {
    kind,
    ...(name === undefined ? {} : { name }),
    ...(kind === 'external' && 'shared' in value && value.shared === true ? { shared: true } : {}),
    ...(parsed === undefined ? {} : { sender: parsed }),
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
    sender: {
      owner: 'You (Owner)',
      member: 'Member',
      outside: 'Outside sender',
      bot: 'Bot',
      several: 'Several people',
      mixed: 'One person and a Bot',
      unknown: 'Unknown sender',
    },
    from: (detail: string) => `From ${detail}`,
    latest: (detail: string) => `Latest message from: ${detail}`,
    messages: (detail: string) => `Messages from: ${detail}`,
    others: 'Others in this conversation may have asked.',
  },
  zh: {
    conversation: {
      group: '群聊',
      dm: '私聊',
      external: '外部会话',
      ambiguous: '多个会话',
      unknown: '来源会话未知',
    },
    sender: {
      owner: '你（Owner）',
      member: '成员',
      outside: '外部发件人',
      bot: 'Bot',
      several: '多人',
      mixed: '一人和 Bot',
      unknown: '发件人未知',
    },
    from: (detail: string) => `来自${detail}`,
    latest: (detail: string) => `最新消息来自：${detail}`,
    messages: (detail: string) => `消息来自：${detail}`,
    others: '这个会话中的其他人也可能提出了请求。',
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

export function connectorSenderText(
  origin: ConnectorRequestOrigin,
  locale: 'en' | 'zh',
): string | undefined {
  const { sender } = origin;
  if (sender === undefined) return undefined;
  const labels = copy[locale];
  const label = labels.sender[sender.kind];
  if (connectorSenderMixed(sender)) return labels.messages(label);
  if (sender.kind !== 'member') return labels.latest(label);
  return labels.latest(
    [
      sender.username === undefined ? label : `${label} @${sender.username}`,
      ...(sender.name === undefined ? [] : [isolated(sender.name)]),
    ].join(' · '),
  );
}

export function connectorOthersText(
  origin: ConnectorRequestOrigin,
  locale: 'en' | 'zh',
): string | undefined {
  return connectorOriginShared(origin) ? copy[locale].others : undefined;
}

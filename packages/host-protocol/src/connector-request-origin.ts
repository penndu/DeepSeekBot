import type { ConnectorRequestOrigin } from './wire.js';

export function connectorOriginLabel(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const label = value
    .slice(0, 256)
    .replace(/[\p{Cc}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  return [...label].slice(0, 128).join('') || undefined;
}

export function parseConnectorRequestOrigin(value: unknown): ConnectorRequestOrigin | undefined {
  if (value === null || typeof value !== 'object' || !('kind' in value)) return undefined;
  const { kind } = value;
  if (kind === 'ambiguous' || kind === 'unknown') return { kind };
  const name = connectorOriginLabel('name' in value ? value.name : undefined);
  if (kind === 'external') return { kind, ...(name === undefined ? {} : { name }) };
  if ((kind !== 'group' && kind !== 'dm') || name === undefined) return undefined;
  const human = connectorOriginLabel('human' in value ? value.human : undefined);
  return { kind, name, ...(human === undefined ? {} : { human }) };
}

const copy = {
  en: {
    group: 'Group',
    dm: 'Direct chat',
    external: 'External conversation',
    ambiguous: 'Several conversations',
    unknown: 'Unknown conversation',
    outside: 'Outside sender',
    unknownHuman: 'Unknown sender',
    from: (detail: string) => `From ${detail}`,
  },
  zh: {
    group: '群聊',
    dm: '私聊',
    external: '外部会话',
    ambiguous: '多个会话',
    unknown: '来源会话未知',
    outside: '外部发件人',
    unknownHuman: '发件人未知',
    from: (detail: string) => `来自${detail}`,
  },
};

export function connectorRequestOriginText(origin: ConnectorRequestOrigin, locale: 'en' | 'zh') {
  const labels = copy[locale];
  return formatConnectorRequestOrigin(origin, (key) => labels[key], labels.from);
}

export function formatConnectorRequestOrigin(
  origin: ConnectorRequestOrigin,
  label: (key: Exclude<keyof typeof copy.en, 'from'>) => string,
  from: (detail: string) => string,
) {
  const conversation = label(origin.kind);
  if (!('name' in origin) && origin.kind !== 'external') return from(conversation);
  const name = 'name' in origin ? origin.name : undefined;
  const sender =
    origin.kind === 'external'
      ? label('outside')
      : (('human' in origin ? origin.human : undefined) ?? label('unknownHuman'));
  return from([conversation, name, sender].filter(Boolean).join(' · '));
}

import type { ConnectorMailBody, ConnectorMailList, ConnectorOthers } from './connector-action';

export const CONNECTOR_SCENE_FACTS = [
  'event',
  'calendar',
  'startDate',
  'endDate',
  'location',
  'recurrence',
  'to',
] as const;
export type ConnectorSceneFactKey = (typeof CONNECTOR_SCENE_FACTS)[number];

export interface ConnectorSceneFact extends ConnectorMailList {
  key: ConnectorSceneFactKey;
}

export interface ConnectorScene extends ConnectorOthers {
  kind: 'event' | 'chat';
  other: number;
  identity?: string;
  reply?: true;
  destination?: 'id' | 'name';
  facts: ConnectorSceneFact[];
  bodies: ConnectorMailBody[];
}

const SCENE_KEYS: ReadonlySet<string> = new Set([
  'kind',
  'other',
  'otherKeys',
  'otherMore',
  'identity',
  'reply',
  'destination',
  'facts',
  'bodies',
]);

const natural = (value: unknown): boolean =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

export interface ConnectorSceneParts {
  isList(value: unknown): value is ConnectorMailList;
  isBody(value: unknown): value is ConnectorMailBody;
}

function isFact(value: unknown, parts: ConnectorSceneParts): value is ConnectorSceneFact {
  if (typeof value !== 'object' || value === null) return false;
  const { key, ...list } = value as Record<string, unknown>;
  return CONNECTOR_SCENE_FACTS.some((name) => name === key) && parts.isList(list);
}

export function isConnectorScene(
  value: unknown,
  parts: ConnectorSceneParts,
): value is ConnectorScene {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  const { kind, destination, facts, bodies, otherKeys } = row;
  const known = Array.isArray(facts) ? facts : [];
  return (
    Object.keys(row).every((key) => SCENE_KEYS.has(key)) &&
    natural(row['other']) &&
    (row['otherMore'] === undefined || natural(row['otherMore'])) &&
    (otherKeys === undefined ||
      (Array.isArray(otherKeys) && otherKeys.every((name) => typeof name === 'string'))) &&
    (row['identity'] === undefined || typeof row['identity'] === 'string') &&
    (row['reply'] === undefined || row['reply'] === true) &&
    Array.isArray(facts) &&
    facts.every((fact) => isFact(fact, parts)) &&
    new Set(known.map((fact: { key?: unknown }) => fact.key)).size === known.length &&
    Array.isArray(bodies) &&
    bodies.every((body) => parts.isBody(body)) &&
    (kind === 'event'
      ? destination === undefined && bodies.length <= 1
      : kind === 'chat' &&
        (destination === 'id' || destination === 'name') &&
        bodies.length === 1 &&
        known.length === 1 &&
        (known[0] as ConnectorSceneFact).key === 'to' &&
        (known[0] as ConnectorSceneFact).values.length === 1)
  );
}

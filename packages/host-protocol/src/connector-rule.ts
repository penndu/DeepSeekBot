import { CONNECTOR_ACTION_VERBS, type ConnectorActionVerb } from './connector-action.js';

export interface ConnectorRuleName {
  app: string;
  action: string;
  verb?: ConnectorActionVerb;
  account: string;
}

export interface ConnectorRuleOffer {
  actions: ConnectorRuleName[];
}

export const CONNECTOR_RULE_LIMIT = 20;

export function parseConnectorRuleName(value: unknown): ConnectorRuleName | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { app, action, account, verb } = value as Record<string, unknown>;
  if (![app, action, account].every((part) => typeof part === 'string' && part.trim() !== ''))
    return undefined;
  const known = CONNECTOR_ACTION_VERBS.find((name) => name === verb);
  return {
    app: String(app),
    action: String(action),
    ...(known === undefined ? {} : { verb: known }),
    account: String(account),
  };
}

export function parseConnectorRuleNames(
  value: unknown,
  limit = Number.POSITIVE_INFINITY,
): ConnectorRuleName[] | undefined {
  if (!Array.isArray(value) || value.length === 0 || value.length > limit) return undefined;
  const names = value.flatMap((entry) => parseConnectorRuleName(entry) ?? []);
  return names.length === value.length ? names : undefined;
}

export function parseConnectorRuleOffer(value: unknown): ConnectorRuleOffer | undefined {
  if (typeof value !== 'object' || value === null || !('actions' in value)) return undefined;
  const actions = parseConnectorRuleNames(value.actions, CONNECTOR_RULE_LIMIT);
  return actions === undefined ? undefined : { actions };
}

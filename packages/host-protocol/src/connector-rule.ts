import { CONNECTOR_ACTION_VERBS, type ConnectorActionVerb } from './connector-action.js';

export const CONNECTOR_RULE_PROVIDERS = { google: 'Google', composio: 'Composio' } as const;
export type ConnectorRuleProvider = keyof typeof CONNECTOR_RULE_PROVIDERS;

export const CONNECTOR_RULE_OFF = [
  'authority',
  'once',
  'too-long',
  'unclear',
  'policy',
  'delegated',
] as const;
export type ConnectorRuleOff = (typeof CONNECTOR_RULE_OFF)[number];

export interface ConnectorRuleName {
  app: string;
  action: string;
  verb?: ConnectorActionVerb;
  account: string;
  provider?: ConnectorRuleProvider;
  identity?: string;
}

export interface ConnectorRuleOffer {
  actions: ConnectorRuleName[];
}

export const CONNECTOR_RULE_LIMIT = 20;

export function parseConnectorRuleName(value: unknown): ConnectorRuleName | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { app, action, account, verb, provider, identity } = value as Record<string, unknown>;
  if (![app, action, account].every((part) => typeof part === 'string' && part.trim() !== ''))
    return undefined;
  const known = CONNECTOR_ACTION_VERBS.find((name) => name === verb);
  return {
    app: String(app),
    action: String(action),
    ...(known === undefined ? {} : { verb: known }),
    account: String(account),
    ...(provider === 'google' || provider === 'composio' ? { provider } : {}),
    ...(typeof identity === 'string' && identity.trim() !== '' ? { identity } : {}),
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

export function parseConnectorRuleOff(value: unknown): ConnectorRuleOff | undefined {
  return CONNECTOR_RULE_OFF.find((reason) => reason === value);
}

export function connectorRuleAccount(rule: ConnectorRuleName): string {
  return [
    rule.identity === undefined || rule.identity === rule.account
      ? rule.account
      : `${rule.account} (${rule.identity})`,
    ...(rule.provider === undefined ? [] : [CONNECTOR_RULE_PROVIDERS[rule.provider]]),
  ].join(' · ');
}

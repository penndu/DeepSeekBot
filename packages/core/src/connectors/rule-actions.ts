import { CONNECTOR_RULE_LIMIT } from '@botharness/host-protocol/connector-rule';

import type { ConnectorCallAction } from '../kernel/connector-call-action.js';
import { composioActionLabel, connectorAppLabel, googleActionLabel } from './action-summary.js';
import { composioRead } from './composio-reads.js';
import {
  composioBatchCalls,
  composioEntryAccount,
  serviceFor,
  type ComposioAccount,
} from './policy.js';

const SLUG = /^[A-Z0-9]+(?:_[A-Z0-9]+)+$/u;
const SLUG_LENGTH = 80;

export type ConnectorRuleAuthority = (accountId: string) => string | undefined;

export function composioRuleActions(
  args: unknown,
  context: {
    services: readonly string[];
    accounts: readonly ComposioAccount[];
    appName(service: string): string;
    authority: ConnectorRuleAuthority;
  },
): ConnectorCallAction[] | undefined {
  const calls = composioBatchCalls(args);
  if (calls === undefined) return undefined;
  const actions = new Map<string, ConnectorCallAction>();
  for (const { slug, entry, input } of calls) {
    const service = serviceFor(slug, context.services);
    const account = composioEntryAccount({ batch: args, entry, input }, service, context.accounts);
    if (service === undefined || account === undefined) return undefined;
    if (composioRead(slug, input)) continue;
    const whole =
      input === undefined || (typeof input === 'object' && input !== null && !Array.isArray(input));
    const authority = context.authority(account.accountId);
    if (
      !whole ||
      authority === undefined ||
      account.access !== 'write' ||
      !SLUG.test(slug) ||
      slug.length > SLUG_LENGTH
    )
      return undefined;
    actions.set(JSON.stringify([slug, account.accountId]), {
      provider: 'composio',
      slug,
      accountId: account.accountId,
      authority,
      app: connectorAppLabel(context.appName(service)),
      ...composioActionLabel(slug, service),
      account: account.label,
    });
    if (actions.size > CONNECTOR_RULE_LIMIT) return undefined;
  }
  return actions.size === 0 ? undefined : [...actions.values()];
}

export function googleRuleActions(
  toolName: string,
  account: { accountId: string; label: string },
  authority: ConnectorRuleAuthority,
): ConnectorCallAction[] | undefined {
  const label = googleActionLabel(toolName);
  const current = authority(account.accountId);
  return label === undefined || current === undefined
    ? undefined
    : [
        {
          provider: 'google',
          slug: toolName,
          accountId: account.accountId,
          authority: current,
          ...label,
          account: account.label,
        },
      ];
}

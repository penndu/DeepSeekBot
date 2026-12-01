import {
  connectorRuleAccount,
  type ConnectorRuleName,
  type ConnectorRuleOffer,
} from '@botharness/host-protocol/connector-rule';

import type { BotHarnessTranslate } from './locale.js';

export function connectorRuleText(rule: ConnectorRuleName, t: BotHarnessTranslate): string {
  return [
    rule.app,
    rule.verb === undefined ? rule.action : t(`approval.action.verb.${rule.verb}`),
    connectorRuleAccount(rule),
  ].join(' · ');
}

export function connectorRuleScope(
  offer: ConnectorRuleOffer,
  t: BotHarnessTranslate,
  limit = offer.actions.length,
): string {
  const more = offer.actions.length - limit;
  return [
    t('approval.alwaysConnectorScope'),
    ...offer.actions.slice(0, limit).map((rule) => connectorRuleText(rule, t)),
    ...(more > 0 ? [t('approval.action.more', { count: String(more) })] : []),
  ].join('\n');
}

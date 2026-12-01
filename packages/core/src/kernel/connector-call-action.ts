import type {
  ConnectorRuleName,
  ConnectorRuleOff,
  ConnectorRuleProvider,
} from '@botharness/host-protocol/connector-rule';

export interface ConnectorCallAction extends ConnectorRuleName {
  provider: ConnectorRuleProvider;
  slug: string;
  accountId: string;
  authority: string;
}

export type ConnectorCallActions = (
  approved: unknown,
) => readonly ConnectorCallAction[] | ConnectorRuleOff;

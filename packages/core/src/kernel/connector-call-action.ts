import type { ConnectorRuleName } from '@botharness/host-protocol/connector-rule';

export interface ConnectorCallAction extends ConnectorRuleName {
  provider: 'composio' | 'google';
  slug: string;
  accountId: string;
  authority: string;
}

export type ConnectorCallActions = (
  approved: unknown,
) => readonly ConnectorCallAction[] | undefined;

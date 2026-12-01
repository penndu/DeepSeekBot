import { humanContext } from '../../humans/context.js';
import type { ConnectorService } from '../../connectors/service.js';
import type { BotHarnessCore } from '../../plugin-types.js';
import {
  connectorRuleFacts,
  connectorRuleLive,
} from '../../workspaces/connector-approval-rules.js';

const TOPICS: ReadonlySet<string> = new Set(['connectors', 'team', 'bot-ownership']);

export function installConnectorRules(
  core: Pick<BotHarnessCore, 'operationalDatabase' | 'team' | 'toolRules'>,
  connectors: Pick<ConnectorService, 'keyRevision' | 'onChange' | 'ruleAuthority'>,
): () => void {
  const { operationalDatabase, team, toolRules } = core;
  toolRules.bindConnectorAuthority((rule) =>
    connectorRuleLive(rule, {
      connector: (botSlug, accountId) => connectors.ruleAuthority(botSlug, accountId),
      team: (botSlug) => team.approvals.connectorRuleScope(botSlug),
      maySave: (humanId, botSlug, toolName) =>
        team.approvals.maySaveConnectorRule(humanContext(humanId), botSlug, toolName),
    }),
  );
  toolRules.reconcileConnectors();
  const offDatabase = operationalDatabase.subscribe(({ topics }) => {
    if (topics.some((topic) => TOPICS.has(topic))) toolRules.reconcileConnectors();
  });
  let key = connectors.keyRevision();
  const offKey = connectors.onChange(() => {
    const current = connectors.keyRevision();
    if (current === key) return;
    key = current;
    toolRules.revokeConnectors((rule) => connectorRuleFacts(rule)?.provider === 'composio');
  });
  return () => {
    offDatabase();
    offKey();
  };
}

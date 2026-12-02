import { randomUUID } from 'node:crypto';

import {
  parseConnectorRuleName,
  type ConnectorRuleName,
  type ConnectorRuleOff,
  type ConnectorRuleOffer,
} from '@botharness/host-protocol/connector-rule';

import type { ConnectorActionSummary } from '@botharness/host-protocol/connector-action';
import type { HumanContext } from '../humans/context.js';
import type { ConnectorCallAction } from '../kernel/connector-call-action.js';
import type { ApprovalAuthority } from '../team/approval-contract.js';
import { reviewerSeesWhole } from './approval-reviewer.js';
import type { ToolApprovalRule, ToolApprovalRuleStore } from './tool-approval-rules.js';
import type { ApprovalChannels, Pending, TrackedCall } from './tool-approval-types.js';

export const CONNECTOR_RULE_TOOL = 'connector:';
const CONNECTOR_RULE_SCOPE = 'connector-action';

export interface ConnectorRuleFacts {
  provider: ConnectorCallAction['provider'];
  slug: string;
  accountId: string;
  authority: string;
  team: string;
  toolName: string;
  savedBy: string;
}

function names(action: ConnectorRuleName): ConnectorRuleName {
  return {
    app: action.app,
    action: action.action,
    ...(action.verb === undefined ? {} : { verb: action.verb }),
    account: action.account,
    ...(action.provider === undefined ? {} : { provider: action.provider }),
    ...(action.identity === undefined ? {} : { identity: action.identity }),
  };
}

function parsed(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return undefined;
  }
}

export function isConnectorRule(rule: Pick<ToolApprovalRule, 'toolName'>): boolean {
  return rule.toolName.startsWith(CONNECTOR_RULE_TOOL);
}

export function connectorRuleName(
  rule: Pick<ToolApprovalRule, 'toolName' | 'input'>,
): ConnectorRuleName | undefined {
  return isConnectorRule(rule) ? parseConnectorRuleName(parsed(rule.input)) : undefined;
}

export function connectorRuleFacts(
  rule: Pick<ToolApprovalRule, 'toolName' | 'scopeKey' | 'input'>,
): ConnectorRuleFacts | undefined {
  const scope = parsed(rule.scopeKey);
  const input = parsed(rule.input);
  if (!Array.isArray(scope) || scope.length !== 7 || scope[1] !== CONNECTOR_RULE_SCOPE)
    return undefined;
  const [, , provider, slug, accountId, authority, team] = scope as unknown[];
  const { savedBy, tool } = (input ?? {}) as { savedBy?: unknown; tool?: unknown };
  if (
    (provider !== 'composio' && provider !== 'google') ||
    ![slug, accountId, authority, team, savedBy, tool].every(
      (part) => typeof part === 'string' && part !== '',
    ) ||
    rule.toolName !== CONNECTOR_RULE_TOOL + String(slug)
  )
    return undefined;
  return {
    provider,
    slug: String(slug),
    accountId: String(accountId),
    authority: String(authority),
    team: String(team),
    toolName: String(tool),
    savedBy: String(savedBy),
  };
}

export function wholeSummary(
  tracked: Pick<TrackedCall, 'connectorAction'>,
): tracked is typeof tracked & { connectorAction: ConnectorActionSummary } {
  const summary = tracked.connectorAction;
  return (
    summary !== undefined &&
    summary.unavailable !== true &&
    summary.omitted === 0 &&
    !summary.actions.some(
      ({ incomplete, accountUnclear }) => incomplete === true || accountUnclear === true,
    )
  );
}

export function reviewsConnectorCall(
  tracked: Pick<TrackedCall, 'connectorAction' | 'connectorActions' | 'input' | 'toolName'>,
): boolean {
  return (
    tracked.connectorActions === undefined ||
    (wholeSummary(tracked) &&
      reviewerSeesWhole(tracked.toolName, tracked.input, tracked.connectorAction))
  );
}

export class ConnectorCallRules {
  constructor(
    private readonly rules: ToolApprovalRuleStore | undefined,
    private readonly approvals: ApprovalAuthority | undefined,
    private readonly baseScope: (tracked: TrackedCall) => string | undefined,
  ) {}

  #team(botSlug: string): string | undefined {
    return this.approvals === undefined ? 'local' : this.approvals.connectorRuleScope?.(botSlug);
  }

  #targets(
    tracked: TrackedCall,
  ): { scopeKey: string; action: ConnectorCallAction }[] | ConnectorRuleOff {
    if (tracked.delegated === true) return 'delegated';
    if (tracked.connectorActions === undefined || !wholeSummary(tracked)) return 'unclear';
    const base = this.baseScope(tracked);
    const team = this.#team(tracked.botSlug);
    if (base === undefined || team === undefined) return 'unclear';
    let actions: ReturnType<NonNullable<TrackedCall['connectorActions']>>;
    try {
      actions = tracked.connectorActions(JSON.parse(tracked.input));
    } catch {
      return 'unclear';
    }
    if (typeof actions === 'string') return actions;
    if (actions.length === 0) return 'unclear';
    return actions.map((action) => ({
      action,
      scopeKey: JSON.stringify([
        base,
        CONNECTOR_RULE_SCOPE,
        action.provider,
        action.slug,
        action.accountId,
        action.authority,
        team,
      ]),
    }));
  }

  card(
    tracked: TrackedCall,
    rememberable: (offered: boolean) => boolean,
  ): { connectorRule?: ConnectorRuleOffer; connectorRuleOff?: ConnectorRuleOff } {
    if (tracked.connectorActions === undefined) return {};
    const targets = this.rules === undefined ? 'unclear' : this.#targets(tracked);
    if (typeof targets === 'string') return { connectorRuleOff: targets };
    return rememberable(true)
      ? { connectorRule: { actions: targets.map(({ action }) => names(action)) } }
      : { connectorRuleOff: 'policy' };
  }

  match(tracked: TrackedCall): ToolApprovalRule[] | undefined {
    const targets = this.#targets(tracked);
    if (typeof targets === 'string') return undefined;
    const matched: ToolApprovalRule[] = [];
    for (const { action, scopeKey } of targets) {
      const rule = this.rules?.matchConnector({
        botSlug: tracked.botSlug,
        role: tracked.role,
        scopeKey,
        toolName: CONNECTOR_RULE_TOOL + action.slug,
      });
      if (rule === undefined) return undefined;
      matched.push(rule);
    }
    return matched;
  }

  async save(options: {
    human: HumanContext;
    pending: Pending;
    tracked: TrackedCall;
    channels: Pick<ApprovalChannels, 'appendMessageOnce'>;
    stillPending(): boolean;
  }): Promise<boolean> {
    const { human, pending, tracked, channels, stillPending } = options;
    const { channelId } = pending;
    const { messageId, connectorRule } = pending.notice;
    const rules = this.rules;
    const authorized = () => {
      try {
        this.approvals?.requireRequest(human, channelId, messageId);
        return this.maySave(human, tracked.botSlug, tracked.toolName);
      } catch {
        return false;
      }
    };
    if (rules === undefined || connectorRule === undefined || !authorized()) return false;
    pending.deciding = true;
    const result = await channels
      .appendMessageOnce(
        human,
        channelId,
        {
          id: randomUUID(),
          at: new Date().toISOString(),
          author: { kind: 'human' },
          body: '已始终允许列出的应用操作并批准这一次调用',
          replyTo: messageId,
          toolApprovalDecision: {
            requestMessageId: messageId,
            decidedBy: this.approvals?.decider(human) ?? { humanId: human.humanId },
            outcome: 'allowed-always-tool',
          },
        },
        undefined,
        undefined,
        (connection) => {
          if (
            !connection ||
            pending.signal?.aborted ||
            Date.parse(pending.notice.expiresAt) <= Date.now() ||
            !authorized() ||
            !stillPending()
          )
            return false;
          const targets = this.#targets(tracked);
          if (
            typeof targets === 'string' ||
            JSON.stringify(targets.map(({ action }) => names(action))) !==
              JSON.stringify(connectorRule.actions)
          )
            return false;
          rules.insertConnectors(
            connection,
            targets.map(({ action, scopeKey }) => ({
              botSlug: tracked.botSlug,
              role: tracked.role,
              scopeKey,
              toolName: CONNECTOR_RULE_TOOL + action.slug,
              input: JSON.stringify({
                ...names(action),
                tool: tracked.toolName,
                savedBy: human.humanId,
              }),
            })),
          );
          return true;
        },
      )
      .finally(() => {
        pending.deciding = false;
      });
    if (result.status !== 'appended') return false;
    tracked.automatic = true;
    tracked.humanReviewed = true;
    tracked.authorized = authorized;
    return true;
  }

  maySave(human: HumanContext, botSlug: string, toolName: string): boolean {
    if (human.caller === 'bot') return false;
    return this.approvals === undefined
      ? true
      : this.approvals.maySaveConnectorRule?.(human, botSlug, toolName) === true;
  }
}

export interface ConnectorRuleAuthority {
  connector(botSlug: string, accountId: string): string | undefined;
  team(botSlug: string): string | undefined;
  maySave(humanId: string, botSlug: string, toolName: string): boolean;
}

export function connectorRuleLive(
  rule: Pick<ToolApprovalRule, 'botSlug' | 'toolName' | 'scopeKey' | 'input'>,
  authority: ConnectorRuleAuthority,
): boolean {
  const facts = connectorRuleFacts(rule);
  return (
    facts !== undefined &&
    authority.connector(rule.botSlug, facts.accountId) === facts.authority &&
    authority.team(rule.botSlug) === facts.team &&
    authority.maySave(facts.savedBy, rule.botSlug, facts.toolName)
  );
}

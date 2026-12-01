import type { ApprovalAuthority } from '../team/approval-contract.js';
import { OWNER_HUMAN_CONTEXT, type HumanContext } from '../humans/context.js';
import type { ToolApprovalActor } from './tool-approval-actor.js';
export type { ToolApprovalActor } from './tool-approval-actor.js';
import { randomUUID } from 'node:crypto';
import type { ShellPrefixApproval } from '@botharness/host-protocol/wire';
import { shellApprovalInput, shellApprovalSuggestions } from './shell-approval-prefix.js';
import {
  commitShellPrefixDecision,
  toolApprovalPolicy,
  type ToolApprovalPolicyOptions,
} from './tool-approval-policy.js';

import type { Agent } from '@deepseek-ai/dsh-agent';
import { engineToolExecution } from './engine-tool-execution.js';
import type { ToolExecution } from '@deepseek-ai/dsh-tools';
import type { ApprovalOutcome } from '@deepseek-ai/dsh-user-approval';

import { connectorActionOf, inputOf } from './tool-approval-input.js';
import type { ChannelMessage } from '../channels/channel.js';
import { dmChannelId } from '../kernel/channel-ids.js';
import type { SessionOwnership, SessionOwnershipRecord } from '../sessions/ownership.js';
import {
  secretCliKind,
  type ToolApprovalRuleStore,
  type ToolApprovalRule,
} from './tool-approval-rules.js';
import type { AssignmentApprovalWaitLease } from '../runtime/assignment-approval-capacity.js';
import { approvalOverrideKey, reviewToolApproval } from './tool-approval-review.js';
import type {
  ApprovalChannels,
  AutoRejectionOverrideResult,
  BotCreatePreview,
  Pending,
  ToolApprovalDecision,
  ToolApprovalNotice,
  ToolApprovalOrigin,
  ToolApprovalOriginQuery,
  ToolAutoApproval,
  TrackedCall,
} from './tool-approval-types.js';
import { toolEffects } from './tool-effects.js';
import { connectorCardFields, connectorOriginStatus } from './connector-request-status.js';

export type {
  AutoRejectionOverrideResult,
  BotCreatePreview,
  ToolApprovalDecision,
  ToolApprovalNotice,
  ToolApprovalOrigin,
  ToolApprovalOriginQuery,
  ToolApprovalRequestCard,
  ToolApprovalReview,
  ToolAutoApproval,
} from './tool-approval-types.js';

const STOPPED_REQUEST_MEMORY = 500;
function callKey(sessionId: string, callId: string): string {
  return sessionId + ':' + callId;
}

function bounded(set: Set<string>, limit: number): void {
  while (set.size > limit) set.delete(set.values().next().value!);
}

export class ChannelToolApproval {
  readonly #channels: ApprovalChannels;
  readonly #ownership: SessionOwnership;
  readonly #rules: ToolApprovalRuleStore | undefined;
  readonly #beginWait:
    | ((
        sessionId: string,
        callId: string,
        signal: AbortSignal,
      ) => AssignmentApprovalWaitLease | undefined)
    | undefined;
  readonly #scope: (agent: Agent, owner: SessionOwnershipRecord) => string | undefined;
  readonly #origin:
    | ((query: ToolApprovalOriginQuery) => ToolApprovalOrigin | undefined)
    | undefined;
  readonly #tracked = new Map<string, TrackedCall>();
  readonly #pending = new Map<string, Pending>();
  readonly #stopped = new Set<string>();
  readonly #listeners = new Set<
    (notice: ToolApprovalNotice, status: 'pending' | ApprovalOutcome) => void
  >();
  readonly #attention:
    | { changed(slug: string, count: number): void; warn(message: string): void }
    | undefined;
  readonly #autoApproval: ToolAutoApproval | undefined;
  readonly #fullAccess: ((sessionId: string) => boolean) | undefined;
  readonly #overrides = new Set<string>();
  readonly #overridden = new Set<string>();

  constructor(
    channels: ApprovalChannels,
    ownership: SessionOwnership,
    rules?: ToolApprovalRuleStore,
    scope?: (agent: Agent, owner: SessionOwnershipRecord) => string | undefined,
    attention?: { changed(slug: string, count: number): void; warn(message: string): void },
    beginWait?: (
      sessionId: string,
      callId: string,
      signal: AbortSignal,
    ) => AssignmentApprovalWaitLease | undefined,
    origin?: (query: ToolApprovalOriginQuery) => ToolApprovalOrigin | undefined,
    autoApproval?: ToolAutoApproval,
    fullAccess?: (sessionId: string) => boolean,
    private readonly approvals?: ApprovalAuthority,
    private readonly directInvocation?: (query: ToolApprovalOriginQuery) => boolean,
    private readonly hostOwner = () => OWNER_HUMAN_CONTEXT,
  ) {
    this.#fullAccess = fullAccess;
    this.#autoApproval = autoApproval;
    this.#origin = origin;
    this.#channels = channels;
    this.#ownership = ownership;
    this.#rules = rules;
    this.#attention = attention;
    this.#beginWait = beginWait;
    this.#scope =
      scope ?? ((agent, owner) => JSON.stringify([owner.rootRole, agent.session.header.cwd]));
  }

  track(
    execution: ToolExecution,
    externalDecision: 'operation' | 'web-only' | 'each-use' = 'operation',
    rememberable = false,
    device?: 'computer' | 'browser',
    botCreatePreview?: BotCreatePreview,
    options?: {
      requireExplicitApproval?: boolean;
      authorizationScope?: () => string;
      origin?: ToolApprovalOrigin;
      connectorRequest?: TrackedCall['connectorRequest'];
      connectorAction?: (args: unknown) => TrackedCall['connectorAction'];
    },
  ): (() => void) | undefined {
    const agent = execution.agent;
    if (agent === undefined) return undefined;
    const owner = this.#ownership.resolve(agent.session.id);
    if (
      owner === undefined ||
      (owner.rootRole !== 'orchestrator' && owner.rootRole !== 'assignment')
    ) {
      return undefined;
    }
    const input = inputOf(execution);
    const cwd = agent.session.header.cwd;
    if (input === undefined || cwd === undefined) return undefined;
    const scopeKey = this.#scope(agent, owner);
    if (scopeKey === undefined) return undefined;
    const key = callKey(agent.session.id, execution.callId);
    const effects = toolEffects(execution.name, execution.arguments);
    const origin = options?.origin;
    const connectorAction = connectorActionOf(input, options?.connectorAction);
    const tracked: TrackedCall = {
      ...(origin === undefined ? {} : { origin }),
      agent,
      botSlug: owner.botSlug,
      sessionId: agent.session.id,
      callId: execution.callId,
      toolName: execution.name,
      role: owner.rootRole,
      cwd,
      input,
      scopeKey,
      ...(options?.authorizationScope ? { authorizationScope: options.authorizationScope } : {}),
      execution,
      ...(effects === undefined ? {} : { effects }),
      externalDecision,
      ...(options?.requireExplicitApproval ? { requireExplicitApproval: true } : {}),
      ...(rememberable && !options?.requireExplicitApproval ? { rememberable } : {}),
      ...(device === undefined ? {} : { device }),
      ...(botCreatePreview === undefined ? {} : { botCreatePreview }),
      ...(options?.connectorRequest && { connectorRequest: options.connectorRequest }),
      ...(connectorAction && { connectorAction }),
    };
    tracked.scopeKey = this.#currentScope(tracked, owner)!;
    this.#tracked.set(key, tracked);
    return () => {
      if (this.#tracked.get(key)?.agent === agent) {
        this.#tracked.delete(key);
        this.cancelInvalid();
      }
    };
  }

  async askEngine(request: {
    session: Pick<Agent['session'], 'id' | 'header' | 'snapshotEvents'>;
    callId: string;
    toolName: string;
    input: Record<string, unknown>;
    reason?: string | undefined;
    device?: { kind: 'computer' | 'browser'; authorizationScope?: () => string } | undefined;
    signal: AbortSignal;
  }): Promise<ApprovalOutcome> {
    const execution = engineToolExecution(request);
    const agent = execution.agent;
    if (agent === undefined) return 'unavailable';
    const untrack =
      request.device === undefined
        ? this.track(execution)
        : this.track(
            execution,
            'operation',
            false,
            request.device.kind,
            undefined,
            request.device.authorizationScope === undefined
              ? undefined
              : { authorizationScope: request.device.authorizationScope },
          );
    if (untrack === undefined) return 'unavailable';
    try {
      const outcome = await this.ask({
        agent,
        toolName: request.toolName,
        callId: request.callId,
        signal: request.signal,
      });
      const tracked = this.#tracked.get(callKey(agent.session.id, request.callId));
      if (tracked?.automaticPrefix && !this.validAfterDecision(agent, request.callId))
        return 'unavailable';
      return outcome ?? 'unavailable';
    } finally {
      untrack();
    }
  }

  async ask(request: {
    agent: Agent;
    toolName: string;
    callId?: string;
    signal?: AbortSignal;
  }): Promise<ApprovalOutcome | undefined> {
    if (request.callId === undefined) return undefined;
    const tracked = this.#tracked.get(callKey(request.agent.session.id, request.callId));
    if (
      tracked === undefined ||
      tracked.agent !== request.agent ||
      tracked.toolName !== request.toolName
    ) {
      return undefined;
    }
    if (request.signal?.aborted) return 'cancelled';
    const owner = this.#ownership.resolve(request.agent.session.id);
    if (
      owner === undefined ||
      owner.botSlug !== tracked.botSlug ||
      this.#currentScope(tracked, owner) !== tracked.scopeKey
    )
      return 'unavailable';
    const query = { sessionId: tracked.sessionId, callId: tracked.callId };
    const connectorOwner = tracked.toolName === 'connector_request' ? this.hostOwner() : undefined;
    const originQuery = connectorOwner === undefined ? query : { ...query, connectorOwner };
    const direct = this.directInvocation?.(query) === true;
    const directOrigin = direct ? this.#origin?.(originQuery) : undefined;
    if (direct && directOrigin === undefined) return 'unavailable';
    const policy = this.#decisionPolicy(tracked, {
      fullAccess: this.#fullAccess?.(tracked.sessionId) === true,
    });
    if (policy.path === 'full-access') {
      tracked.authorized = () => this.#fullAccess?.(tracked.sessionId) === true;
      return 'allowed-once';
    }
    const standing =
      tracked.externalDecision === 'each-use' ? undefined : this.#matchingRule(tracked);
    if (
      standing !== undefined &&
      this.#decisionPolicy(tracked, {
        standingRule: this.#explicitRuleRequired(tracked) ? 'explicit' : 'ordinary',
      }).path === 'standing-rule'
    ) {
      this.#allowByStandingRule(tracked, [standing]);
      return 'allowed-once';
    }
    const prefix = this.#matchingPrefix(tracked);
    const origin =
      directOrigin ??
      tracked.origin ??
      (tracked.role === 'orchestrator' ? this.#origin?.(originQuery) : undefined);
    if (tracked.role === 'orchestrator' && this.#origin !== undefined && origin === undefined)
      return 'unavailable';
    const sourceChannel =
      origin === undefined
        ? (this.#channels.get(dmChannelId(tracked.botSlug)) ??
          this.#channels.getOrCreateDm(OWNER_HUMAN_CONTEXT, tracked.botSlug))
        : this.#channels.get(origin.channelId);
    if (sourceChannel === undefined) return 'unavailable';
    if (
      sourceChannel.type === 'group'
        ? !sourceChannel.members.includes(tracked.botSlug)
        : sourceChannel.botSlug !== tracked.botSlug
    )
      return 'unavailable';
    const channel = connectorOwner
      ? this.#channels.getOrCreateDm(connectorOwner, tracked.botSlug)
      : sourceChannel;
    if (channel === undefined) return 'unavailable';
    const channelId = channel.id;
    if (
      this.#decisionPolicy(tracked, { reviewer: true }).path === 'reviewer' &&
      this.#overrides.delete(approvalOverrideKey(tracked))
    ) {
      tracked.humanReviewed = true;
      return 'allowed-once';
    }
    let template: { name: string; text: string } | undefined;
    try {
      template =
        this.#decisionPolicy(tracked, { reviewer: true }).path === 'reviewer'
          ? this.#autoApproval?.template(tracked.botSlug)
          : undefined;
    } catch {
      tracked.approvalReview = {
        kind: 'template-unavailable',
        reason: 'The selected approval template could not be read.',
      };
      try {
        this.#autoApproval?.log({
          botSlug: tracked.botSlug,
          template: '',
          toolName: tracked.toolName,
          outcome: 'ask-human',
          latencyMs: 0,
          fallback: 'selected-template-unavailable',
        });
      } catch {}
    }
    if (prefix && template === undefined && tracked.approvalReview === undefined) {
      this.#allowByStandingRule(tracked, prefix);
      return 'allowed-once';
    }
    if (template !== undefined) {
      const reviewed = await reviewToolApproval(
        tracked,
        template,
        channelId,
        {
          signal: request.signal,
          includeSessionHistory: origin?.kind !== 'direct',
          prefixRule: prefix !== undefined,
        },
        {
          autoApproval: this.#autoApproval,
          attention: this.#attention,
          channels: this.#channels,
          findTrackedCall: (sessionId, callId) => this.#tracked.get(callKey(sessionId, callId)),
        },
      );
      if (reviewed !== undefined) {
        if (!prefix) return reviewed;
        const current = this.#matchingPrefix(tracked);
        if (current) {
          this.#allowByStandingRule(tracked, current);
          return reviewed;
        }
      }
      if (request.signal?.aborted) return 'cancelled';
    }
    const message: ChannelMessage = {
      id: randomUUID(),
      at: new Date().toISOString(),
      author: { kind: 'bot', slug: tracked.botSlug },
      body: '请求批准执行 ' + tracked.toolName,
      toolApprovalRequest: {
        sessionId: tracked.sessionId,
        callId: tracked.callId,
        toolName: tracked.toolName,
        role: tracked.role,
        cwd: tracked.cwd,
        input: tracked.input,
        ...(tracked.effects === undefined ? {} : { effects: tracked.effects }),
        ...(tracked.approvalReview === undefined ? {} : { approvalReview: tracked.approvalReview }),
        externalDecision: tracked.externalDecision ?? 'operation',
        allowAlways: policy.rememberable,
        ...(tracked.botCreatePreview && { botCreatePreview: tracked.botCreatePreview }),
        ...connectorCardFields(tracked, origin),
        ...(tracked.connectorAction && { connectorAction: tracked.connectorAction }),
      },
    };
    let resolve!: (outcome: ApprovalOutcome) => void;
    const answer = new Promise<ApprovalOutcome>((done) => {
      resolve = done;
    });
    const pending: Pending = {
      botSlug: tracked.botSlug,
      channelId,
      sessionId: tracked.sessionId,
      callId: tracked.callId,
      resolve,
      ...(connectorOwner && { connectorOwnerId: connectorOwner.humanId }),
      ...(request.signal === undefined ? {} : { signal: request.signal }),
      abort: () => this.#settle(message.id, 'cancelled'),
      deciding: false,
      committed: false,
      notice: {
        ...message.toolApprovalRequest!,
        botSlug: tracked.botSlug,
        channelId,
        ...(channel.type === 'group' ? { groupName: channel.name } : {}),
        messageId: message.id,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      },
      timer: setTimeout(() => this.#settle(message.id, 'cancelled'), 24 * 60 * 60 * 1000),
    };
    pending.timer.unref();
    this.#pending.set(message.id, pending);
    request.signal?.addEventListener('abort', pending.abort, { once: true });
    const reply = connectorOriginStatus(tracked, origin, message.id, this.#attention?.warn);
    let wait: AssignmentApprovalWaitLease | undefined;
    try {
      if (tracked.role === 'assignment')
        wait = this.#beginWait?.(
          tracked.sessionId,
          tracked.callId,
          request.signal ?? new AbortController().signal,
        );
      const committed = await this.#channels.appendMessage(OWNER_HUMAN_CONTEXT, channelId, message);
      if (committed === undefined) return 'unavailable';
      if (this.#pending.get(message.id) === pending) {
        pending.committed = true;
        this.#publishAttention(pending.botSlug);
        this.#publishNotice(pending, 'pending');
        reply('sent');
      }
      const outcome = await answer;
      if (outcome === 'rejected') reply('denied');
      await wait?.resume();
      return outcome;
    } catch {
      return 'unavailable';
    } finally {
      this.#settle(message.id, 'unavailable');
      wait?.release();
    }
  }

  executionGuard(
    agent: Agent,
    callId: string,
  ): ((name: string, args: unknown) => boolean) | undefined {
    const tracked = this.#tracked.get(callKey(agent.session.id, callId));
    if (!tracked || tracked.agent !== agent) return undefined;
    return (name, args) => {
      const owner = this.#ownership.resolve(agent.session.id);
      return (
        owner !== undefined &&
        owner.botSlug === tracked.botSlug &&
        this.#currentScope(tracked, owner) === tracked.scopeKey &&
        tracked.execution.name === tracked.toolName &&
        tracked.execution.callId === tracked.callId &&
        name === tracked.toolName &&
        inputOf({ ...tracked.execution, arguments: args }) === tracked.input &&
        tracked.authorized?.() !== false &&
        (!tracked.automatic ||
          (tracked.automaticPrefix
            ? this.#matchingPrefix(tracked)
            : this.#matchingRule(tracked)) !== undefined)
      );
    };
  }

  validAfterDecision(agent: Agent, callId: string): boolean {
    const tracked = this.#tracked.get(callKey(agent.session.id, callId));
    return (
      tracked !== undefined &&
      this.executionGuard(agent, callId)?.(tracked.execution.name, tracked.execution.arguments) ===
        true
    );
  }

  approvedExecutionGuard(
    agent: Agent,
    callId: string,
  ): ((name: string, args: unknown) => boolean) | undefined {
    const tracked = this.#tracked.get(callKey(agent.session.id, callId));
    if (
      !tracked ||
      (!tracked.automatic &&
        !tracked.humanReviewed &&
        !(tracked.reviewerApproved && !this.#explicitRuleRequired(tracked)))
    )
      return;
    return this.executionGuard(agent, callId);
  }

  wasHumanReviewed(agent: Agent, callId: string): boolean {
    const tracked = this.#tracked.get(callKey(agent.session.id, callId));
    return tracked?.agent === agent && tracked.humanReviewed === true;
  }

  usesStandingRule(agent: Agent, callId: string): boolean {
    const tracked = this.#tracked.get(callKey(agent.session.id, callId));
    return tracked?.agent === agent && tracked.automatic === true;
  }

  cancelChannel(channelId: string): void {
    for (const [messageId, pending] of this.#pending)
      if (pending.channelId === channelId) this.#settle(messageId, 'cancelled');
  }
  cancelInvalid(): void {
    for (const [messageId, pending] of this.#pending) {
      const tracked = this.#tracked.get(callKey(pending.sessionId, pending.callId));
      const owner = tracked === undefined ? undefined : this.#ownership.resolve(tracked.sessionId);
      const ownerChanged =
        pending.connectorOwnerId !== undefined &&
        pending.connectorOwnerId !== this.hostOwner().humanId;
      if (
        ownerChanged ||
        tracked === undefined ||
        owner === undefined ||
        owner.botSlug !== tracked.botSlug ||
        this.#currentScope(tracked, owner) !== tracked.scopeKey
      )
        this.#settle(messageId, ownerChanged ? 'cancelled' : 'unavailable');
    }
  }
  subscribe(
    listener: (notice: ToolApprovalNotice, status: 'pending' | ApprovalOutcome) => void,
  ): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }
  remembered(agent: Agent, callId: string): boolean {
    const tracked = this.#tracked.get(callKey(agent.session.id, callId));
    return tracked?.agent === agent && tracked.remembered === true;
  }

  willPrompt(agent: Agent, callId: string): boolean {
    const tracked = this.#tracked.get(callKey(agent.session.id, callId));
    return (
      tracked !== undefined &&
      tracked.agent === agent &&
      (tracked.externalDecision === 'each-use' || this.#matchingRule(tracked) === undefined)
    );
  }

  pending(botSlug: string, messageId: string): ToolApprovalNotice | undefined {
    this.cancelInvalid();
    const pending = this.#pending.get(messageId);
    if (
      !pending ||
      !pending.committed ||
      pending.botSlug !== botSlug ||
      pending.deciding ||
      pending.signal?.aborted ||
      Date.parse(pending.notice.expiresAt) <= Date.now()
    )
      return undefined;
    return { ...pending.notice };
  }

  activeMessageIds(): string[] {
    this.cancelInvalid();
    return [...this.#pending.keys()];
  }

  requests(botSlug: string): ToolApprovalNotice[] {
    this.cancelInvalid();
    return [...this.#pending.values()]
      .filter(
        (pending) =>
          pending.botSlug === botSlug &&
          pending.committed &&
          !pending.signal?.aborted &&
          Date.parse(pending.notice.expiresAt) > Date.now(),
      )
      .map((pending) => ({ ...pending.notice }));
  }

  activeSessionIds(): string[] {
    this.cancelInvalid();
    return [...this.#pending.values()].map((pending) => pending.sessionId);
  }

  status(botSlug: string, messageId: string): 'pending' | 'expired' | 'stopped' {
    if (this.#pending.get(messageId)?.botSlug === botSlug) return 'pending';
    return this.#stopped.has(messageId) ? 'stopped' : 'expired';
  }

  closeSessions(sessionIds: readonly string[]): string[] {
    const ids = new Set(sessionIds);
    const closed: string[] = [];
    for (const [messageId, pending] of this.#pending) {
      if (!ids.has(pending.sessionId)) continue;
      this.#stopped.add(messageId);
      while (this.#stopped.size > STOPPED_REQUEST_MEMORY) {
        const oldest = this.#stopped.values().next().value;
        if (oldest === undefined) break;
        this.#stopped.delete(oldest);
      }
      closed.push(messageId);
      this.#settle(messageId, 'cancelled');
    }
    return closed;
  }

  expiresAt(botSlug: string, messageId: string): string | undefined {
    const pending = this.#pending.get(messageId);
    return pending?.botSlug === botSlug ? pending.notice.expiresAt : undefined;
  }

  async decide(
    human: HumanContext,
    botSlug: string,
    messageId: string,
    action: Exclude<ToolApprovalDecision['outcome'], 'allowed-always-prefix'> | ShellPrefixApproval,
    external?: {
      actor: ToolApprovalActor;
      authorized(): boolean;
      rule?: { kind: ToolApprovalRule['kind']; scopeKey: string; authorized(): boolean };
      onRuleSaved?(rule: ToolApprovalRule): void;
    },
  ): Promise<boolean> {
    const pending = this.#pending.get(messageId);
    if (
      pending === undefined ||
      pending.botSlug !== botSlug ||
      pending.deciding ||
      !pending.committed ||
      Date.parse(pending.notice.expiresAt) <= Date.now()
    )
      return false;
    this.approvals?.requireRequest(human, pending.channelId, messageId);
    if (typeof action !== 'string') {
      const tracked = this.#tracked.get(callKey(pending.sessionId, pending.callId));
      if (
        external ||
        !tracked ||
        !this.#rules ||
        pending.notice.allowAlways !== true ||
        this.#explicitRuleRequired(tracked)
      )
        return false;
      pending.deciding = true;
      try {
        const committed = await commitShellPrefixDecision({
          human,
          pending,
          tracked,
          action,
          rules: this.#rules,
          channels: this.#channels,
          approvals: this.approvals,
          stillPending: () =>
            this.#pending.get(messageId) === pending &&
            this.#tracked.get(callKey(tracked.sessionId, tracked.callId)) === tracked &&
            this.validAfterDecision(tracked.agent, tracked.callId),
        });
        if (committed) this.#settle(messageId, 'allowed-once');
        return committed;
      } finally {
        pending.deciding = false;
      }
    }
    const outcome = action;
    const eachUse = pending.notice.externalDecision === 'each-use';
    const remember =
      eachUse &&
      (outcome === 'allowed-always-exact' || outcome === 'allowed-always-tool') &&
      this.#tracked.get(callKey(pending.sessionId, pending.callId))?.rememberable === true;
    if (
      eachUse &&
      (external !== undefined || (!remember && !['allowed-once', 'rejected'].includes(outcome)))
    )
      return false;
    if (
      outcome === 'allowed-always-tool' &&
      (external !== undefined || pending.notice.allowAlways !== true)
    )
      return false;
    const secretCli = pending.notice.toolName === 'secret_cli';
    if (secretCli && outcome === 'allowed-always-all') return false;
    if (
      external &&
      (pending.notice.externalDecision === 'web-only' ||
        (!['allowed-once', 'rejected'].includes(outcome) &&
          !(
            ((outcome === 'allowed-always-exact' && external.rule?.kind === 'exact') ||
              (outcome === 'allowed-always-all' && external.rule?.kind === 'all-opaque')) &&
            external.rule &&
            external.rule.authorized()
          )) ||
        !external.authorized())
    )
      return false;
    if (pending.signal?.aborted) {
      this.#settle(messageId, 'cancelled');
      return false;
    }
    pending.deciding = true;
    try {
      const tracked = this.#tracked.get(callKey(pending.sessionId, pending.callId));
      if (
        tracked === undefined ||
        tracked.botSlug !== botSlug ||
        inputOf(tracked.execution) !== tracked.input ||
        tracked.execution.name !== tracked.toolName ||
        tracked.execution.callId !== tracked.callId
      )
        return false;
      const owner = this.#ownership.resolve(tracked.sessionId);
      if (
        owner === undefined ||
        owner.botSlug !== tracked.botSlug ||
        this.#currentScope(tracked, owner) !== tracked.scopeKey
      ) {
        this.#settle(messageId, 'unavailable');
        return false;
      }
      if (this.#explicitRuleRequired(tracked) && outcome === 'allowed-always-all') return false;
      const kind: ToolApprovalRule['kind'] | undefined = eachUse
        ? undefined
        : outcome === 'allowed-always-tool'
          ? secretCli
            ? 'secret-cli'
            : 'tool'
          : outcome === 'allowed-always-exact'
            ? secretCli
              ? 'secret-cli'
              : 'exact'
            : outcome === 'allowed-always-all'
              ? 'all-opaque'
              : undefined;
      const externalKind = kind === 'secret-cli' ? 'exact' : kind;
      const ruleInput =
        kind === 'secret-cli'
          ? secretCliKind(tracked.input)
          : kind === 'exact'
            ? tracked.input
            : '';
      if (ruleInput === undefined) return false;
      if (
        external &&
        kind &&
        (!external.rule ||
          external.rule.kind !== externalKind ||
          external.rule.scopeKey !== tracked.scopeKey ||
          !external.rule.authorized())
      )
        return false;
      const rule =
        kind === undefined
          ? undefined
          : this.#rules?.createPending({
              botSlug,
              role: tracked.role,
              scopeKey: tracked.scopeKey,
              kind,
              toolName: kind === 'all-opaque' ? '*' : tracked.toolName,
              input: ruleInput,
              ...(external ? { externalCreator: external.actor } : {}),
            });
      if (kind !== undefined && rule === undefined) return false;
      const decision: ChannelMessage = {
        id: randomUUID(),
        at: new Date().toISOString(),
        author: { kind: 'human' },
        body:
          outcome === 'rejected'
            ? '已拒绝这一次工具调用'
            : remember
              ? '已批准并记住这个服务'
              : kind === undefined
                ? '已批准这一次工具调用'
                : kind === 'tool'
                  ? '已始终允许此工具并批准这一次调用'
                  : kind === 'secret-cli'
                    ? '已总是允许此类命令并批准这一次调用'
                    : '已保存自动批准规则并批准这一次调用',
        replyTo: messageId,
        toolApprovalDecision: {
          requestMessageId: messageId,
          decidedBy: this.approvals?.decider(human) ?? { humanId: human.humanId },
          outcome,
          ...(external ? { actor: external.actor } : {}),
        },
      };
      if (
        (await this.#channels.appendMessage(human, pending.channelId, decision, undefined, () => {
          this.approvals?.requireRequest(human, pending.channelId, messageId);
          return true;
        })) === undefined
      ) {
        if (rule !== undefined) this.#rules?.revoke(botSlug, rule.id);
        return false;
      }
      const currentOwner = this.#ownership.resolve(tracked.sessionId);
      if (
        this.#pending.get(messageId) !== pending ||
        pending.signal?.aborted ||
        Date.parse(pending.notice.expiresAt) <= Date.now() ||
        this.#tracked.get(callKey(pending.sessionId, pending.callId)) !== tracked ||
        !currentOwner ||
        currentOwner.botSlug !== tracked.botSlug ||
        this.#currentScope(tracked, currentOwner) !== tracked.scopeKey ||
        inputOf(tracked.execution) !== tracked.input ||
        tracked.execution.name !== tracked.toolName ||
        tracked.execution.callId !== tracked.callId ||
        (external && (!external.authorized() || (kind && !external.rule?.authorized())))
      ) {
        if (rule) this.#rules?.revoke(botSlug, rule.id);
        this.#settle(messageId, 'unavailable');
        return false;
      }
      if (rule !== undefined) {
        this.#rules?.activate(botSlug, rule.id);
        tracked.automatic = true;
      }
      if (rule !== undefined) external?.onRuleSaved?.(rule);
      if (external && outcome !== 'rejected')
        tracked.authorized = () =>
          external.authorized() && (!kind || external.rule?.authorized() === true);
      if (!external && this.approvals && outcome !== 'rejected') {
        tracked.authorized = () => {
          try {
            this.approvals?.requireRequest(human, pending.channelId, messageId);
            return true;
          } catch {
            return false;
          }
        };
      }
      if (remember) tracked.remembered = true;
      if (outcome !== 'rejected') tracked.humanReviewed = true;
      this.#settle(messageId, outcome === 'rejected' ? 'rejected' : 'allowed-once');
      return true;
    } finally {
      pending.deciding = false;
    }
  }

  close(): void {
    for (const id of this.#pending.keys()) this.#settle(id, 'cancelled');
    this.#tracked.clear();
    this.#overrides.clear();
    this.#overridden.clear();
  }

  autoApprovalPaused(_sessionId: string): boolean {
    return false;
  }

  async overrideRejection(
    human: HumanContext,
    channelId: string,
    recordMessageId: string,
  ): Promise<AutoRejectionOverrideResult> {
    const record = this.#channels.message(channelId, recordMessageId)?.toolAutoApproval;
    if (record === undefined || record.outcome !== 'rejected')
      return { ok: false, code: 'not-rejected' };
    const recordKey = channelId + ':' + recordMessageId;
    if (this.#overridden.has(recordKey)) return { ok: false, code: 'already-overridden' };
    this.#overridden.add(recordKey);
    const message: ChannelMessage = {
      id: randomUUID(),
      at: new Date().toISOString(),
      author: { kind: 'human' },
      body: '已允许这一次被自动拒绝的 ' + record.toolName + ' 调用',
      replyTo: recordMessageId,
      toolAutoApprovalOverride: {
        recordMessageId,
        botSlug: record.botSlug,
        sessionId: record.sessionId,
        toolName: record.toolName,
      },
    };
    let appended: ChannelMessage | undefined;
    try {
      appended = await this.#channels.appendMessage(human, channelId, message);
    } catch {
      appended = undefined;
    }
    if (appended === undefined) {
      this.#overridden.delete(recordKey);
      return { ok: false, code: 'unavailable' };
    }
    bounded(this.#overridden, 1024);
    this.#overrides.add(approvalOverrideKey(record));
    bounded(this.#overrides, 256);
    return { ok: true, message: appended };
  }

  #currentScope(tracked: TrackedCall, owner: SessionOwnershipRecord): string | undefined {
    const scope = this.#scope(tracked.agent, owner);
    if (scope === undefined) return;
    if (tracked.authorizationScope)
      return JSON.stringify([scope, tracked.device, tracked.authorizationScope()]);
    return this.#explicitRuleRequired(tracked)
      ? JSON.stringify([scope, 'explicit-approval'])
      : scope;
  }

  #decisionPolicy(tracked: TrackedCall, options: ToolApprovalPolicyOptions = {}) {
    return toolApprovalPolicy(tracked, options, this.#autoApproval?.templateInUse);
  }

  #explicitRuleRequired(tracked: TrackedCall): boolean {
    return this.#decisionPolicy(tracked).explicitRule;
  }

  #matchingRule(tracked: TrackedCall): ToolApprovalRule | undefined {
    return this.#rules?.match({ ...tracked, explicitOnly: this.#explicitRuleRequired(tracked) });
  }

  #matchingPrefix(tracked: TrackedCall): ToolApprovalRule[] | undefined {
    if (tracked.externalDecision === 'each-use' || this.#explicitRuleRequired(tracked)) return;
    return this.#rules?.matchPrefix(tracked);
  }

  #allowByStandingRule(tracked: TrackedCall, rules: ToolApprovalRule[]): void {
    tracked.automatic = true;
    tracked.automaticPrefix = rules.some((rule) => rule.kind === 'prefix');
    for (const rule of rules) this.#rules?.recordAutoApproval(rule.botSlug, rule.id);
  }

  takeReviewRejection(_sessionId: string, _callId: string): string | undefined {
    return undefined;
  }
  connectorStatus(sessionId: string, callId: string) {
    return this.#tracked.get(callKey(sessionId, callId))?.connectorStatus;
  }

  rule(botSlug: string, ruleId: string): ToolApprovalRule | undefined {
    return this.#rules?.list(botSlug).find((rule) => rule.id === ruleId);
  }

  shellSuggestions(botSlug: string, messageId: string) {
    const notice = this.pending(botSlug, messageId);
    if (notice?.allowAlways !== true) return undefined;
    const tracked = this.#tracked.get(callKey(notice.sessionId, notice.callId));
    if (!tracked || this.#explicitRuleRequired(tracked)) return undefined;
    const shell = shellApprovalInput(tracked.toolName, tracked.input);
    return shell && shellApprovalSuggestions(shell.command);
  }

  ruleScope(
    botSlug: string,
    messageId: string,
  ):
    | {
        scopeKey: string;
        role: 'orchestrator' | 'assignment';
        cwd: string;
        toolName: string;
        input: string;
        allOpaque: boolean;
      }
    | undefined {
    const notice = this.pending(botSlug, messageId);
    if (!notice || notice.externalDecision === 'web-only' || notice.externalDecision === 'each-use')
      return;
    const tracked = this.#tracked.get(callKey(notice.sessionId, notice.callId));
    if (!tracked || this.validAfterDecision(tracked.agent, tracked.callId) !== true) return;
    return {
      scopeKey: tracked.scopeKey,
      role: tracked.role,
      cwd: tracked.cwd,
      toolName: tracked.toolName,
      input: tracked.input,
      allOpaque: !this.#explicitRuleRequired(tracked),
    };
  }

  #publishNotice(pending: Pending, status: 'pending' | ApprovalOutcome): void {
    for (const listener of this.#listeners) {
      try {
        listener({ ...pending.notice }, status);
      } catch {
        this.#attention?.warn('tool-approval-notice-publication-failed');
      }
    }
  }

  #publishAttention(slug: string): void {
    if (this.#attention === undefined) return;
    const count = [...this.#pending.values()].filter(
      (pending) => pending.botSlug === slug && pending.committed,
    ).length;
    try {
      this.#attention.changed(slug, count);
    } catch {
      this.#attention.warn('tool-approval-attention-publication-failed');
    }
  }

  #settle(messageId: string, outcome: ApprovalOutcome): void {
    const pending = this.#pending.get(messageId);
    if (pending === undefined) return;
    this.#pending.delete(messageId);
    clearTimeout(pending.timer);
    if (pending.committed) this.#publishNotice(pending, outcome);
    if (pending.committed) this.#publishAttention(pending.botSlug);
    pending.signal?.removeEventListener('abort', pending.abort);
    pending.resolve(outcome);
  }
}

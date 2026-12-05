import { randomUUID } from 'node:crypto';
import { resetSendStreak } from './send-streak.js';
import { TeamError } from '../team-policy/error.js';
import { NativeQuestionSessionMissing } from '../channels/user-questions.js';
import { ACTIVE_FIBER_STATE } from '../kernel/cordis-fiber-state.js';
import {
  executeNativeTool,
  installNativeModelSelection,
  installAgentNativeTools,
  selectNativeModel,
} from './native-agent-compat.js';
import type { AssignmentModeChoices } from '../features/assignments/loadout-parameter.js';
import { replyReminderText } from '../prompts/prompt-parts.js';
import { agentFeatureContext } from './agent-feature-context.js';
import { assertOrchestratorWorkingDirectory } from './orchestrator-working-directory.js';
import type { Context } from '@deepseek-ai/cordis';
import type {
  Agent,
  AgentHandle,
  AssistantStreamFrame,
  CreateAgentOptions,
  ModelSelection,
} from '@deepseek-ai/dsh-agent';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { ToolCallId } from '@deepseek-ai/dsh-llm';
import { SessionId } from '@deepseek-ai/dsh-session';
import type { PersonaBotRecord } from '../bots/persona-bot.js';
import {
  DirectBotToolError,
  type OrchestratorAgentRun,
  type OrchestratorAssignmentAccess,
} from './bot-runtime.js';
import {
  type ModelFreeTobTurn,
  ROLE_PROMPT_ORDER,
  type ActiveRun,
  linkForgottenSessions,
  agentOptions,
  createMeta,
  requireCompletedTurn,
  PreparationStopped,
  interruptedToolCalls,
  turnAborted,
  untilAborted,
} from './dsh-bot-agent-adapter-shared.js';
import { runEngineTurn } from './dsh-bot-agent-adapter-engine.js';
import { orchestratorTools } from './dsh-bot-agent-adapter-tools.js';
import { orchestratorPromptSections } from './dsh-bot-agent-adapter-orchestrator-prompt.js';
import type { DshBotAgentAdapterState } from './dsh-bot-agent-adapter-state.js';

type RunOrchestratorContext = Pick<
  DshBotAgentAdapterState,
  | 'abandonable'
  | 'assertOpen'
  | 'drafts'
  | 'engines'
  | 'humanStops'
  | 'modelFreeTobTurns'
  | 'observePreparation'
  | 'observeTurnFailure'
  | 'orchestratorBridgeTools'
  | 'orchestratorSelections'
  | 'preparationVisibleMs'
  | 'prepare'
  | 'prepareModelRoute'
  | 'promptText'
  | 'requireNoPreparation'
  | 'runs'
  | 'runsOnEngine'
  | 'stopSeqs'
  | 'stoppedBots'
  | 'turnRefusal'
> &
  Parameters<typeof runEngineTurn>[0] &
  OrchestratorHandleContext &
  OrchestratorSelectionContext &
  WorkContextContext;

type OwnsModelFreeTobTurnContext = Pick<DshBotAgentAdapterState, 'modelFreeTobTurns'>;

type RunModelFreeTobTurnContext = Pick<
  DshBotAgentAdapterState,
  'closed' | 'modelFreeTobTurns' | 'runs' | 'tobCliInvocation'
>;

type StopOrchestratorTurnContext = Pick<
  DshBotAgentAdapterState,
  'abortPreparation' | 'engineStops' | 'handles' | 'humanStops' | 'markStop' | 'runs'
>;

type WorkContextContext = Pick<DshBotAgentAdapterState, 'workContexts'>;

type SteerOrchestratorContext = Pick<
  DshBotAgentAdapterState,
  'assertOpen' | 'engines' | 'engineStops' | 'handles' | 'promptText' | 'runs'
> &
  WorkContextContext;

type AcceptAssistantStreamContext = Pick<DshBotAgentAdapterState, 'drafts' | 'runs'>;

type CaptureNativeOrchestratorModelContext = Pick<
  DshBotAgentAdapterState,
  | 'defaultModel'
  | 'handles'
  | 'orchestratorRoute'
  | 'orchestratorSelections'
  | 'resolveModelPlan'
  | 'runs'
>;

type LoadOrchestratorContext = Pick<
  DshBotAgentAdapterState,
  'assertOpen' | 'engineStops' | 'hasSession' | 'prepare' | 'prepareModelRoute'
> &
  OrchestratorHandleContext;

type OrchestratorSelectionContext = Pick<
  DshBotAgentAdapterState,
  'defaultModel' | 'orchestratorRoute' | 'resolveModelPlan'
>;

type OrchestratorHandleContext = Pick<
  DshBotAgentAdapterState,
  | 'admitSession'
  | 'agents'
  | 'assertOpen'
  | 'authorizeBorrow'
  | 'borrowedOrchestrators'
  | 'closed'
  | 'composePreset'
  | 'configuredOrchestrators'
  | 'handles'
  | 'hasSession'
  | 'liveHandle'
  | 'onAgentSetup'
  | 'onOrchestratorFileSetup'
  | 'orchestratorBridgeTools'
  | 'orchestratorModeChoices'
  | 'orchestratorSelections'
  | 'promptText'
  | 'runs'
> &
  OrchestratorSelectionContext &
  Parameters<typeof orchestratorTools>[0] &
  ResolveOrchestratorCwdContext &
  ReadAssignmentModesContext &
  CreateOrchestratorContext;

type CreateOrchestratorContext = Pick<
  DshBotAgentAdapterState,
  'agents' | 'botModeOf' | 'ensureWorkspace' | 'loadBotModes'
> &
  ResolveOrchestratorCwdContext;

type ResolveOrchestratorCwdContext = Pick<DshBotAgentAdapterState, 'orchestratorCwd'>;

type ReadAssignmentModesContext = Pick<DshBotAgentAdapterState, 'assignmentModes'>;

export function hostWorkContext(
  access: Pick<OrchestratorAssignmentAccess, 'grants' | 'list'>,
): string {
  const grants = access
    .grants()
    .filter((grant) => grant.revokedAt === undefined)
    .map(
      (grant) =>
        `- Grant ${grant.id}: ${JSON.stringify(grant.workspaceTitle)} at ${grant.workspacePath}${grant.orchestratorWrite === true ? ', Orchestrator may write' : ''}`,
    );
  const assignments = access
    .list()
    .filter((assignment) => assignment.archivedAt === undefined)
    .slice(0, 12)
    .map(
      (assignment) =>
        `- Assignment ${assignment.sessionId}: ${JSON.stringify(assignment.title)}${assignment.continuityKey === undefined ? '' : ` key ${assignment.continuityKey}`}, ${assignment.activity}`,
    );
  return [
    '[Host context] Your active Workspace Grants and unarchived Assignments as of this turn. Use them directly; call list_workspace_grants or list_assignments only for details or a search.',
    grants.length > 0 ? 'Grants:' : 'Grants: none',
    ...grants,
    assignments.length > 0 ? 'Assignments:' : 'Assignments: none',
    ...assignments,
  ].join('\n');
}

export async function runOrchestrator(
  adapter: RunOrchestratorContext,
  run: OrchestratorAgentRun,
): Promise<void> {
  adapter.assertOpen();
  if (adapter.stoppedBots.has(run.bot.slug)) throw new Error('PersonaBot is deleted');
  adapter.requireNoPreparation(run.sessionId);
  if (adapter.runs.has(run.sessionId))
    throw new DirectBotToolError('bot-busy', 'The Orchestrator Session already has active work');
  const entry: ActiveRun = {
    role: 'orchestrator',
    run,
  };
  adapter.runs.set(run.sessionId, entry);
  adapter.stopSeqs.delete(run.sessionId);
  const abandonable = adapter.abandonable(run.sessionId);
  const access = new Map<string, boolean>();
  if (run.inboundChannelId !== undefined)
    adapter.drafts.begin(run.sessionId, {
      channelId: run.inboundChannelId,
      botSlug: run.bot.slug,
      replyChannel: (sourceEventId) => {
        try {
          const destination = run.replyDestination?.(sourceEventId);
          return destination?.kind === 'channel' ? destination.channelId : undefined;
        } catch {
          return undefined;
        }
      },
      canAccess: (channelId) => {
        const cached = access.get(channelId);
        if (cached !== undefined) return cached;
        try {
          const allowed = run.channels.list({ channelId, limit: 1 }).channels.length > 0;
          access.set(channelId, allowed);
          return allowed;
        } catch {
          access.set(channelId, false);
          return false;
        }
      },
    });
  try {
    const engines = adapter.engines;
    if (
      run.tobCliTurn === undefined &&
      engines !== undefined &&
      (run.routingTarget === undefined
        ? adapter.runsOnEngine(run.bot.slug)
        : run.routingTarget.kind === 'engine')
    ) {
      await runEngineTurn(adapter, run, engines, abandonable.abandoned);
      return;
    }
    if (adapter.engines?.isLive(run.sessionId)) await adapter.engines.release(run.sessionId);
    if (adapter.humanStops.has(run.sessionId)) return;
    let handle: AgentHandle;
    let shown = false;
    const reveal = setTimeout(() => {
      shown = true;
      adapter.observePreparation?.(run.bot.slug, run.sessionId, true);
    }, adapter.preparationVisibleMs);
    reveal.unref?.();
    try {
      handle = await adapter.prepare(
        run.sessionId,
        async (signal) => {
          run.tobCliTurn?.signal.throwIfAborted();
          if (run.tobCliTurn === undefined)
            await adapter.prepareModelRoute(
              run.bot.slug,
              'orchestrator',
              run.routingTarget?.kind === 'route' ? run.routingTarget.route : undefined,
              signal,
            );
          return orchestratorHandle(adapter, run, signal);
        },
        run.tobCliTurn?.signal,
      );
    } catch (error) {
      if (error instanceof PreparationStopped && adapter.humanStops.has(run.sessionId)) return;
      throw error;
    } finally {
      clearTimeout(reveal);
      if (shown) adapter.observePreparation?.(run.bot.slug, run.sessionId, false);
    }
    if (adapter.stoppedBots.has(run.bot.slug)) throw new Error('PersonaBot is deleted');
    adapter.orchestratorBridgeTools.get(run.sessionId)?.(
      run.externalMessaging?.connected() ?? false,
    );
    const selection = adapter.orchestratorSelections.get(run.sessionId);
    if (selection !== undefined) {
      selection.current = orchestratorSelection(adapter, run);
    }
    selectNativeModel(handle.agent, selection?.current);
    const fromSeq = handle.agent.session.seq;
    run.setExecutionReady?.(true);
    run.requireContent?.();
    if (run.tobCliTurn !== undefined) {
      const agent = handle.agent;
      if (agent.status !== 'idle' || agent.inbox.nextTurn.length || agent.inbox.nextStep.length)
        throw new DirectBotToolError('bot-busy', 'The native Agent has pending work');
      const input = createUserMessage({
        content: [{ type: 'text', text: run.message }],
        source: { kind: 'user' },
      });
      const pending: ModelFreeTobTurn = {
        agent,
        turn: run.tobCliTurn,
        inputId: input.id,
        outcome: undefined,
      };
      adapter.modelFreeTobTurns.set(run.sessionId, pending);
      const cancel = () => agent.cancel({ kind: 'user' }, { keepInbox: true });
      run.tobCliTurn.signal.addEventListener('abort', cancel, { once: true });
      try {
        run.tobCliTurn.signal.throwIfAborted();
        agent.followup(input);
        await agent.whenIdle();
        run.tobCliTurn.signal.throwIfAborted();
        if (!pending.outcome)
          throw new DirectBotToolError(
            'native-turn-not-accepted',
            'The native turn did not accept the CLI request',
          );
        if (pending.outcome.kind === 'failed') throw pending.outcome.error;
      } finally {
        run.tobCliTurn.signal.removeEventListener('abort', cancel);
        agent.inbox.remove(input.id);
        if (adapter.modelFreeTobTurns.get(run.sessionId) === pending)
          adapter.modelFreeTobTurns.delete(run.sessionId);
      }
      return;
    }
    const text = [run.message, run.inbox].filter((part) => part.trim().length > 0).join('\n\n');
    if (run.acceptNativeInput !== undefined) {
      if (!run.acceptNativeInput()) return;
    } else
      handle.agent.followup(
        createUserMessage({
          content: [
            { type: 'text', text },
            ...workContext(adapter, run.sessionId, run.assignments),
            { type: 'text', text: replyReminderText(adapter.promptText(run.sessionId)) },
          ],
          source: { kind: 'user' },
        }),
      );
    run.inputAccepted?.();
    const idle = await Promise.race([handle.agent.whenIdle(), abandonable.abandoned]);
    if (adapter.humanStops.has(run.sessionId)) {
      const interrupted = interruptedToolCalls(
        handle,
        fromSeq,
        adapter.stopSeqs.get(run.sessionId),
      );
      if (interrupted.length > 0) run.toolsInterrupted?.(interrupted);
    }
    if (idle === 'abandoned') return;
    if (adapter.humanStops.has(run.sessionId) && turnAborted(handle, fromSeq)) return;
    const provider = selection?.current?.provider;
    requireCompletedTurn(
      handle,
      fromSeq,
      undefined,
      undefined,
      (code) => {
        if (provider !== undefined) adapter.observeTurnFailure?.(provider, code);
      },
      adapter.turnRefusal?.(run.sessionId),
    );
  } finally {
    abandonable.release();
    adapter.stopSeqs.delete(run.sessionId);
    if (adapter.humanStops.delete(run.sessionId)) adapter.drafts.interrupt(run.sessionId);
    else adapter.drafts.end(run.sessionId);
    linkForgottenSessions(entry);
    if (adapter.runs.get(run.sessionId) === entry) {
      adapter.runs.delete(run.sessionId);
      run.setExecutionReady?.(false);
    }
  }
}

export function ownsModelFreeTobTurn(adapter: OwnsModelFreeTobTurnContext, agent: Agent): boolean {
  const pending = adapter.modelFreeTobTurns.get(agent.session.id);
  return pending?.agent === agent;
}

export async function runModelFreeTobTurn(
  adapter: RunModelFreeTobTurnContext,
  agent: Agent,
  messages: readonly ReturnType<typeof createUserMessage>[],
  signal: AbortSignal,
  modelSelection: Readonly<ModelSelection>,
): Promise<boolean> {
  const pending = adapter.modelFreeTobTurns.get(agent.session.id);
  if (!pending || pending.agent !== agent) return false;
  if (pending.outcome) return true;
  const turn = pending.turn;
  try {
    if (messages.length !== 1 || messages[0]?.id !== pending.inputId)
      throw new DirectBotToolError('native-turn-not-accepted', 'The native input identity changed');
    const active = adapter.runs.get(agent.session.id);
    if (active?.role !== 'orchestrator' || active.run.tobCliTurn !== turn)
      throw new DirectBotToolError('agent-context-expired', 'The owned CLI turn ended');
    active.run.requireContent?.();
    active.run.inputAccepted?.();
    turn.signal.throwIfAborted();
    const toolSet =
      typeof agent.ctx.tools.resolve === 'function'
        ? await agent.ctx.tools.resolve({ agent, modelSelection, signal })
        : undefined;
    const result = await (async () => {
      try {
        if (!toolSet)
          throw new DirectBotToolError('tool-failed', 'Native tool selection is unavailable');
        const callId = ToolCallId('tob-cli-' + randomUUID());
        const invocationSignal = AbortSignal.any([signal, turn.signal]);
        return await adapter.tobCliInvocation.run(
          {
            agent,
            callId,
            command: turn.command,
            toolSet,
            signal: invocationSignal,
            requireCurrentTurn: () => {
              const current = adapter.runs.get(agent.session.id);
              if (
                adapter.closed ||
                adapter.modelFreeTobTurns.get(agent.session.id) !== pending ||
                pending.outcome ||
                current !== active ||
                current.run.tobCliTurn !== turn
              )
                throw new DirectBotToolError('agent-context-expired', 'The owned CLI turn ended');
              current.run.requireContent?.();
              turn.signal.throwIfAborted();
            },
          },
          () =>
            executeNativeTool(agent.ctx, {
              callId,
              name: 'deepseekbot_cli',
              arguments: turn.command,
              agent,
              signal: invocationSignal,
              toolSet,
            }),
        );
      } finally {
        toolSet?.dispose();
      }
    })();
    if (result.isError)
      throw new DirectBotToolError(result.error.info?.code ?? 'tool-failed', result.error.message);
    const value: unknown =
      typeof result.value === 'string' ? JSON.parse(result.value) : result.value;
    if (
      typeof value !== 'object' ||
      value === null ||
      !('exitCode' in value) ||
      typeof value.exitCode !== 'number' ||
      !('stdout' in value) ||
      typeof value.stdout !== 'string' ||
      !('stderr' in value) ||
      typeof value.stderr !== 'string'
    )
      throw new DirectBotToolError('tool-failed', 'The scoped CLI did not return a result');
    turn.complete({ exitCode: value.exitCode, stdout: value.stdout, stderr: value.stderr });
    pending.outcome = { kind: 'completed' };
  } catch (error) {
    pending.outcome = { kind: 'failed', error };
    throw error;
  }
  return true;
}

export function stopOrchestratorTurn(
  adapter: StopOrchestratorTurnContext,
  botSlug: string,
): string | undefined {
  for (const [sessionId, active] of adapter.runs) {
    if (active.role !== 'orchestrator' || active.direct || active.run.bot.slug !== botSlug)
      continue;
    const engineStop = adapter.engineStops.get(sessionId);
    if (engineStop !== undefined) {
      adapter.humanStops.add(sessionId);
      engineStop.abort();
      return sessionId;
    }
    if (adapter.abortPreparation(sessionId)) {
      adapter.humanStops.add(sessionId);
      return sessionId;
    }
    const handle = adapter.handles.get(sessionId);
    adapter.humanStops.add(sessionId);
    if (handle !== undefined) {
      adapter.markStop(sessionId, handle);
      handle.agent.cancel({ kind: 'user' });
    }
    return sessionId;
  }
  return undefined;
}

function workContext(
  adapter: WorkContextContext,
  sessionId: string,
  access: Pick<OrchestratorAssignmentAccess, 'grants' | 'list'>,
): { type: 'text'; text: string }[] {
  let context: string;
  try {
    context = hostWorkContext(access);
  } catch {
    return [];
  }
  if (adapter.workContexts.get(sessionId) === context) return [];
  adapter.workContexts.set(sessionId, context);
  return [{ type: 'text', text: context }];
}

export function steerOrchestrator(
  adapter: SteerOrchestratorContext,
  botSlug: string,
  text: string,
  requireAccess: () => void,
) {
  adapter.assertOpen();
  for (const [sessionId, active] of adapter.runs) {
    if (
      active.role !== 'orchestrator' ||
      active.direct ||
      active.run.tobCliTurn !== undefined ||
      active.run.bot.slug !== botSlug
    )
      continue;
    if (adapter.engineStops.has(sessionId))
      return (
        adapter.engines?.steerOrchestrator?.(
          sessionId,
          [
            text,
            'Use bot_send_message with the trusted source_event_id for each Channel you are answering.',
            replyReminderText(adapter.promptText(sessionId)),
          ].join('\n\n'),
          requireAccess,
        ) ?? false
      );
    const handle = adapter.handles.get(sessionId);
    if (handle === undefined) return false;
    requireAccess();
    handle.agent.steer(
      createUserMessage({
        content: [
          { type: 'text', text },
          ...workContext(adapter, sessionId, active.run.assignments),
          { type: 'text', text: replyReminderText(adapter.promptText(sessionId)) },
        ],
        source: { kind: 'user' },
      }),
    );
    return true;
  }
  return false;
}

export function acceptAssistantStream(
  adapter: AcceptAssistantStreamContext,
  sessionId: string,
  frame: AssistantStreamFrame,
  agent?: Agent,
): void {
  if (frame.type === 'start') {
    const active = adapter.runs.get(sessionId);
    const config = agent?.session.requestHeader()?.config;
    if (active !== undefined && config !== undefined)
      active.run.observeTurnTarget?.(
        frame.turn,
        frame.step,
        { kind: 'dsh', provider: config.provider, model: config.model },
        active.run.switchReason,
      );
  }
  adapter.drafts.accept(sessionId, frame);
}

export function captureNativeOrchestratorModel(
  adapter: CaptureNativeOrchestratorModelContext,
  sessionId: string,
  bot: PersonaBotRecord,
): void {
  if (adapter.runs.has(sessionId)) return;
  const selection = adapter.orchestratorSelections.get(sessionId);
  if (selection === undefined) return;
  selection.current = agentOptions(
    { bot, inboundChannelId: '' },
    adapter.defaultModel,
    adapter.resolveModelPlan?.(bot.slug) ?? bot.modelPlan,
    adapter.orchestratorRoute?.(sessionId),
  );
  selectNativeModel(adapter.handles.get(sessionId)?.agent, selection.current);
}

export async function loadOrchestrator(
  adapter: LoadOrchestratorContext,
  run: OrchestratorAgentRun,
): Promise<void> {
  adapter.assertOpen();
  if (adapter.engineStops.has(run.sessionId))
    throw new DirectBotToolError('bot-busy', 'The Orchestrator Session is running on an engine');
  if (adapter.hasSession && !(await adapter.hasSession(run.sessionId))) {
    const error = new Error('Original Session is unavailable');
    error.name = 'SessionUnavailableError';
    throw error;
  }
  await adapter.prepare(run.sessionId, async (signal) => {
    await adapter.prepareModelRoute(run.bot.slug, 'orchestrator', undefined, signal);
    await orchestratorHandle(adapter, run, signal);
  });
}

function orchestratorSelection(
  adapter: OrchestratorSelectionContext,
  run: OrchestratorAgentRun,
): ModelSelection {
  return agentOptions(
    run,
    adapter.defaultModel,
    adapter.resolveModelPlan?.(run.bot.slug) ?? run.bot.modelPlan,
    run.routingTarget?.kind === 'route'
      ? run.routingTarget.route
      : adapter.orchestratorRoute?.(run.sessionId),
  );
}

export async function orchestratorHandle(
  adapter: OrchestratorHandleContext,
  run: OrchestratorAgentRun,
  signal?: AbortSignal,
  resumedAgent?: Agent,
): Promise<AgentHandle> {
  signal?.throwIfAborted();
  const id = SessionId(run.sessionId);
  if (resumedAgent !== undefined && adapter.agents.get?.(id) !== resumedAgent)
    throw new Error('The resumed Orchestrator Agent is no longer live');
  const existing = adapter.liveHandle(run.sessionId);
  if (existing !== undefined) return existing;
  const resolvedAgentOptions = orchestratorSelection(adapter, run);
  const selection = {
    current: resolvedAgentOptions,
    assembled: undefined as ModelSelection | undefined,
  };
  const borrowedDisposers: Array<() => void | Promise<void>> = [];
  const disposeBorrowed = async () => {
    const errors: unknown[] = [];
    for (const dispose of borrowedDisposers.splice(0).reverse()) {
      try {
        await dispose();
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length > 0) throw new AggregateError(errors, 'Borrowed Orchestrator cleanup failed');
  };
  const setup = async (agentCtx: Context, agent: Agent, borrowed = false): Promise<void> => {
    adapter.admitSession?.(agent);
    if (adapter.onAgentSetup !== undefined) {
      let contributionCtx = agentCtx;
      if (borrowed) {
        const contributions = agentCtx.plugin({
          name: 'botharness-borrowed-orchestrator-contributions',
          inject: ['tools'],
          apply() {},
        });
        borrowedDisposers.push(() => contributions.dispose());
        await contributions.await();
        if (contributions.state !== ACTIVE_FIBER_STATE)
          throw new Error('Borrowed Orchestrator contribution Fiber did not activate');
        contributionCtx = contributions.ctx;
      }
      adapter.onAgentSetup(contributionCtx, agent, {
        botSlug: run.bot.slug,
        rootRole: 'orchestrator',
      });
    }
    if (!borrowed || resumedAgent !== undefined) {
      await adapter.composePreset(agentCtx, agent, run, borrowed);
    }
    const disposeFiles = await adapter.onOrchestratorFileSetup?.(agentCtx, agent);
    if (borrowed && disposeFiles !== undefined) borrowedDisposers.push(disposeFiles);
    const disposeSelection = installNativeModelSelection(agentCtx, agent, selection);
    if (borrowed) borrowedDisposers.push(disposeSelection);
    const holdsManagementGrant = () => {
      const current = adapter.runs.get(run.sessionId);
      return current?.role === 'orchestrator' && current.run.holdsManagementGrant?.() === true;
    };
    let managerPrompt = resumedAgent === undefined ? holdsManagementGrant() : undefined;
    let managerPromptStale = false;
    const managerPromptNow = () => {
      if (
        (managerPrompt === undefined || managerPromptStale) &&
        adapter.runs.get(run.sessionId)?.role === 'orchestrator'
      ) {
        managerPrompt = holdsManagementGrant();
        managerPromptStale = false;
      }
      return managerPrompt ?? false;
    };
    const disposeManagerPromptRefresh = agentCtx.on(
      'session/event',
      (session: { id: string }, event: { type: string }) => {
        if (session.id === agent.session.id && event.type === 'compaction/end')
          managerPromptStale = true;
      },
    );
    if (borrowed) borrowedDisposers.push(() => void disposeManagerPromptRefresh());
    const registerTool = (tool: Parameters<typeof agentCtx.tools.register>[0]) => {
      const dispose = agentCtx.tools.register(tool);
      if (borrowed) borrowedDisposers.push(dispose);
      return dispose;
    };
    const bridgeTools: Array<Parameters<typeof agentCtx.tools.register>[0]> = [];
    const registerBridgeTool = (tool: Parameters<typeof agentCtx.tools.register>[0]) => {
      bridgeTools.push(tool);
    };
    const disposePresentation = await installAgentNativeTools(agentCtx, agent);
    if (borrowed) borrowedDisposers.push(disposePresentation);
    orchestratorTools(adapter, run, agentCtx, registerTool, registerBridgeTool, (refuse) => {
      const dispose = agentCtx.tools.guard(({ name }) => refuse(name));
      if (borrowed) borrowedDisposers.push(dispose);
    });
    const disposePurgeFence = agentCtx.tools.guard(() => {
      try {
        adapter.runs.get(run.sessionId)?.run.requireContent?.();
      } catch (error) {
        return error instanceof TeamError
          ? error.code
          : 'Source Event content was purged or its authority is unavailable';
      }
      return undefined;
    });
    if (borrowed) borrowedDisposers.push(disposePurgeFence);
    const disposeSendStreak = agentCtx.tools.guard(({ name }) => {
      const current = adapter.runs.get(run.sessionId);
      if (name !== 'bot_send_message' && current?.role === 'orchestrator')
        resetSendStreak(current.run);
      return undefined;
    });
    if (borrowed) borrowedDisposers.push(disposeSendStreak);
    const featureContext = agentFeatureContext(adapter, run, agentCtx);
    const featurePrompts = adapter.featureContributions.flatMap(
      (feature) => feature.promptSections?.(featureContext) ?? [],
    );
    const disposeRolePrompt = agentCtx.systemPrompt.section({
      name: 'botharness:orchestrator-role',
      order: ROLE_PROMPT_ORDER,
      text: () =>
        orchestratorPromptSections(
          adapter.promptText(run.sessionId),
          managerPromptNow(),
          featurePrompts,
        ).role,
    });
    if (borrowed) borrowedDisposers.push(disposeRolePrompt);
    const disposeReplyPrompt = agentCtx.systemPrompt.section({
      name: 'botharness:reply-delivery',
      order: 10_450,
      text: () =>
        orchestratorPromptSections(adapter.promptText(run.sessionId), false, featurePrompts)
          .replyDelivery,
    });
    if (borrowed) borrowedDisposers.push(disposeReplyPrompt);
    for (const section of featurePrompts) {
      if (section.placement !== 'system' || section.condition !== undefined) continue;
      const dispose = agentCtx.systemPrompt.section({
        name: section.name,
        order: section.order,
        text: section.text,
      });
      if (borrowed) borrowedDisposers.push(dispose);
    }
    let bridgeDisposers: Array<() => void> | undefined;
    const listBridgeTools = (connected: boolean) => {
      if (connected === (bridgeDisposers !== undefined)) return;
      if (!connected) {
        for (const dispose of bridgeDisposers!.reverse()) dispose();
        bridgeDisposers = undefined;
        return;
      }
      const disposers: Array<() => void> = [];
      bridgeDisposers = disposers;
      try {
        for (const section of featurePrompts) {
          if (
            section.placement !== 'system' ||
            section.condition !== 'external-messaging-connected'
          )
            continue;
          disposers.push(
            agentCtx.systemPrompt.section({
              name: section.name,
              order: section.order,
              text: section.text,
            }),
          );
        }
        for (const tool of bridgeTools) disposers.push(agentCtx.tools.register(tool));
      } catch (error) {
        listBridgeTools(false);
        throw error;
      }
    };
    listBridgeTools(run.externalMessaging?.connected() ?? false);
    if (borrowed) borrowedDisposers.push(() => listBridgeTools(false));
    const disposeBridgeListing = agentCtx.effect(() => {
      adapter.orchestratorBridgeTools.set(run.sessionId, listBridgeTools);
      return () => {
        if (adapter.orchestratorBridgeTools.get(run.sessionId) === listBridgeTools)
          adapter.orchestratorBridgeTools.delete(run.sessionId);
      };
    }, 'botharness: Orchestrator bridge tools lifetime');
    if (borrowed) borrowedDisposers.push(disposeBridgeListing);
    adapter.configuredOrchestrators.add(agent);
    if (borrowed) borrowedDisposers.push(() => void adapter.configuredOrchestrators.delete(agent));
  };
  const live = resumedAgent ?? adapter.agents.get?.(id);
  if (live !== undefined) {
    assertOrchestratorWorkingDirectory(
      run.sessionId,
      live.session.header.cwd,
      resolveOrchestratorCwd(adapter, run.bot),
    );
    adapter.authorizeBorrow?.(live, 'orchestrator');
    try {
      await setup(live.ctx, live, true);
      signal?.throwIfAborted();
      run.tobCliTurn?.signal.throwIfAborted();
      adapter.assertOpen();
    } catch (error) {
      try {
        await disposeBorrowed();
      } catch (cleanupError) {
        throw new AggregateError(
          [error, cleanupError],
          'Borrowed Orchestrator setup and cleanup failed',
          {
            cause: cleanupError,
          },
        );
      }
      throw error;
    }
    const borrowed: AgentHandle = {
      agent: live,
      dispose: disposeBorrowed,
    };
    adapter.borrowedOrchestrators.add(borrowed);
    adapter.handles.set(run.sessionId, borrowed);
    adapter.orchestratorSelections.set(run.sessionId, selection);
    return borrowed;
  }
  const options = {
    agentOptions: resolvedAgentOptions,
    setup,
    ...(signal === undefined ? {} : { signal }),
  };
  const resume =
    run.resume && (adapter.hasSession === undefined || (await adapter.hasSession(run.sessionId)));
  if (!resume && run.acceptNativeInput !== undefined) throw new NativeQuestionSessionMissing();
  const modeChoices = await readAssignmentModes(adapter, run.bot.slug, signal);
  if (modeChoices === undefined) adapter.orchestratorModeChoices.delete(run.sessionId);
  else adapter.orchestratorModeChoices.set(run.sessionId, modeChoices);
  const handle = resume
    ? await adapter.agents.resume({
        resumeSessionId: id,
        ...options,
      })
    : await createOrchestrator(adapter, run, options);
  try {
    signal?.throwIfAborted();
    run.tobCliTurn?.signal.throwIfAborted();
    assertOrchestratorWorkingDirectory(
      run.sessionId,
      handle.agent.session.header.cwd,
      resolveOrchestratorCwd(adapter, run.bot),
    );
  } catch (error) {
    await handle.dispose();
    throw error;
  }
  const raced = adapter.handles.get(run.sessionId);
  if (raced !== undefined || adapter.closed) {
    await handle.dispose();
    if (raced === undefined) throw new Error('Agent adapter is closed');
    return raced;
  }
  adapter.handles.set(run.sessionId, handle);
  adapter.orchestratorSelections.set(run.sessionId, selection);
  return handle;
}

async function createOrchestrator(
  adapter: CreateOrchestratorContext,
  run: OrchestratorAgentRun,
  options: Omit<CreateAgentOptions, 'sessionId' | 'meta'>,
): Promise<AgentHandle> {
  await adapter.loadBotModes(options.signal);
  const meta = createMeta(
    run,
    resolveOrchestratorCwd(adapter, run.bot),
    adapter.ensureWorkspace,
    adapter.botModeOf(run.bot),
  );
  return adapter.agents.create({
    sessionId: SessionId(run.sessionId),
    ...(meta === undefined ? {} : { meta }),
    ...options,
  });
}

function resolveOrchestratorCwd(
  adapter: ResolveOrchestratorCwdContext,
  bot: PersonaBotRecord,
): string {
  const cwd = adapter.orchestratorCwd?.(bot);
  if (cwd === undefined) {
    throw new Error(`Memory workspace unavailable for Orchestrator ${bot.slug}`);
  }
  return cwd;
}

async function readAssignmentModes(
  adapter: ReadAssignmentModesContext,
  botSlug: string,
  signal: AbortSignal | undefined,
): Promise<AssignmentModeChoices | undefined> {
  signal?.throwIfAborted();
  const reading = adapter.assignmentModes?.(botSlug).catch(() => undefined);
  return reading === undefined ? undefined : untilAborted(reading, signal);
}

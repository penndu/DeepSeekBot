import { randomUUID } from 'node:crypto';
import type { Context } from '@deepseek-ai/cordis';
import type {
  Agent,
  AgentHandle,
  CreateAgentOptions,
  ModelSelection,
  ResumeAgentOptions,
} from '@deepseek-ai/dsh-agent';
import { createAssistantMessage, type Message, type UserMessage } from '@deepseek-ai/dsh-llm';
import type { TurnEndReason } from '@deepseek-ai/dsh-session';
import type { ToolDefinition, ToolRunContext } from '@deepseek-ai/dsh-tools';

import { executeFixtureNativeTool } from './fixtures/native-tools.js';
import type { DirectNativeCall } from '../src/runtime/native-agent-compat.js';
import { ACTIVE_FIBER_STATE } from '../src/kernel/cordis-fiber-state.js';

import type { PersonaBotRecord } from '../src/bots/persona-bot.js';
import type { DshAgentHost } from '../src/runtime/dsh-bot-agent-adapter.js';

export interface FakeSession {
  id: string;
  header: { cwd?: string; createdAt: number };
  seq: number;
  append(type: string, data: unknown): void;
  snapshotEvents(
    fromSeq?: number,
    toSeqExclusive?: number,
  ): readonly {
    type: string;
    seq: number;
    time: number;
    data: unknown;
  }[];
}

export interface FakeAgentHostHooks {
  restoreSession?(sessionId: string): readonly FakeEvent[];
  sendMessage?: boolean;
  messageChannel?: string;
  assignmentTurnEnd?: TurnEndReason;
  onTurn?(session: FakeSession, tools: readonly ToolDefinition[]): Promise<void>;
  onAgentCreated?(agent: unknown): void;

  onSessionEvent?(
    session: FakeSession,
    event: { type: string; seq: number; time: number; data: unknown },
  ): void;
}

interface FakeScope {
  tools: ToolDefinition[];
  restrictions: Array<{ allow?: readonly string[]; deny?: readonly string[] }>;
  guards: Array<(execution: { name: string }) => string | undefined>;
  sections: Array<{ name: string; order: number; text: string }>;
  skillProviders: Array<{ name: string; list(options: { cwd?: string }): Promise<unknown> }>;
  listeners: Map<string, (...args: unknown[]) => unknown>;
}

interface FakeEvent {
  type: string;
  seq: number;
  time: number;
  data: unknown;
}

export class FakeAgentHost implements DshAgentHost {
  readonly createOptions: CreateAgentOptions[] = [];
  readonly resumeOptions: ResumeAgentOptions[] = [];
  readonly disposed: string[] = [];
  readonly disposedByDsh: string[] = [];
  readonly scopes = new Map<string, FakeScope>();
  readonly sessions: FakeSession[] = [];
  readonly received = new Map<string, UserMessage[]>();
  readonly steered = new Map<string, UserMessage[]>();
  readonly cancelled: Array<{ sessionId: string; reason: unknown }> = [];
  readonly #cwdBySession = new Map<string, string | undefined>();
  readonly #live = new Map<string, Agent>();

  disposeFromDsh(sessionId: string): Agent {
    const agent = this.#live.get(sessionId);
    if (agent === undefined) throw new Error(`No live Agent for ${sessionId}`);
    this.#live.delete(sessionId);
    this.disposedByDsh.push(sessionId);
    const dead = agent as unknown as Record<string, unknown>;
    const refuse = () => {
      throw new Error(
        `agent "${sessionId}" cannot read inbox state: its projection registration is not active`,
      );
    };
    dead.followup = refuse;
    dead.steer = refuse;
    return agent;
  }

  get(id: string): Agent | undefined {
    return this.#live.get(String(id));
  }

  list(): Agent[] {
    return [...this.#live.values()];
  }

  async selectedModel(sessionId: string): Promise<unknown> {
    return this.#live.get(sessionId)?.model.current();
  }

  constructor(
    private readonly orchestratorTurnEnd: TurnEndReason = { kind: 'completed' },
    private readonly hooks: FakeAgentHostHooks = {},
  ) {}

  async create(options: CreateAgentOptions): Promise<AgentHandle> {
    this.createOptions.push(options);
    const sessionId = String(options.sessionId);
    this.#cwdBySession.set(sessionId, options.meta?.cwd);
    return this.#start(sessionId, options.meta?.cwd, options.setup);
  }

  async resume(options: ResumeAgentOptions): Promise<AgentHandle> {
    this.resumeOptions.push(options);
    const sessionId = String(options.resumeSessionId);
    return this.#start(
      sessionId,
      this.#cwdBySession.get(sessionId),
      options.setup,
      this.hooks.restoreSession?.(sessionId),
    );
  }

  async #start(
    sessionId: string,
    cwd: string | undefined,
    setup: CreateAgentOptions['setup'] | ResumeAgentOptions['setup'],
    history: readonly FakeEvent[] = [],
  ): Promise<AgentHandle> {
    const scope: FakeScope = {
      tools: [],
      restrictions: [],
      guards: [],
      sections: [],
      skillProviders: [],
      listeners: new Map(),
    };
    const messages: Message[] = [];
    const events = [...history];
    const enabled = new Map<ToolDefinition, () => boolean>();
    const effects = new Set<() => void>();
    const session: FakeSession = {
      id: sessionId,
      header: {
        ...(cwd === undefined ? {} : { cwd }),
        createdAt: Date.parse('2026-09-21T00:00:00.000Z'),
      },
      get seq() {
        return events.length;
      },
      append: (type, data) =>
        this.#emit(session, events, {
          type,
          data,
          seq: events.length,
          time: session.header.createdAt,
        }),
      snapshotEvents: (fromSeq = 0, toSeqExclusive = events.length) =>
        events.slice(fromSeq, toSeqExclusive),
    };
    let pending = Promise.resolve();
    let selected: ModelSelection | undefined;
    let turn = events.filter((event) => event.type === 'turn/start').length;
    const fakeAgent = {
      id: sessionId,
      session,
      model: {
        current: () => selected,
        select: (value: ModelSelection) => {
          selected = { ...value };
        },
      },
      followup: (message: UserMessage) => {
        const received = this.received.get(sessionId) ?? [];
        received.push(message);
        this.received.set(sessionId, received);
        messages.push(message);
        const currentTurn = ++turn;
        session.append('turn/start', { turn: currentTurn });
        const isOrchestrator = scope.tools.some((tool) => tool.name === 'create_assignment');
        const reason = isOrchestrator
          ? this.orchestratorTurnEnd
          : (this.hooks.assignmentTurnEnd ?? { kind: 'completed' as const });
        pending = (
          reason.kind === 'error'
            ? Promise.resolve()
            : this.hooks.onTurn === undefined
              ? this.#drive(scope, messages)
              : this.hooks.onTurn(
                  session,
                  scope.tools.filter((tool) => enabled.get(tool)?.() !== false),
                )
        ).then(() => {
          this.#emit(session, events, {
            type: 'turn/end',
            seq: events.length,
            time: session.header.createdAt,
            data: { turn: currentTurn, reason },
          });
        });
      },
      steer: (message: UserMessage) => {
        const steered = this.steered.get(sessionId) ?? [];
        steered.push(message);
        this.steered.set(sessionId, steered);
      },
      cancel: (reason: unknown) => {
        this.cancelled.push({ sessionId, reason });
      },
      whenIdle: () => pending,
    };
    const skills = {
      list: async () => [],
      get: async () => undefined,
      registerProvider: (create: () => FakeScope['skillProviders'][number]) => {
        const provider = create();
        scope.skillProviders.push(provider);
        return () => void scope.skillProviders.splice(scope.skillProviders.indexOf(provider), 1);
      },
    };
    const fakeContext = {
      get: (name: string) => (name === 'skills' ? skills : undefined),
      effect: (setup: () => () => void) => {
        const dispose = setup();
        effects.add(dispose);
        return () => {
          if (effects.delete(dispose)) dispose();
        };
      },
      on: (event: string, listener: (...args: unknown[]) => unknown) => {
        scope.listeners.set(event, listener);
        return () => void scope.listeners.delete(event);
      },
      tools: {
        execute: (input: DirectNativeCall) =>
          executeFixtureNativeTool(input, scope.tools, scope.guards),
        get: (name: string) => scope.tools.find((tool) => tool.name === name),
        schemas: (viewingAgent: unknown) =>
          viewingAgent === undefined
            ? []
            : [
                'read',
                'read_image',
                'write',
                'edit',
                'str_replace_editor',
                'glob',
                'grep',
                'bash',
              ].map((name) => ({ name })),
        presentAs: (_mode: 'native') => () => undefined,
        guard: (guard: (execution: { name: string }) => string | undefined) => {
          scope.guards.push(guard);
          return () => void scope.guards.splice(scope.guards.indexOf(guard), 1);
        },
        restrict: (filter: { allow?: readonly string[]; deny?: readonly string[] }) => {
          scope.restrictions.push(filter);
          return () => void scope.restrictions.splice(scope.restrictions.indexOf(filter), 1);
        },
        register: (tool: ToolDefinition, options?: { when?: () => boolean }) => {
          if (options?.when) enabled.set(tool, options.when);
          scope.tools.push(tool);
          return () => void scope.tools.splice(scope.tools.indexOf(tool), 1);
        },
      },
      systemPrompt: {
        section: (section: {
          name: string;
          order: number;
          text: string | ((context: object) => string);
        }) => {
          const entry = {
            name: section.name,
            order: section.order,
            get text() {
              return typeof section.text === 'function' ? section.text({}) : section.text;
            },
          };
          scope.sections.push(entry);
          return () => void scope.sections.splice(scope.sections.indexOf(entry), 1);
        },
      },
    };
    Object.assign(fakeContext, {
      plugin: () => {
        const disposers: Array<() => void> = [];
        const own = (dispose: () => void) => {
          disposers.push(dispose);
          return dispose;
        };
        const dispose = () => {
          for (const release of disposers.splice(0).reverse()) release();
        };
        return {
          ctx: {
            ...fakeContext,
            effect: (setup: () => () => void) => own(setup()),
            on: (...args: Parameters<typeof fakeContext.on>) => own(fakeContext.on(...args)),
            tools: {
              ...fakeContext.tools,
              register: (...args: Parameters<typeof fakeContext.tools.register>) =>
                own(fakeContext.tools.register(...args)),
            },
          },
          state: ACTIVE_FIBER_STATE,
          await: async () => undefined,
          dispose: async () => dispose(),
        };
      },
    });
    Object.assign(fakeAgent, { ctx: fakeContext });
    await setup?.(fakeContext as unknown as Context, fakeAgent as unknown as Agent);
    this.scopes.set(sessionId, scope);
    this.sessions.push(session);
    this.#live.set(sessionId, fakeAgent as unknown as Agent);
    this.hooks.onAgentCreated?.(fakeAgent);
    return {
      agent: fakeAgent as unknown as Agent,
      dispose: async () => {
        this.disposed.push(sessionId);
        this.#live.delete(sessionId);
        for (const dispose of effects) dispose();
        effects.clear();
      },
    };
  }

  #emit(session: FakeSession, events: FakeEvent[], event: FakeEvent): void {
    events.push(event);
    this.hooks.onSessionEvent?.(session, event);
  }

  async #drive(scope: FakeScope, messages: Message[]): Promise<void> {
    const createAssignment = scope.tools.find((tool) => tool.name === 'create_assignment');
    if (createAssignment !== undefined) {
      await createAssignment.execute(
        { title: '核对发布状态', description: '核对发布状态', grant_id: 'grant-1' },
        {} as ToolRunContext,
      );
      const channelSend = scope.tools.find((tool) => tool.name === 'bot_send_message');
      if (this.hooks.sendMessage)
        await channelSend?.execute(
          { channel_id: this.hooks.messageChannel ?? 'dm-test', body: '发布状态已经核对完成。' },
          {
            callId: randomUUID(),
            signal: new AbortController().signal,
          } as ToolRunContext,
        );
      messages.push(
        createAssistantMessage({
          content: [{ type: 'text', text: 'private Orchestrator final' }],
          source: { provider: 'test', model: 'test' },
        }),
      );
      return;
    }
    const report = scope.tools.find((tool) => tool.name === 'report_to_orchestrator');
    await report?.execute({ state: 'completed', summary: '发布状态正常' }, {} as ToolRunContext);
  }
}

export const FAKE_BOT: PersonaBotRecord = {
  slug: 'ada',
  displayName: 'Ada',
  roles: [],
  workspaces: [],
  createdAt: '2026-09-21T00:00:00.000Z',
};

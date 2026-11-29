import { randomUUID } from 'node:crypto';
import type { PersonaBotRecord } from '../../bots/persona-bot.js';
import type { PersonaBotRegistry } from '../../bots/registry.js';
import { humanDmForSource } from '../../tob/dm-source.js';
import type { ChannelStore } from '../../channels/store.js';
import type { OperationalDatabaseModulePort } from '../../database/owner.js';
import type { HumanContext } from '../../humans/context.js';
import { requireSourceEffects } from '../../purge/fence.js';
import type {
  BotRuntimeOptions,
  DmMessageAdmission,
  HandleDmMessageInput,
} from '../../runtime/bot-runtime.js';
import type { SessionOwnership } from '../../sessions/ownership.js';
import { botOwner } from '../../team-policy/bot-access.js';
import { TeamError } from '../../team-policy/error.js';
import type {
  TobCliOutput,
  TobCliRequest,
  TobCliStatus,
  TobCliTurn,
} from '../../kernel/tob-cli-request.js';
import { TobError, type TobService } from '../../tob/service.js';
import { DirectBotToolError } from '../../kernel/direct-bot-tool.js';
import type { ActiveDirectTool } from '../sessions/direct-tools.js';

export interface TobCliRequestLease {
  humanId: string;
  botSlug: string;
  controller: AbortController;
  status: TobCliStatus;
  result: TobCliOutput | undefined;
  finishedAt: number | undefined;
}

export function managerShellAuthority(capture: () => TobCliAuthority | undefined): TobCliAuthority {
  try {
    const authority = capture();
    if (authority) return authority;
    throw new TobError('tob-authority-required');
  } catch (error) {
    const refuse = (): never => {
      throw error;
    };
    const none: readonly string[] = [];
    const authority: TobCliAuthority = Object.assign(refuse, {
      beginWrite: refuse,
      ownerRequested: refuse,
      sources: none,
    });
    return Object.defineProperty(authority, 'sources', { get: refuse });
  }
}

export interface TobCliAuthority {
  (): void;

  readonly sources: readonly string[];
  ownerRequested(): boolean;

  beginWrite(): {
    approvalChannelId: string;
    authorize(): void;
    markSideEffect(): void;
  };
}

interface TobCliPorts {
  activeDirectTools: ReadonlyMap<string, ActiveDirectTool>;
  admitDmMessage: (
    human: HumanContext,
    input: HandleDmMessageInput,
    tobCliTurn: TobCliTurn,
  ) => DmMessageAdmission;
  channels: ChannelStore;
  canManageOtherBots?: (human: HumanContext) => boolean;
  closed: () => boolean;
  database: OperationalDatabaseModulePort;
  markAdmissionsSideEffect: (botSlug: string, sourceEventIds: string[]) => void;
  memberBotEnabled: (bot: PersonaBotRecord) => boolean;
  now: () => Date;
  ownership: SessionOwnership;
  registry: PersonaBotRegistry;
  requireExecution: BotRuntimeOptions['requireExecution'];
  tails: ReadonlyMap<string, Promise<unknown>>;
  tob: TobService | undefined;
  tobCliRequests: Map<string, TobCliRequestLease>;
  turnSources: ReadonlyMap<string, { sessionId: string; acceptedEventIds: ReadonlySet<string> }>;
}

export function createTobCliRuntime(ports: TobCliPorts) {
  async function tobCli(human: HumanContext, input: TobCliRequest): Promise<TobCliStatus> {
    if (ports.closed()) throw new TobError('runtime-closed');
    for (const [id, request] of ports.tobCliRequests) {
      if (request.finishedAt !== undefined && Date.now() - request.finishedAt > 10 * 60 * 1000)
        ports.tobCliRequests.delete(id);
    }
    if (input.action !== 'start') {
      const request = ports.tobCliRequests.get(input.id);
      if (!request || request.humanId !== human.humanId)
        throw new TobError('cli-request-unavailable');
      if (
        input.action === 'cancel' &&
        request.status.state === 'running' &&
        request.result === undefined
      ) {
        request.status = { ...request.status, cancelRequested: true };
        request.controller.abort();
      }
      return structuredClone(request.status);
    }
    if (!ports.tob) throw new TobError('tob-authority-required');
    const { botSlug } = await ports.tob.ensure(human);
    if (!ports.tob.holdsManagementGrant(botSlug)) throw new TobError('tob-authority-required');
    if (ports.closed()) throw new TobError('runtime-closed');
    const bot = ports.registry.get(botSlug);
    if (!bot || botOwner(bot) !== human.humanId || bot.paused || !ports.memberBotEnabled(bot))
      throw new TobError('tob-authority-required');
    if (
      ports.tails.has(bot.slug) ||
      [...ports.activeDirectTools.values()].some((call) => call.botSlug === bot.slug) ||
      [...ports.tobCliRequests.values()].some((request) => request.status.state === 'running')
    )
      throw new TobError('bot-busy');
    if (ports.tobCliRequests.size >= 16) {
      const completed = [...ports.tobCliRequests].find(
        ([, request]) => request.finishedAt !== undefined,
      );
      if (completed) ports.tobCliRequests.delete(completed[0]);
      else throw new TobError('bot-busy');
    }
    const channel = ports.channels.getOrCreateDm(human, bot.slug, bot.displayName);
    if (!channel) throw new TobError('human-dm-required');
    const channelId = channel.id;
    const id = randomUUID();
    const messageId = 'human-' + randomUUID();
    const controller = new AbortController();
    const request: TobCliRequestLease = {
      humanId: human.humanId,
      botSlug: bot.slug,
      controller,
      status: {
        id,
        channelId,
        messageId,
        state: 'running',
        cancelRequested: false,
      },
      result: undefined,
      finishedAt: undefined,
    };
    ports.tobCliRequests.set(id, request);
    const timer = setTimeout(() => controller.abort(), 10 * 60 * 1000);
    timer.unref?.();
    const finish = (error?: unknown) => {
      clearTimeout(timer);
      request.finishedAt = Date.now();
      const { result } = request;
      request.result = undefined;
      const { aborted } = controller.signal;
      request.status =
        result !== undefined && (error === undefined || aborted)
          ? { id, channelId, messageId, state: 'completed', cancelRequested: false, result }
          : aborted
            ? {
                id,
                channelId,
                messageId,
                state: 'cancelled',
                cancelRequested: true,
                code: 'operation-cancelled',
              }
            : {
                id,
                channelId,
                messageId,
                state: 'failed',
                cancelRequested: false,
                code:
                  error instanceof TobError ||
                  error instanceof DirectBotToolError ||
                  error instanceof TeamError
                    ? error.code
                    : 'operation-failed',
              };
    };
    try {
      ports.requireExecution?.(bot.slug);
      const body = 'Run a typed CLI command without a model: ' + input.command.argv[0];
      const appended = await ports.channels.appendMessageOnce(human, channelId, {
        id: messageId,
        at: ports.now().toISOString(),
        author: { kind: 'human', humanId: human.humanId },
        tobCliRequestId: id,
        body,
      });
      if (appended.status !== 'appended') throw new TobError('human-dm-required');
      controller.signal.throwIfAborted();
      const admission = ports.admitDmMessage(
        human,
        { channelId, messageId, body },
        {
          command: { argv: [...input.command.argv], stdin: input.command.stdin },
          signal: controller.signal,
          complete: (output) => {
            if (!controller.signal.aborted) request.result = output;
          },
        },
      );
      if (!admission.admitted) throw new TobError(admission.reason);
      void admission.settled.then(() => finish(), finish);
      return structuredClone(request.status);
    } catch (error) {
      finish(error);
      throw error;
    }
  }

  const activeBotOwnerOf = (slug: string): string | undefined => {
    const bot = ports.registry.get(slug);
    return bot === undefined || bot.paused || !ports.memberBotEnabled(bot)
      ? undefined
      : botOwner(bot);
  };

  function captureTobCliAuthority(
    sessionId: string,
    scope: 'management' | 'skills' = 'management',
  ): TobCliAuthority {
    const owner = ports.ownership.resolve(sessionId);
    const tob = ports.tob;
    if (
      ports.closed() ||
      !ports.ownership.contentAvailable(sessionId) ||
      owner?.rootRole !== 'orchestrator' ||
      owner.parentSessionId !== undefined ||
      (scope === 'management' && !tob?.holdsManagementGrant(owner.botSlug))
    )
      throw new TobError('tob-authority-required');
    const bot = ports.registry.get(owner.botSlug);
    if (!bot || bot.paused || !ports.memberBotEnabled(bot))
      throw new TobError('tob-authority-required');
    const humanId = botOwner(bot);
    const turn = ports.turnSources.get(owner.botSlug);
    if (turn?.sessionId !== sessionId || turn.acceptedEventIds.size === 0)
      throw new TobError('human-dm-required');
    const accepted = new Set(turn.acceptedEventIds);
    const ids = [...accepted];
    const dm =
      scope === 'management'
        ? ports.database.read((db) => humanDmForSource(db, owner.botSlug, humanId, ids[0]!))
        : undefined;
    if (scope === 'management' && dm === undefined) throw new TobError('human-dm-required');
    const requireOrigin = () => {
      const currentOwner = ports.ownership.resolve(sessionId);
      if (
        ports.closed() ||
        !ports.ownership.contentAvailable(sessionId) ||
        currentOwner?.botSlug !== owner.botSlug ||
        currentOwner.rootRole !== 'orchestrator' ||
        currentOwner.parentSessionId !== undefined ||
        (scope === 'management' && !tob?.holdsManagementGrant(owner.botSlug)) ||
        activeBotOwnerOf(owner.botSlug) !== humanId
      )
        throw new TobError('tob-authority-required');

      if (
        ports.turnSources.get(owner.botSlug) !== turn ||
        [...accepted].some((id) => !turn.acceptedEventIds.has(id))
      )
        throw new TobError('human-dm-required');
      ports.database.read((db) => {
        for (const id of accepted) {
          if (scope === 'management' && humanDmForSource(db, owner.botSlug, humanId, id) !== dm)
            throw new TobError('human-dm-required');
          requireSourceEffects(db, id, owner.botSlug);
        }
      });
    };
    const authorize = () => {
      requireOrigin();
      if (turn.acceptedEventIds.size !== accepted.size) throw new TobError('human-dm-required');
    };
    authorize();
    return Object.assign(authorize, {
      sources: Object.freeze([...accepted]),
      ownerRequested: () => {
        authorize();
        const requesters = ports.database.read((db) => {
          const find = db.prepare(
            "SELECT human_id FROM source_events WHERE source_event_id = ? AND source_kind = 'human-message'",
          );
          return ids.map((id) => find.get(id)?.human_id);
        });
        return requesters.every(
          (id) =>
            typeof id === 'string' &&
            (id === humanId || ports.canManageOtherBots?.({ humanId: id }) === true),
        );
      },
      beginWrite: () => {
        authorize();
        const approvalChannelId =
          dm ?? ports.channels.getOrCreateDm({ humanId }, bot.slug, bot.displayName)?.id;
        if (approvalChannelId === undefined) throw new TobError('human-dm-required');
        return {
          approvalChannelId,
          authorize: requireOrigin,
          markSideEffect: () => {
            requireOrigin();
            ports.markAdmissionsSideEffect(owner.botSlug, [...accepted]);
          },
        };
      },
    });
  }

  return { tobCli, captureTobCliAuthority };
}

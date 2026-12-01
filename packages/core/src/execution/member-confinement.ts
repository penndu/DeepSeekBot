import { addAbortListener } from 'node:events';
import { mkdirSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import type { Context } from '@deepseek-ai/cordis';
import { SandboxUnavailableError } from '@deepseek-ai/dsh-sandbox';

import type { AttachmentStore } from '../attachments/store.js';
import type { TeamService } from '../team/service.js';
import type { GrantCore } from '../workspaces/grant-native-tools.js';
import type { PrivateFolders } from '../workspaces/private-folders.js';
import { within } from '../workspaces/space-paths.js';
import { isMemberBot } from '../workspaces/grant-execution.js';
import { sessionRoots } from '../workspaces/grant-native-tools.js';
import {
  confinedArgv,
  DENIAL_SIGNATURES,
  probeConfinement,
  RUNNER_FAILURE_SIGNATURE,
  type ConfinementStatus,
} from './linux-confinement.js';
import {
  nodeShellReachHost,
  shellReach,
  type ShellReach,
  type ShellReachHost,
} from './shell-reach.js';

export type ConfinementCore = GrantCore & {
  attachments: Pick<AttachmentStore, 'rootDir'>;
  privateFolders?: Pick<PrivateFolders, 'planPaths'>;
  team?: Pick<TeamService, 'ownerContext' | 'enabled'>;
};

type Mode = 'read-only' | 'workspace-write';

interface Policy {
  mode: string;
  workspaceRoot: string;
  additionalWritableRoots?: readonly string[];
  sessionId?: string;
}

interface Confined {
  argv: string[];
  enforcement: 'full' | 'partial';
  denialSignatures: readonly string[];
  runnerFailureRules: readonly { fatalSignatures: readonly string[] }[];
}

export type PlanResult =
  | { kind: 'unconfined' }
  | { kind: 'refused'; reason: string }
  | { kind: 'plan'; plan: ShellReach; botSlug: string };

function real(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

function rootOwner(core: ConfinementCore, sessionId: string) {
  let owner = core.ownership.resolve(sessionId);
  const seen = new Set<string>();
  while (owner?.parentSessionId !== undefined) {
    if (seen.has(owner.sessionId)) return undefined;
    seen.add(owner.sessionId);
    const parent = core.ownership.resolve(owner.parentSessionId);
    if (parent === undefined || parent.botSlug !== owner.botSlug) return undefined;
    owner = parent;
  }
  return owner;
}

export function memberExecutionPlan(
  core: ConfinementCore,
  dshHome: string,
  sessionId: string | undefined,
  host: ShellReachHost = nodeShellReachHost,
): PlanResult {
  if (sessionId === undefined)
    return core.team?.enabled() === true
      ? { kind: 'refused', reason: 'the command has no calling Session' }
      : { kind: 'unconfined' };
  const owner = core.ownership.resolve(sessionId);
  if (owner === undefined) return { kind: 'unconfined' };
  const root = rootOwner(core, sessionId);
  if (root === undefined) return { kind: 'refused', reason: 'the Session owner is unresolved' };
  if (core.registry.get(root.botSlug) === undefined)
    return { kind: 'refused', reason: 'the PersonaBot is unavailable' };
  if (!isMemberBot(core, root.botSlug)) return { kind: 'unconfined' };
  const memory = core.registry.memoryDirFor(root.botSlug);
  if (memory === undefined) return { kind: 'refused', reason: 'the PersonaBot Memory is missing' };
  const readable = sessionRoots(core, sessionId, 'read', undefined).map(real);
  const writable = sessionRoots(core, sessionId, 'write', undefined).map(real);
  if (readable.length === 0)
    return { kind: 'refused', reason: 'the Session has no authorized folder' };
  const home = join(dirname(memory), 'home');
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const protectedPaths = [
    ...core.registry.listHistorical().flatMap((record) => {
      const dir = core.registry.memoryDirFor(record.slug);
      return dir === undefined ? [] : [dir];
    }),
    ...core.grants.availableWorkspaces().map((workspace) => workspace.path),
  ];
  const privatePaths = core.privateFolders?.planPaths() ?? [];
  return {
    kind: 'plan',
    botSlug: root.botSlug,
    plan: shellReach(
      {
        readable,
        writable,
        home,
        protected: protectedPaths,
        privateFolders: privatePaths,
        requiredHidden: [dshHome, core.attachments.rootDir],
      },
      host,
    ),
  };
}

export function confineMemberCommand(
  plan: ShellReach,
  argv: readonly string[],
  policy: Policy,
  status: ConfinementStatus,
): Confined {
  const mode: Mode = policy.mode === 'workspace-write' ? 'workspace-write' : 'read-only';
  const root = real(policy.workspaceRoot);
  if (!plan.readable.some((allowed) => within(allowed, root)))
    throw new SandboxUnavailableError(mode, 'the working folder is outside this Session');
  return {
    argv: confinedArgv(plan, mode, argv, status.network),
    enforcement: status.network ? 'full' : 'partial',
    denialSignatures: DENIAL_SIGNATURES,
    runnerFailureRules: [{ fatalSignatures: ['bwrap: ', RUNNER_FAILURE_SIGNATURE] }],
  };
}

const CONFINEMENT_STATUS_WAIT_MS = 10_000;
const CONFINEMENT_REFRESH_MS = 30_000;
const CONFINEMENT_MAX_REFRESH_MS = 300_000;

function confinementRank(status: ConfinementStatus): number {
  if (status.enforcement === 'full') return 2;
  return status.filesystem ? 1 : 0;
}

export class MemberConfinement {
  #status: ConfinementStatus | undefined;
  #refreshing: Promise<void> | undefined;

  constructor(
    private readonly core: ConfinementCore,
    private readonly dshHome: string,
    private readonly probe: (
      signal?: AbortSignal,
    ) => ConfinementStatus | Promise<ConfinementStatus> = (signal) =>
      probeConfinement(undefined, process.platform, signal),
  ) {}

  status(): ConfinementStatus | undefined {
    return this.#status;
  }

  refresh(signal?: AbortSignal): Promise<void> {
    this.#refreshing ??= Promise.resolve()
      .then(() => {
        signal?.throwIfAborted();
        return this.probe(signal);
      })
      .catch((): ConfinementStatus => ({
        enforcement: 'unavailable',
        filesystem: false,
        network: false,
        missing: ['probe'],
        probeFailed: true,
      }))
      .then((result) => {
        if (signal?.aborted) return;
        const current = this.#status;
        if (current !== undefined) {
          if (confinementRank(result) < confinementRank(current)) return;
          if (result.probeFailed && !current.probeFailed) return;
        }
        this.#status = result;
      })
      .finally(() => {
        this.#refreshing = undefined;
      });
    return this.#refreshing;
  }

  async #refreshInitialStatus(signal?: AbortSignal): Promise<void> {
    await this.refresh();
    if (this.#status === undefined && !signal?.aborted) await this.refresh();
  }

  async waitForStatus(): Promise<void> {
    if (this.#status !== undefined) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, CONFINEMENT_STATUS_WAIT_MS).unref();
    });
    try {
      await Promise.race([this.#refreshInitialStatus(), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  start(subscribe: (onModeChange: () => void) => () => void): () => void {
    let active: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => {
      clearTimeout(timer);
      active?.abort();
      active = undefined;
    };
    const update = () => {
      if (!this.core.team?.enabled()) {
        stop();
        return;
      }
      if (active !== undefined || this.#status?.enforcement === 'full') return;
      const controller = new AbortController();
      active = controller;
      const { signal } = controller;
      let delay = CONFINEMENT_REFRESH_MS;
      const tick = async () => {
        const before = this.#status;
        await this.refresh(signal);
        if (signal.aborted || this.status()?.enforcement === 'full') return;
        if (!isDeepStrictEqual(before, this.#status)) delay = CONFINEMENT_REFRESH_MS;
        timer = setTimeout(() => void tick(), delay).unref();
        delay = Math.min(delay * 2, CONFINEMENT_MAX_REFRESH_MS);
      };
      const pending = this.#refreshing;
      if (pending === undefined) void tick();
      else
        void pending.then(() => {
          if (!signal.aborted && this.status()?.enforcement !== 'full') return tick();
        });
    };
    const unsubscribe = subscribe(update);
    update();
    return () => {
      unsubscribe();
      stop();
    };
  }

  async confine(
    original: (argv: readonly string[], policy: Policy, signal?: AbortSignal) => Promise<Confined>,
    argv: readonly string[],
    policy: Policy,
    signal?: AbortSignal,
  ): Promise<Confined> {
    const result = memberExecutionPlan(this.core, this.dshHome, policy.sessionId);
    const mode: Mode = policy.mode === 'workspace-write' ? 'workspace-write' : 'read-only';
    if (result.kind === 'refused') throw new SandboxUnavailableError(mode, result.reason);
    const confined = await original(argv, policy, signal);
    if (result.kind === 'unconfined') return confined;
    signal?.throwIfAborted();
    if (this.#status === undefined) {
      const refreshing = this.#refreshInitialStatus(signal);
      if (signal === undefined) await refreshing;
      else {
        let listener: ReturnType<typeof addAbortListener> | undefined;
        const aborted = new Promise<never>((_, reject) => {
          listener = addAbortListener(signal, () => {
            const reason = signal.reason;
            reject(
              reason instanceof Error
                ? reason
                : new Error('Confinement probe wait aborted', { cause: reason }),
            );
          });
        });
        try {
          await Promise.race([refreshing, aborted]);
        } finally {
          listener?.[Symbol.dispose]();
        }
      }
    }
    signal?.throwIfAborted();
    const status = this.#status;
    if (!status?.filesystem) return { ...confined, enforcement: 'partial' };
    return confineMemberCommand(result.plan, argv, policy, status);
  }
}

export function installMemberConfinement(
  ctx: Context,
  confinement: MemberConfinement,
  platform: NodeJS.Platform = process.platform,
): void {
  if (platform !== 'linux') return;
  ctx.inject(['sandbox'], (child) => {
    const sandbox = child.get('sandbox') as unknown as {
      confine(argv: readonly string[], policy: Policy, signal?: AbortSignal): Promise<Confined>;
    };
    const original = sandbox.confine;
    sandbox.confine = function (this: unknown, argv, policy, signal) {
      return confinement.confine((...args) => original.apply(this, args), argv, policy, signal);
    };
    child.effect(
      () => () => {
        sandbox.confine = original;
      },
      'botharness: member Bot execution confinement',
    );
  });
}

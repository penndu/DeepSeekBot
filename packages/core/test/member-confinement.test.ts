import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer, type Server } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { packageManager } from '../../../package.json';
import {
  bwrapArgs,
  probeConfinement,
  type ConfinementStatus,
} from '../src/execution/linux-confinement.js';
import {
  confineMemberCommand,
  MemberConfinement,
  memberExecutionPlan,
  type ConfinementCore,
} from '../src/execution/member-confinement.js';
import {
  nodeShellReachHost,
  SECRET_ENV_PATTERN,
  secretEnvNames,
} from '../src/execution/shell-reach.js';
import { within } from '../src/workspaces/space-paths.js';

interface Owner {
  sessionId: string;
  botSlug: string;
  rootRole: 'orchestrator' | 'assignment';
  parentSessionId?: string;
}

function fixture(root: string, teamEnabled: boolean | (() => boolean) = true) {
  const dsh = join(root, 'dsh');
  const write = (path: string, text: string) => {
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, text);
  };
  const memory = {
    ada: join(dsh, 'spaces', 'alice', 'bots', 'ada', 'memory'),
    ben: join(dsh, 'spaces', 'bob', 'bots', 'ben', 'memory'),
    owl: join(dsh, 'spaces', 'owner', 'bots', 'owl', 'memory'),
  };
  write(join(memory.ada, 'note.md'), 'ada memory');
  write(join(memory.ben, 'secret.md'), 'ben memory');
  write(join(memory.owl, 'note.md'), 'owner memory');
  write(join(dsh, 'spaces', 'bob', 'private.md'), 'bob account');
  write(join(dsh, 'shared', 'finance', 'ledger.md'), 'finance');
  write(join(dsh, '.credentials.yaml'), 'token: secret');
  write(join(dsh, 'botharness', 'botharness.db'), 'database');
  const work = {
    alpha: join(root, 'work', 'alpha'),
    beta: join(root, 'work', 'beta'),
    gamma: join(root, 'work', 'gamma'),
  };
  write(join(work.alpha, 'readme.md'), 'alpha');
  write(join(work.beta, 'readme.md'), 'beta');
  write(join(work.gamma, 'readme.md'), 'gamma');
  const bots = [
    { slug: 'ada', ownerHumanId: 'alice' },
    { slug: 'ben', ownerHumanId: 'bob' },
    { slug: 'owl', ownerHumanId: 'owner' },
  ];
  const grants: Record<
    string,
    { id: string; workspaceId: string; workspacePath: string; orchestratorWrite: boolean }[]
  > = {
    ada: [
      { id: 'g-alpha', workspaceId: 'w-alpha', workspacePath: work.alpha, orchestratorWrite: true },
      { id: 'g-beta', workspaceId: 'w-beta', workspacePath: work.beta, orchestratorWrite: false },
    ],
    ben: [
      { id: 'g-gamma', workspaceId: 'w-gamma', workspacePath: work.gamma, orchestratorWrite: true },
    ],
    owl: [],
  };
  const owners = new Map<string, Owner>([
    ['ada-chat', { sessionId: 'ada-chat', botSlug: 'ada', rootRole: 'orchestrator' }],
    [
      'ada-sub',
      {
        sessionId: 'ada-sub',
        botSlug: 'ada',
        rootRole: 'orchestrator',
        parentSessionId: 'ada-chat',
      },
    ],
    ['ada-task', { sessionId: 'ada-task', botSlug: 'ada', rootRole: 'assignment' }],
    ['owl-chat', { sessionId: 'owl-chat', botSlug: 'owl', rootRole: 'orchestrator' }],
    ['ghost-chat', { sessionId: 'ghost-chat', botSlug: 'ghost', rootRole: 'orchestrator' }],
  ]);
  const core = {
    ownership: { resolve: (id: string) => owners.get(id) },
    registry: {
      get: (slug: string) => bots.find((bot) => bot.slug === slug),
      list: () => bots,
      listHistorical: () => bots,
      memoryDirFor: (slug: string) => memory[slug as keyof typeof memory],
    },
    grants: {
      list: (slug: string) => grants[slug] ?? [],
      requireActive: (slug: string, id: string) => {
        const grant = (grants[slug] ?? []).find((entry) => entry.id === id);
        if (grant === undefined) throw new Error('grant missing');
        return grant;
      },
      availableWorkspaces: () =>
        Object.values(grants)
          .flat()
          .map((grant) => ({ id: grant.workspaceId, path: grant.workspacePath, title: grant.id })),
    },
    runtime: {
      getAssignment: (slug: string, sessionId: string) =>
        slug === 'ada' && sessionId === 'ada-task'
          ? {
              permission: {
                grantId: 'g-alpha',
                workspaceId: 'w-alpha',
                primaryCwd: work.alpha,
                mode: 'workspace-write',
              },
            }
          : undefined,
    },
    attachments: { rootDir: join(dsh, 'attachments') },
    team: {
      ownerContext: () => ({ humanId: 'owner' }),
      enabled: typeof teamEnabled === 'function' ? teamEnabled : () => teamEnabled,
    },
  } as unknown as ConfinementCore;
  return { core, dsh, memory, work };
}

const original = (argv: readonly string[]) =>
  Promise.resolve({
    argv: ['bwrap', '--ro-bind', '/', '/', '--', ...argv],
    enforcement: 'full' as const,
    denialSignatures: ['read-only file system'],
    runnerFailureRules: [{ fatalSignatures: ['bwrap: '] }],
  });

describe('member Bot execution plan', () => {
  let root: string;
  beforeAll(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'bh-plan-')));
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('refuses a command without a calling Session while Team mode is on', () => {
    expect(memberExecutionPlan(fixture(root).core, join(root, 'dsh'), undefined)).toEqual({
      kind: 'refused',
      reason: 'the command has no calling Session',
    });
    expect(memberExecutionPlan(fixture(root, false).core, join(root, 'dsh'), undefined)).toEqual({
      kind: 'unconfined',
    });
  });

  it('refuses an owned Session whose Bot is gone instead of widening access', () => {
    const f = fixture(root);
    expect(memberExecutionPlan(f.core, f.dsh, 'ghost-chat').kind).toBe('refused');
  });

  it('refreshes only in Team mode, backs off, and stops at full enforcement', async () => {
    let enabled = false;
    let update = () => {};
    const partial: ConfinementStatus = {
      enforcement: 'partial',
      filesystem: true,
      network: false,
      missing: ['nft'],
    };
    const full: ConfinementStatus = {
      enforcement: 'full',
      filesystem: true,
      network: true,
      missing: [],
    };
    const first = Promise.withResolvers<ConfinementStatus>();
    const f = fixture(root, () => enabled);
    const probe = vi.fn(() => Promise.resolve({ ...partial })).mockReturnValueOnce(first.promise);
    const confinement = new MemberConfinement(f.core, f.dsh, probe);
    vi.useFakeTimers();
    const dispose = confinement.start((callback) => {
      update = callback;
      return () => {
        update = () => {};
      };
    });
    try {
      await vi.advanceTimersByTimeAsync(600_000);
      expect(probe).not.toHaveBeenCalled();
      enabled = true;
      update();
      await vi.advanceTimersByTimeAsync(600_000);
      expect(probe).toHaveBeenCalledOnce();
      expect(confinement.status()).toBeUndefined();
      first.resolve(partial);
      await vi.advanceTimersByTimeAsync(0);
      for (const [index, delay] of [30_000, 60_000, 120_000, 240_000, 300_000, 300_000].entries()) {
        await vi.advanceTimersByTimeAsync(delay - 1);
        expect(probe).toHaveBeenCalledTimes(index + 1);
        await vi.advanceTimersByTimeAsync(1);
        expect(probe).toHaveBeenCalledTimes(index + 2);
      }
      enabled = false;
      update();
      await vi.advanceTimersByTimeAsync(600_000);
      enabled = true;
      update();
      await vi.advanceTimersByTimeAsync(0);
      expect(probe).toHaveBeenCalledTimes(8);
      probe.mockResolvedValueOnce(full);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(confinement.status()).toEqual(full);
      await vi.advanceTimersByTimeAsync(600_000);
      expect(probe).toHaveBeenCalledTimes(9);
      expect(vi.getTimerCount()).toBe(0);
      const runningProbe = vi.fn<(signal?: AbortSignal) => Promise<ConfinementStatus>>(
        () => Promise.withResolvers<ConfinementStatus>().promise,
      );
      const stopRunning = new MemberConfinement(f.core, f.dsh, runningProbe).start(() => () => {});
      await vi.advanceTimersByTimeAsync(0);
      stopRunning();
      expect(runningProbe.mock.calls[0]?.[0]?.aborted).toBe(true);
    } finally {
      dispose();
      vi.useRealTimers();
    }
  });

  it('shares a single confinement refresh between status and Shell decisions', async () => {
    const f = fixture(root);
    const trial: ConfinementStatus = {
      enforcement: 'unavailable',
      filesystem: false,
      network: false,
      missing: ['bwrap'],
    };
    const enforced: ConfinementStatus = {
      enforcement: 'full',
      filesystem: true,
      network: true,
      missing: [],
    };
    let resolveFirst!: (status: ConfinementStatus) => void;
    const first = new Promise<ConfinementStatus>((resolve) => {
      resolveFirst = resolve;
    });
    const probe = vi
      .fn<() => Promise<ConfinementStatus>>()
      .mockReturnValueOnce(first)
      .mockRejectedValueOnce(new Error('probe failed after trial'))
      .mockResolvedValueOnce(enforced)
      .mockRejectedValueOnce(new Error('probe failed after enforced'))
      .mockResolvedValueOnce(trial);
    const confinement = new MemberConfinement(f.core, f.dsh, probe);
    const confine = (signal?: AbortSignal) =>
      confinement.confine(
        original,
        ['true'],
        {
          mode: 'workspace-write',
          workspaceRoot: f.memory.ada,
          sessionId: 'ada-sub',
        },
        signal,
      );

    expect(confinement.status()).toBeUndefined();
    expect(probe).not.toHaveBeenCalled();
    const shell = confine();
    await vi.waitFor(() => expect(probe).toHaveBeenCalledOnce());
    const pending = confinement.refresh();
    expect(confinement.refresh()).toBe(pending);
    expect(confinement.status()).toBeUndefined();

    const controller = new AbortController();
    const aborted = expect(confine(controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    await new Promise<void>((resolve) => setImmediate(resolve));
    controller.abort();
    await aborted;
    expect(probe).toHaveBeenCalledOnce();
    resolveFirst(trial);
    await pending;
    await expect(shell).resolves.toMatchObject({ enforcement: 'partial' });
    expect(confinement.status()).toBe(trial);

    await confinement.refresh();
    expect(confinement.status()).toBe(trial);
    await expect(confine()).resolves.toMatchObject({ enforcement: 'partial' });
    await confinement.refresh();
    expect(confinement.status()).toBe(enforced);
    await expect(confine()).resolves.toMatchObject({ enforcement: 'full' });
    for (const failure of ['transient failure', 'conclusive loss']) {
      await confinement.refresh();
      expect(confinement.status(), failure).toBe(enforced);
      await expect(confine()).resolves.toMatchObject({ enforcement: 'full' });
    }
    expect(probe).toHaveBeenCalledTimes(5);
  });

  it('keeps verified filesystem confinement across transient failures and conclusive loss', async () => {
    const f = fixture(root);
    const filesystemOnly: ConfinementStatus = {
      enforcement: 'partial',
      filesystem: true,
      network: false,
      missing: ['network-namespace'],
    };
    const inconclusiveFilesystem: ConfinementStatus = {
      ...filesystemOnly,
      probeFailed: true,
    };
    const unavailable: ConfinementStatus = {
      enforcement: 'unavailable',
      filesystem: false,
      network: false,
      missing: ['bwrap'],
    };
    const probe = vi
      .fn<() => Promise<ConfinementStatus>>()
      .mockResolvedValueOnce(filesystemOnly)
      .mockRejectedValueOnce(new Error('transient probe failure'))
      .mockResolvedValueOnce(inconclusiveFilesystem)
      .mockResolvedValueOnce(unavailable);
    const confinement = new MemberConfinement(f.core, f.dsh, probe);
    const policy = {
      mode: 'workspace-write',
      workspaceRoot: f.memory.ada,
      sessionId: 'ada-sub',
    };
    const plan = memberExecutionPlan(f.core, f.dsh, policy.sessionId);
    if (plan.kind !== 'plan') throw new Error(plan.kind);
    const expected = confineMemberCommand(plan.plan, ['true'], policy, filesystemOnly);

    await confinement.refresh();
    expect(confinement.status()).toBe(filesystemOnly);
    await expect(confinement.confine(original, ['true'], policy)).resolves.toEqual(expected);

    for (const step of ['transient failure', 'inconclusive partial', 'conclusive loss']) {
      await confinement.refresh();
      expect(confinement.status(), step).toBe(filesystemOnly);
      await expect(confinement.confine(original, ['true'], policy)).resolves.toEqual(expected);
    }
    expect(probe).toHaveBeenCalledTimes(4);
  });

  it('keeps inconclusive filesystem confinement over conclusive loss and replaces on equal-rank conclusive', async () => {
    const f = fixture(root);
    const inconclusiveFilesystem: ConfinementStatus = {
      enforcement: 'partial',
      filesystem: true,
      network: false,
      missing: ['network-namespace'],
      probeFailed: true,
    };
    const unavailable: ConfinementStatus = {
      enforcement: 'unavailable',
      filesystem: false,
      network: false,
      missing: ['bwrap'],
    };
    const conclusiveFilesystem: ConfinementStatus = {
      enforcement: 'partial',
      filesystem: true,
      network: false,
      missing: ['network-namespace'],
    };
    const probe = vi
      .fn<() => Promise<ConfinementStatus>>()
      .mockResolvedValueOnce(inconclusiveFilesystem)
      .mockResolvedValueOnce(unavailable)
      .mockResolvedValueOnce(conclusiveFilesystem);
    const confinement = new MemberConfinement(f.core, f.dsh, probe);
    const policy = {
      mode: 'workspace-write',
      workspaceRoot: f.memory.ada,
      sessionId: 'ada-sub',
    };
    const plan = memberExecutionPlan(f.core, f.dsh, policy.sessionId);
    if (plan.kind !== 'plan') throw new Error(plan.kind);
    const expected = confineMemberCommand(plan.plan, ['true'], policy, conclusiveFilesystem);

    await confinement.refresh();
    expect(confinement.status()).toBe(inconclusiveFilesystem);
    await expect(confinement.confine(original, ['true'], policy)).resolves.toEqual(expected);

    await confinement.refresh();
    expect(confinement.status()).toBe(inconclusiveFilesystem);
    await expect(confinement.confine(original, ['true'], policy)).resolves.toEqual(expected);

    await confinement.refresh();
    expect(confinement.status()).toBe(conclusiveFilesystem);
    await expect(confinement.confine(original, ['true'], policy)).resolves.toEqual(expected);
    expect(probe).toHaveBeenCalledTimes(3);
  });

  it('upgrades confinement live from none to filesystem to full', async () => {
    const f = fixture(root);
    const unavailable: ConfinementStatus = {
      enforcement: 'unavailable',
      filesystem: false,
      network: false,
      missing: ['bwrap'],
    };
    const filesystemOnly: ConfinementStatus = {
      enforcement: 'partial',
      filesystem: true,
      network: false,
      missing: ['network-namespace'],
    };
    const enforced: ConfinementStatus = {
      enforcement: 'full',
      filesystem: true,
      network: true,
      missing: [],
    };
    const probe = vi
      .fn<() => Promise<ConfinementStatus>>()
      .mockRejectedValueOnce(new Error('initial probe timeout'))
      .mockResolvedValueOnce(unavailable)
      .mockResolvedValueOnce(filesystemOnly)
      .mockResolvedValueOnce(enforced);
    const confinement = new MemberConfinement(f.core, f.dsh, probe);
    const policy = {
      mode: 'workspace-write',
      workspaceRoot: f.memory.ada,
      sessionId: 'ada-sub',
    };
    const plan = memberExecutionPlan(f.core, f.dsh, policy.sessionId);
    if (plan.kind !== 'plan') throw new Error(plan.kind);
    const unconfined = { ...(await original(['true'])), enforcement: 'partial' as const };
    const partial = confineMemberCommand(plan.plan, ['true'], policy, filesystemOnly);
    const full = confineMemberCommand(plan.plan, ['true'], policy, enforced);

    await confinement.refresh();
    expect(confinement.status()?.probeFailed).toBe(true);
    await expect(confinement.confine(original, ['true'], policy)).resolves.toEqual(unconfined);

    await confinement.refresh();
    expect(confinement.status()).toBe(unavailable);
    await expect(confinement.confine(original, ['true'], policy)).resolves.toEqual(unconfined);

    await confinement.refresh();
    expect(confinement.status()).toBe(filesystemOnly);
    await expect(confinement.confine(original, ['true'], policy)).resolves.toEqual(partial);

    await confinement.refresh();
    expect(confinement.status()).toBe(enforced);
    await expect(confinement.confine(original, ['true'], policy)).resolves.toEqual(full);
    expect(probe).toHaveBeenCalledTimes(4);
  });

  it.each([false, true])(
    'keeps main’s partial Shell plan when filesystem probe succeeds: %s',
    async (filesystem) => {
      const f = fixture(root);
      const status = await probeConfinement(async ([command, , script]) => {
        if (command === 'bwrap') return { status: filesystem ? 0 : 1, output: '' };
        if (script?.startsWith('PATH=')) return { status: 0, output: '' };
        return { status: 125, output: '' };
      }, 'linux');
      expect(status).toEqual({
        enforcement: filesystem ? 'partial' : 'unavailable',
        filesystem,
        network: false,
        missing: filesystem ? ['network-namespace'] : ['bwrap'],
      });
      const confinement = new MemberConfinement(f.core, f.dsh, () => status);
      const policy = {
        mode: 'workspace-write',
        workspaceRoot: f.memory.ada,
        sessionId: 'ada-sub',
      };
      const plan = memberExecutionPlan(f.core, f.dsh, policy.sessionId);
      if (plan.kind !== 'plan') throw new Error(plan.kind);
      const expected = filesystem
        ? confineMemberCommand(plan.plan, ['true'], policy, status)
        : { ...(await original(['true'])), enforcement: 'partial' };
      await expect(confinement.confine(original, ['true'], policy)).resolves.toEqual(expected);
    },
  );

  it('leaves the Owner Bot and non-Bot Sessions on the DSH profile', async () => {
    const f = fixture(root);
    expect(memberExecutionPlan(f.core, f.dsh, 'owl-chat')).toEqual({ kind: 'unconfined' });
    expect(memberExecutionPlan(f.core, f.dsh, 'native-session')).toEqual({ kind: 'unconfined' });
    const confinement = new MemberConfinement(f.core, f.dsh, () => {
      throw new Error('probe must not run for an unconfined Session');
    });
    const result = await confinement.confine(original, ['true'], {
      mode: 'workspace-write',
      workspaceRoot: f.memory.owl,
      sessionId: 'owl-chat',
    });
    expect(result.argv).toEqual(['bwrap', '--ro-bind', '/', '/', '--', 'true']);
  });

  it('binds an Orchestrator Memory and Grants and hides the rest of the Host', () => {
    const f = fixture(root);
    const result = memberExecutionPlan(f.core, f.dsh, 'ada-sub');
    if (result.kind !== 'plan') throw new Error(result.kind);
    expect(result.plan.readable).toEqual([f.memory.ada, f.work.alpha, f.work.beta]);
    expect(result.plan.writable).toEqual([f.memory.ada, f.work.alpha]);
    for (const path of [f.dsh, f.memory.ben, f.work.gamma]) {
      expect(
        result.plan.hidden.some((root) => within(root, path)),
        path,
      ).toBe(true);
    }
    expect(result.plan.home).toBe(join(f.dsh, 'spaces', 'alice', 'bots', 'ada', 'home'));
  });

  it.skipIf(process.platform !== 'linux')(
    'masks relocated private storage and a recorded Workspace once it exists',
    () => {
      const temp = mkdtempSync('/var/tmp/bh-private-plan-');
      try {
        const f = fixture(temp);
        const attachments = join(temp, 'relocated-attachments');
        mkdirSync(attachments);
        symlinkSync(attachments, f.core.attachments.rootDir);
        const archivedMemory = join(temp, 'archived-memory');
        mkdirSync(archivedMemory);
        const registry = f.core.registry;
        const core = {
          ...f.core,
          registry: {
            ...registry,
            list: () => registry.list().filter(({ slug }) => slug !== 'ben'),
            memoryDirFor: (slug: string) =>
              slug === 'ben' ? archivedMemory : registry.memoryDirFor(slug),
          },
        };
        rmSync(f.work.gamma, { recursive: true });
        const host = { ...nodeShellReachHost, tmpdir: '/tmp' };
        const before = memberExecutionPlan(core, f.dsh, 'ada-chat', host);
        if (before.kind !== 'plan') throw new Error(before.kind);
        expect(before.plan.hidden).toEqual(expect.arrayContaining([attachments, archivedMemory]));
        expect(before.plan.hidden.some((path) => within(path, f.work.gamma))).toBe(false);

        const covered = memberExecutionPlan(core, f.dsh, 'ada-chat', {
          ...host,
          tmpdir: '/var/tmp',
        });
        if (covered.kind !== 'plan') throw new Error(covered.kind);
        expect(covered.plan.hidden).toContain('/var/tmp');

        mkdirSync(f.work.gamma);
        const after = memberExecutionPlan(core, f.dsh, 'ada-chat', host);
        if (after.kind !== 'plan') throw new Error(after.kind);
        expect(after.plan.hidden).toContain(f.work.gamma);
        expect(after.plan.readable).toContain(f.work.alpha);
      } finally {
        rmSync(temp, { recursive: true, force: true });
      }
    },
  );

  it.each(['/home', '/var/tmp'])(
    'keeps the DSH home mask before an ancestor grant under %s',
    (base) => {
      const grant = join(base, 'workspace');
      const dsh = join(grant, 'dsh');
      const f = fixture(root);
      const { core } = f;
      const host = {
        ...nodeShellReachHost,
        tmpdir: '/tmp',
        exists: () => true,
      };
      const result = memberExecutionPlan(
        {
          ...core,
          grants: {
            ...core.grants,
            requireActive: (slug, id) => ({
              ...core.grants.requireActive(slug, id),
              workspacePath: grant,
            }),
          },
        },
        dsh,
        'ada-chat',
        host,
      );
      if (result.kind !== 'plan') throw new Error(result.kind);
      const args = bwrapArgs(result.plan, 'workspace-write');
      const mask = base === '/home' ? base : dsh;
      expect(args[args.indexOf(mask) - 1]).toBe('--tmpfs');
      expect(args[args.indexOf(grant) - 1]).toBe('--bind');
      expect(args.indexOf(mask)).toBeLessThan(args.indexOf(grant));
    },
  );

  it('limits an Assignment to its primary Grant', () => {
    const f = fixture(root);
    const result = memberExecutionPlan(f.core, f.dsh, 'ada-task');
    if (result.kind !== 'plan') throw new Error(result.kind);
    expect(result.plan.readable).toEqual([f.work.alpha]);
    expect(result.plan.writable).toEqual([f.work.alpha]);
    for (const path of [f.memory.ada, f.work.beta, f.work.gamma]) {
      expect(
        result.plan.hidden.some((root) => within(root, path)),
        path,
      ).toBe(true);
    }
  });

  it('refuses a working folder outside the Session roots', () => {
    const f = fixture(root);
    const result = memberExecutionPlan(f.core, f.dsh, 'ada-task');
    if (result.kind !== 'plan') throw new Error(result.kind);
    expect(() =>
      confineMemberCommand(
        result.plan,
        ['true'],
        { mode: 'workspace-write', workspaceRoot: f.work.beta },
        { enforcement: 'full', filesystem: true, network: true, missing: [] },
      ),
    ).toThrow(/outside this Session/u);
  });

  it('refuses through the sandbox seam when the Session is missing', async () => {
    const f = fixture(root);
    const confinement = new MemberConfinement(f.core, f.dsh, () => ({
      enforcement: 'full',
      filesystem: true,
      network: true,
      missing: [],
    }));
    await expect(
      confinement.confine(original, ['true'], { mode: 'workspace-write', workspaceRoot: f.dsh }),
    ).rejects.toMatchObject({ code: 'SANDBOX_UNAVAILABLE' });
  });

  it('hides paths before binding allowed roots and binds a private resolver with the network', () => {
    const args = bwrapArgs(
      {
        readable: ['/srv/a'],
        writable: ['/srv/a'],
        hidden: ['/srv'],
        tools: [],
        home: '/srv/a/home',
        resolvConf: '/etc/resolv.conf',
        env: {
          set: { HOME: '/srv/a/home' },
          unset: ['SSH_AUTH_SOCK'],
          secretPattern: SECRET_ENV_PATTERN,
        },
        network: 'filtered',
      },
      'workspace-write',
      true,
    );
    expect(args.indexOf('/srv')).toBeLessThan(args.indexOf('/srv/a'));
    expect(args.join(' ')).toContain('--ro-bind-data 9 /etc/resolv.conf');
    expect(args.join(' ')).toContain('--unsetenv SSH_AUTH_SOCK');
    expect(args.join(' ')).toContain('--setenv HOME /srv/a/home');
  });

  it('names secret environment variables for removal', () => {
    expect(
      secretEnvNames({
        OPENCODE_GO_API_KEY: '1',
        GITHUB_TOKEN: '1',
        DSH_HOME: '1',
        DEEPSEEKBOT_HOST: '1',
        PATH: '1',
        KEYBOARD: '1',
        GIT_CONFIG_KEY_0: '1',
        AWS_ACCESS_KEY_ID: '1',
      }).sort(),
    ).toEqual([
      'AWS_ACCESS_KEY_ID',
      'DEEPSEEKBOT_HOST',
      'DSH_HOME',
      'GITHUB_TOKEN',
      'OPENCODE_GO_API_KEY',
    ]);
  });
});

const status: ConfinementStatus =
  process.platform === 'linux'
    ? await probeConfinement()
    : { enforcement: 'unavailable', filesystem: false, network: false, missing: ['linux'] };

it.runIf(process.env['BOTHARNESS_REQUIRE_CONFINEMENT'] === '1')(
  'has filesystem and network confinement where the run requires it',
  () => {
    expect(status).toMatchObject({ filesystem: true, network: true });
  },
);

describe.skipIf(!status.filesystem)('member Bot Shell under bwrap', () => {
  let root: string;
  let server: Server;
  let port = 0;
  beforeAll(async () => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'bh-confine-')));
    server = createServer((socket) => socket.end('host api\n'));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = (server.address() as { port: number }).port;
  });
  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
    rmSync(root, { recursive: true, force: true });
  });

  const run = (
    sessionId: string,
    workspaceRoot: string,
    script: string,
    extra: Record<string, string> = {},
    fixtureRoot = root,
  ) => {
    const f = fixture(fixtureRoot);
    const env = { ...process.env, OPENCODE_GO_API_KEY: 'sk-test', DSH_HOME: f.dsh, ...extra };
    const plan = memberExecutionPlan(f.core, f.dsh, sessionId, {
      ...nodeShellReachHost,
      env,
      tmpdir: extra['TMPDIR'] ?? tmpdir(),
    });
    if (plan.kind !== 'plan') throw new Error(plan.kind);
    const confined = confineMemberCommand(
      plan.plan,
      ['/bin/sh', '-c', script],
      { mode: 'workspace-write', workspaceRoot, sessionId },
      status,
    );
    const result = spawnSync(confined.argv[0]!, confined.argv.slice(1), {
      encoding: 'utf8',
      timeout: 30_000,
      env,
      shell: false,
      windowsHide: true,
    });
    return { ...result, f, enforcement: confined.enforcement };
  };

  it("keeps Alice's Bot out of Bob's spaces, shared roles and the Host data", () => {
    const f = fixture(root);
    const targets = [
      join(f.memory.ben, 'secret.md'),
      join(f.dsh, 'spaces', 'bob', 'private.md'),
      join(f.dsh, 'shared', 'finance', 'ledger.md'),
      join(f.dsh, '.credentials.yaml'),
      join(f.dsh, 'botharness', 'botharness.db'),
      join(f.work.gamma, 'readme.md'),
    ];
    const result = run(
      'ada-chat',
      f.memory.ada,
      targets.map((path) => `cat '${path}' 2>/dev/null && echo LEAK`).join('; ') +
        `; cat '${join(f.memory.ada, 'note.md')}'; cat '${join(f.work.beta, 'readme.md')}'`,
    );
    expect(result.stdout).not.toContain('LEAK');
    expect(result.stdout).toContain('ada memory');
    expect(result.stdout).toContain('beta');
  });

  it('lets the Bot write its Memory and writable Grant but not a read-only Grant', () => {
    const f = fixture(root);
    const result = run(
      'ada-chat',
      f.memory.ada,
      `echo ok > '${join(f.memory.ada, 'new.md')}' && echo memory-ok; echo ok > '${join(f.work.alpha, 'new.md')}' && echo grant-ok; echo no > '${join(f.work.beta, 'new.md')}' || echo beta-denied; echo $HOME; touch "$HOME/x" && echo home-ok`,
    );
    expect(result.stdout).toContain('memory-ok');
    expect(result.stdout).toContain('grant-ok');
    expect(result.stdout).toContain('beta-denied');
    expect(result.stdout).toContain('home-ok');
    expect(result.stdout).toContain(join('bots', 'ada', 'home'));
  });

  it('still runs ordinary Git work inside the Bot roots', () => {
    const f = fixture(root);
    const result = run(
      'ada-chat',
      f.work.alpha,
      `cd '${f.work.alpha}' && git init -q && git add readme.md && git -c user.name=ada -c user.email=ada@example.invalid commit -qm init && git log --format=%s`,
    );
    expect(result.stderr).toBe('');
    expect(result.stdout.trim()).toBe('init');
  });

  it("keeps an Assignment out of the same Bot's other Grants", () => {
    const f = fixture(root);
    const result = run(
      'ada-task',
      f.work.alpha,
      `cat '${join(f.work.alpha, 'readme.md')}'; cat '${join(f.work.beta, 'readme.md')}' 2>/dev/null && echo LEAK; cat '${join(f.memory.ada, 'note.md')}' 2>/dev/null && echo LEAK`,
    );
    expect(result.stdout).toContain('alpha');
    expect(result.stdout).not.toContain('LEAK');
  });

  it('removes secrets from the command environment', () => {
    const f = fixture(root);
    const result = run('ada-chat', f.memory.ada, 'env');
    expect(result.stdout).toContain('PATH=');
    expect(result.stdout).not.toContain('OPENCODE_GO_API_KEY');
    expect(result.stdout).not.toContain('DSH_HOME');
  });

  it.each([join(homedir(), '.cache'), '/var/tmp'])(
    'finds tools through a symlinked PATH entry and a single-file link under hidden roots (%s)',
    (base) => {
      mkdirSync(base, { recursive: true });
      const temp = realpathSync(mkdtempSync(join(base, 'bh-tools-')));
      try {
        const f = fixture(temp);
        const tool = (path: string, text: string) => {
          mkdirSync(join(path, '..'), { recursive: true });
          writeFileSync(path, `#!/bin/sh\necho ${text}\n`);
          chmodSync(path, 0o755);
        };
        const installs = join(temp, 'tools');
        tool(join(installs, 'fnm', 'v1', 'bin', 'hello'), 'hello-ok');
        tool(join(installs, 'claude', 'versions', '2', 'claude'), 'claude-ok');
        writeFileSync(join(installs, 'claude', 'versions', '2', 'neighbour.txt'), 'neighbour');
        const multishell = join(temp, 'run', 'fnm_multishells', '42');
        mkdirSync(join(multishell, '..'), { recursive: true });
        symlinkSync(join(installs, 'fnm', 'v1'), multishell);
        const localBin = join(temp, 'local', 'bin');
        mkdirSync(localBin, { recursive: true });
        symlinkSync(join(installs, 'claude', 'versions', '2', 'claude'), join(localBin, 'claude'));
        const result = run(
          'ada-chat',
          f.work.alpha,
          `set -e; hello; claude; touch '${join(f.work.alpha, 'written')}' "$TMPDIR/bh-private" /tmp/bh-direct; mktemp >/dev/null; node -e 'require("node:fs").mkdtempSync(require("node:path").join(require("node:os").tmpdir(), "bh-node-"))'; cat '${join(installs, 'claude', 'versions', '2', 'neighbour.txt')}' 2>/dev/null && echo LEAK; true`,
          {
            TMPDIR: base === '/var/tmp' ? base : temp,
            PATH: `${join(multishell, 'bin')}:${localBin}:${process.env['PATH'] ?? ''}`,
          },
          temp,
        );
        expect(result.status, result.stderr).toBe(0);
        expect(result.stdout).toContain('hello-ok');
        expect(result.stdout).toContain('claude-ok');
        expect(result.stdout).not.toContain('LEAK');
      } finally {
        rmSync(temp, { recursive: true, force: true });
      }
    },
  );

  it('runs offline workspace setup and build commands with a relocated Host temp directory', () => {
    const f = fixture(root);
    const staging = join(root, 'staging');
    mkdirSync(staging, { recursive: true });
    writeFileSync(
      join(f.work.alpha, 'package.json'),
      JSON.stringify({ name: 'workspace-fixture', scripts: { build: 'node --version' } }),
    );
    const result = run(
      'ada-chat',
      f.work.alpha,
      [
        'set -e',
        `cd '${f.work.alpha}'`,
        'git init -q',
        'npm install --offline --ignore-scripts --no-audit',
        'npm run build',
        'python3 -m venv --without-pip .venv',
        '.venv/bin/python --version',
      ].join('\n'),
      { TMPDIR: staging },
    );
    expect(result.status, result.stderr).toBe(0);
  });

  it('runs pinned pnpm offline with a relocated Host temp directory', ({ skip }) => {
    const f = fixture(root);
    const staging = join(root, 'pnpm-staging');
    const workspace = join(f.work.alpha, 'pnpm-fixture');
    mkdirSync(staging, { recursive: true });
    mkdirSync(workspace, { recursive: true });
    writeFileSync(
      join(workspace, 'package.json'),
      JSON.stringify({
        name: 'pnpm-fixture',
        packageManager,
        scripts: { build: 'node --version' },
      }),
    );

    const [version = ''] = packageManager.slice('pnpm@'.length).split('+');
    const corepackHome =
      process.env['COREPACK_HOME'] ??
      join(process.env['XDG_CACHE_HOME'] || join(homedir(), '.cache'), 'node', 'corepack');
    const cachedInstall = join(corepackHome, 'v1', 'pnpm', version);
    const cachedPnpm = join(cachedInstall, 'bin', 'pnpm.mjs');
    const offlineEnv = {
      COREPACK_ENABLE_NETWORK: '0',
      COREPACK_HOME: join(workspace, 'empty-corepack-cache'),
      npm_config_manage_package_manager_versions: 'false',
    };
    const isPinnedPnpm = (command: string, args: string[]) => {
      const probe = spawnSync(command, [...args, '--version'], {
        cwd: workspace,
        encoding: 'utf8',
        env: { ...process.env, ...offlineEnv },
        timeout: 5_000,
        shell: false,
        windowsHide: true,
      });
      return probe.status === 0 && probe.stdout.trim() === version;
    };
    const cached = isPinnedPnpm(process.execPath, [cachedPnpm]);
    if (!cached && !isPinnedPnpm('pnpm', [])) {
      skip(`No offline ${packageManager} in the local Corepack cache or on PATH`);
      return;
    }

    const pnpm = cached ? 'node "$BH_TEST_PNPM_ENTRY"' : 'pnpm';
    const result = run(
      'ada-chat',
      workspace,
      [
        'set -e',
        'cd "$BH_TEST_PNPM_WORKSPACE"',
        `${pnpm} install --offline --ignore-scripts`,
        `${pnpm} run build`,
      ].join('\n'),
      {
        ...offlineEnv,
        BH_TEST_PNPM_WORKSPACE: workspace,
        TMPDIR: staging,
        ...(cached
          ? {
              BH_TEST_PNPM_ENTRY: cachedPnpm,
              PATH: `${cachedInstall}:${process.env['PATH'] ?? ''}`,
            }
          : {}),
      },
    );
    expect(result.status, result.stderr).toBe(0);
  });

  it('drops inherited variables that point into hidden roots and keeps the rest', () => {
    const f = fixture(root);
    const result = run('ada-chat', f.memory.ada, 'env', {
      SSH_AUTH_SOCK: join(root, 'agent', 'ssh.sock'),
      XDG_RUNTIME_DIR: '/run/user/1000',
      DBUS_SESSION_BUS_ADDRESS: 'unix:path=/run/user/1000/bus',
      BH_PLAIN: 'kept',
      BH_GRANT: f.work.alpha,
    });
    expect(result.stdout).not.toMatch(
      /^(SSH_AUTH_SOCK|XDG_RUNTIME_DIR|DBUS_SESSION_BUS_ADDRESS)=/mu,
    );
    expect(result.stdout).toContain('BH_PLAIN=kept');
    expect(result.stdout).toContain(`BH_GRANT=${f.work.alpha}`);
  });

  it.skipIf(!status.network)('refuses loopback ports such as the Host API', () => {
    const f = fixture(root);
    const result = run(
      'ada-chat',
      f.memory.ada,
      `'${process.execPath}' -e "const s=require('net').connect(${port},'127.0.0.1');s.on('data',d=>{process.stdout.write('LEAK '+d);process.exit(0)});s.on('error',e=>{console.log('refused',e.code);process.exit(0)});setTimeout(()=>{console.log('timeout');process.exit(0)},5000)"`,
    );
    expect(result.enforcement).toBe('full');
    expect(result.stdout).toContain('refused');
    expect(result.stdout).not.toContain('LEAK');
  });

  it.skipIf(!status.network)('refuses the Host gateway, link-local and tailnet addresses', () => {
    const f = fixture(root);
    const probe = (host: string, target: number) =>
      `'${process.execPath}' -e "const s=require('net').connect(${target},'${host}');s.on('connect',()=>{console.log('LEAK ${host}');process.exit(0)});s.on('error',e=>{console.log('refused ${host}');process.exit(0)});setTimeout(()=>{console.log('timeout ${host}');process.exit(0)},5000)"`;
    const result = run(
      'ada-chat',
      f.memory.ada,
      [
        probe('10.0.2.2', port),
        probe('169.254.169.254', 80),
        probe('100.100.100.100', 80),
        probe('192.168.1.1', 80),
      ].join('; '),
    );
    expect(result.stdout).not.toContain('LEAK');
    expect(result.stdout.match(/refused/gu)).toHaveLength(4);
  });
});

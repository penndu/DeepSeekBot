import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ConfinementCore } from '../../src/execution/member-confinement.js';

interface Owner {
  sessionId: string;
  botSlug: string;
  rootRole: 'orchestrator' | 'assignment';
  parentSessionId?: string;
}

export function memberConfinementFixture(
  root: string,
  teamEnabled: boolean | (() => boolean) = true,
) {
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

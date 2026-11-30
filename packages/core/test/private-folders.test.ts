import { mkdirSync, renameSync, symlinkSync, realpathSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createBridgeMethodsForHumans } from '../src/bridge/methods.js';
import { OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { alice, bob, cores, fixture } from './team-spaces-fixtures.js';
import { createTempRoot } from './helpers.js';

describe('Host private folders', () => {
  it('keeps the display path and treats aliases as the same folder', () => {
    const { core } = fixture();
    const root = createTempRoot();
    const target = join(root, 'private');
    const alias = join(root, 'alias');
    mkdirSync(target);
    symlinkSync(target, alias, 'dir');
    expect(core.privateFolders.list(owner).folders).toEqual([]);
    expect(core.privateFolders.add(owner, alias).folders).toEqual([
      { path: alias, realPath: realpathSync.native(target) },
    ]);
    expect(core.privateFolders.add(owner, target).folders).toHaveLength(1);
    expect(() => core.privateFolders.list(alice)).toThrow('Only the Host Owner');
    expect(() => core.privateFolders.list({ ...owner, caller: 'bot' })).toThrow(
      'Only the Host Owner',
    );
    expect(core.privateFolders.remove(owner, target).folders).toEqual([]);
  });

  it('checks the current target of a stored path', () => {
    const { core } = fixture();
    const root = createTempRoot();
    const target = join(root, 'private');
    const moved = join(root, 'moved');
    mkdirSync(target);
    core.privateFolders.add(owner, target);
    renameSync(target, moved);
    symlinkSync(moved, target, 'dir');
    expect(() => core.privateFolders.assertWorkspace(moved, alice)).toThrow('private folder');
    expect(core.privateFolders.assertWorkspace(moved, owner)).toBe(true);
  });
});

describe('private folder conflicts', () => {
  it('refuses paths used by the Host, Node, member Shell tools and Sessions', () => {
    const { core, home } = fixture();
    const root = createTempRoot();
    const tools = join(root, 'bin');
    mkdirSync(tools);
    const originalPath = process.env['PATH'];
    process.env['PATH'] = [tools, originalPath].join(delimiter);
    try {
      const add = (path: string, roots?: string[]) => core.privateFolders.add(owner, path, roots);
      expect(() => add(join(root, 'absent'))).toThrow(
        expect.objectContaining({ code: 'private-folder-not-directory' }),
      );
      expect(() => add(home)).toThrow(
        expect.objectContaining({ code: 'private-folder-host-data' }),
      );
      if (process.platform === 'linux')
        expect(() => add('/usr')).toThrow(
          expect.objectContaining({ code: 'private-folder-system' }),
        );
      const nodeBin = dirname(realpathSync.native(process.execPath));
      if (process.platform === 'linux' && !nodeBin.startsWith('/usr/'))
        expect(() => add(nodeBin)).toThrow(
          expect.objectContaining({ code: 'private-folder-node' }),
        );
      expect(() => add(tools)).toThrow(expect.objectContaining({ code: 'private-folder-tool' }));
      const session = join(root, 'session');
      mkdirSync(session);
      expect(() => add(session, [session])).toThrow(
        expect.objectContaining({ code: 'private-folder-session-root' }),
      );
      expect(core.privateFolders.list(owner).folders).toEqual([]);
    } finally {
      if (originalPath === undefined) delete process.env['PATH'];
      else process.env['PATH'] = originalPath;
    }
  });

  it('rejects active grants and grants overlapping an existing private folder only for the Owner', async () => {
    const f = fixture();
    const bot = f.createBot();
    const parent = realpathSync.native(createTempRoot());
    const child = join(parent, 'child');
    mkdirSync(child);
    const id = f.workspace(child);
    const ownerBot = f.createBot(owner);
    const grant = await f.core.grants.create(ownerBot.slug, id, undefined, owner);
    expect(() => f.core.privateFolders.add(owner, parent)).toThrow(
      expect.objectContaining({ code: 'private-folder-granted' }),
    );
    f.core.grants.revoke(ownerBot.slug, grant.id);
    f.core.privateFolders.add(owner, parent);
    expect(() => f.core.privateFolders.add(owner, child)).toThrow(
      expect.objectContaining({ code: 'private-folder-overlap' }),
    );

    const manager = f.core.team.roles.create(owner, 'Space manager', ['workspaces.manageShared']);
    f.core.team.roles.set(owner, alice.humanId, [manager.role.roleId]);
    for (const actor of [alice, bob, { ...owner, caller: 'bot' } as const]) {
      await expect(f.core.grants.create(ownerBot.slug, id, undefined, actor)).rejects.toMatchObject(
        {
          code: 'private-folder-owner-required',
        },
      );
      await expect(
        f.core.grants.prepareWrite?.(ownerBot.slug, id, () => {}, actor),
      ).rejects.toMatchObject({
        code: 'private-folder-owner-required',
      });
    }
    const created = await f.core.grants.create(ownerBot.slug, id, undefined, owner);
    expect(created.overridesPrivateFolder).toBe(true);
    expect(
      f.core.grants.requireActive(ownerBot.slug, created.id).overridesPrivateFolder,
    ).toBeUndefined();
    expect(() =>
      f.core.grants.setOrchestratorWrite(ownerBot.slug, created.id, true, alice),
    ).toThrow(expect.objectContaining({ code: 'private-folder-owner-required' }));
    await expect(f.core.grants.create(bot.slug, id, undefined, owner)).rejects.toMatchObject({
      code: 'grant-protected-path',
    });
  });

  it('retains entries when the operational database is reopened', async () => {
    const f = fixture();
    const path = createTempRoot();
    const expected = f.core.privateFolders.add(owner, path);
    await f.core.contentPurge.memberSettled();
    f.core.schedules.close();
    f.core.externalMessaging.close();
    await f.core.runtime.close();
    f.core.operationalDatabase.close();
    cores.splice(cores.indexOf(f.core), 1);
    const reopened = fixture(f.home);
    expect(reopened.core.privateFolders.list(owner)).toEqual(expected);
  });
});

describe('private folders at the Workspace boundary', () => {
  it('rechecks Bot CLI approval at the RPC while a ticket is live', async () => {
    const f = fixture();
    const bot = f.createBot(owner);
    const folder = realpathSync.native(createTempRoot());
    const workspaceId = f.workspace(folder);
    const call = () => f.bridge(owner).grantCreate({ slug: bot.slug, workspaceId });
    const invoke = (reviewed: boolean, action: () => void = () => {}) =>
      f.core.privateFolders.withBrokerTicket(
        {
          humanId: owner.humanId,
          method: 'grantCreate',
          reviewed,
          guard() {},
        },
        async (ticket) => {
          action();
          const result = await f.core.privateFolders.invokeBroker(
            owner,
            ticket,
            'grantCreate',
            call,
          );
          expect(() =>
            f.core.privateFolders.invokeBroker(owner, ticket, 'grantCreate', call),
          ).toThrow(expect.objectContaining({ code: 'private-folder-approval-required' }));
          return result;
        },
      );
    expect(await invoke(false, () => f.core.privateFolders.add(owner, folder))).toMatchObject({
      ok: false,
      error: { code: 'private-folder-approval-required' },
    });
    expect(await invoke(true)).toMatchObject({
      ok: true,
      value: { grant: { overridesPrivateFolder: true } },
    });
  });

  it('refuses member folder creation before registration and allows the Owner', async () => {
    const f = fixture();
    const role = f.core.team.roles.create(owner, 'Folder creator', ['workspaces.createFolder']);
    f.core.team.roles.set(owner, alice.humanId, [role.role.roleId]);
    const parent = realpathSync.native(createTempRoot());
    f.core.privateFolders.add(owner, parent);
    const registerWorkspace = vi.fn(async (path: string) => ({
      id: path,
      path,
      title: 'Workspace',
    }));
    const bridge = createBridgeMethodsForHumans({ ...f.core, registerWorkspace });
    const payload = { parent, name: 'work' };
    expect(await bridge(alice).folderCreate(payload)).toMatchObject({
      ok: false,
      error: { code: 'private-folder-owner-required' },
    });
    expect(registerWorkspace).not.toHaveBeenCalled();
    expect(await bridge(owner).folderCreate(payload)).toMatchObject({
      ok: true,
      value: { overridesPrivateFolder: true },
    });
    expect(registerWorkspace).toHaveBeenCalledExactlyOnceWith(join(parent, 'work'), owner);
  });

  it('refuses shared space creation for a manager after a saved directory changes', async () => {
    const f = fixture();
    const role = f.core.team.roles.create(owner, 'Space manager', ['workspaces.manageShared']);
    f.core.team.roles.set(owner, alice.humanId, [role.role.roleId]);
    const root = createTempRoot();
    const folder = join(root, 'private');
    const shared = join(f.home, 'shared');
    mkdirSync(folder);
    mkdirSync(shared, { recursive: true });
    f.core.privateFolders.add(owner, folder);
    renameSync(folder, join(root, 'original'));
    symlinkSync(shared, folder, 'dir');
    const payload = { name: 'Shared Workspace', audience: { kind: 'everyone' } };
    expect(await f.bridge(alice).spaceCreate(payload)).toMatchObject({
      ok: false,
      error: { code: 'private-folder-owner-required' },
    });
    expect(await f.bridge(owner).spaceCreate(payload)).toMatchObject({
      ok: true,
      value: { overridesPrivateFolder: true },
    });
  });

  it('returns the override when the Owner approves a Grant request', async () => {
    const f = fixture();
    const { slug } = f.createBot(owner);
    const folder = realpathSync.native(createTempRoot());
    const workspaceId = f.workspace(folder);
    f.core.privateFolders.add(owner, folder);
    const channel = f.core.channels.getOrCreateDm(owner, slug)!;
    const requestMessageId = 'private-folder-request';
    await f.core.channels.appendMessage(owner, channel.id, {
      id: requestMessageId,
      at: new Date().toISOString(),
      author: { kind: 'bot', slug },
      body: 'Please grant this folder.',
      grantRequest: true,
    });
    const payload = {
      slug,
      channelId: channel.id,
      requestMessageId,
      workspaceId,
      acknowledgeReadWrite: true,
    };
    expect(await f.bridge(owner).grantRequestApprove(payload)).toMatchObject({
      ok: true,
      value: { grant: { overridesPrivateFolder: true, orchestratorWrite: true } },
    });
  });
});

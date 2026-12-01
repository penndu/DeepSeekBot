import { mkdirSync, renameSync, symlinkSync, realpathSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { ToolDefinition } from '@deepseek-ai/dsh-tools';
import { memberExecutionPlan } from '../src/execution/member-confinement.js';
import { createBridgeMethodsForHumans } from '../src/bridge/methods.js';
import { createWorkspacesBridgeMethods } from '../src/features/workspaces/methods.js';
import { registerWorkspaceTools } from '../src/features/workspaces/tools.js';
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

  it('removes only an exact stored path and ignores other aliases', () => {
    const { core } = fixture();
    const target = realpathSync.native(createTempRoot());
    const alias = join(createTempRoot(), 'alias');
    symlinkSync(target, alias, 'dir');
    core.privateFolders.add(owner, target);
    expect(core.privateFolders.remove(owner, alias).folders).toHaveLength(1);
    expect(core.privateFolders.remove(owner, target).folders).toEqual([]);
  });

  it('reports a replaced path that conflicts with the Host and omits its mask', () => {
    const { core, home, createBot } = fixture();
    const bot = createBot();
    const root = createTempRoot();
    const folder = join(root, 'private');
    mkdirSync(folder);
    core.privateFolders.add(owner, folder);
    renameSync(folder, join(root, 'moved'));
    symlinkSync(home, folder, 'dir');
    core.ownership.claim({
      sessionId: 'drift-session',
      botSlug: bot.slug,
      rootRole: 'orchestrator',
      at: new Date().toISOString(),
    });
    expect(memberExecutionPlan(core, home, 'drift-session').kind).toBe('plan');
    expect(core.privateFolders.planPaths()).toEqual([]);
    expect(core.privateFolders.list(owner).folders).toMatchObject([
      { path: folder, conflict: { code: 'private-folder-host-data', details: { path: home } } },
    ]);
  });

  it('checks only live member Session roots', () => {
    const root = realpathSync.native(createTempRoot());
    const live = { sessionId: 'live', cwd: root };
    let active = [live];
    const { core, createBot } = fixture(undefined, () => active);
    core.ownership.claim({
      sessionId: live.sessionId,
      botSlug: createBot().slug,
      rootRole: 'orchestrator',
      cwdReference: root,
      at: new Date().toISOString(),
    });
    expect(() => core.privateFolders.add(owner, root)).toThrow(
      expect.objectContaining({
        code: 'private-folder-session-root',
        details: { path: root, sessionId: 'live' },
      }),
    );
    active = [];
    expect(core.privateFolders.add(owner, root).folders).toHaveLength(1);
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
      const add = (path: string) => core.privateFolders.add(owner, path);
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
    expect(f.core.privateFolders.add(owner, parent).folders).toHaveLength(1);
    f.core.privateFolders.remove(owner, parent);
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
    expect(created.overridesPrivateFolder).toBeUndefined();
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
          reviewed,
          guard() {},
        },
        async (ticket) => {
          action();
          const result = await f.core.privateFolders.invokeBroker(owner, ticket, call);
          expect(
            f.core.privateFolders.invokeBroker(owner, ticket, () =>
              f.bridge(owner).privateFoldersList(),
            ),
          ).toMatchObject({ ok: false, error: { code: 'private-folder-owner-required' } });
          if (!reviewed) {
            expect(
              f.core.privateFolders.invokeBroker(owner, ticket, () =>
                f.bridge(owner).privateFolderRemove({ path: folder }),
              ),
            ).toMatchObject({ ok: false, error: { code: 'private-folder-approval-required' } });
          }
          return result;
        },
      );
    expect(await invoke(false, () => f.core.privateFolders.add(owner, folder))).toMatchObject({
      ok: false,
      error: { code: 'private-folder-approval-required' },
    });
    expect(await invoke(true)).toMatchObject({
      ok: true,
      value: { grant: { workspaceId } },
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
      error: { code: 'folder-create/outside-grant' },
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
      value: { grant: { orchestratorWrite: true } },
    });
  });

  it('returns Owner-only conflict details across all seven refusal codes and list conflicts', async () => {
    const root = realpathSync.native(createTempRoot());
    const sessionDir = join(root, 'session');
    const existingDir = join(root, 'existing');
    const childDir = join(existingDir, 'child');
    const grantedDir = join(root, 'granted');
    const toolsDir = join(root, 'bin');
    const driftDir = join(root, 'drift');
    for (const dir of [sessionDir, existingDir, childDir, grantedDir, toolsDir, driftDir])
      mkdirSync(dir, { recursive: true });
    let active: { sessionId: string; cwd: string }[] = [{ sessionId: 'sess-9', cwd: sessionDir }];
    const f = fixture(undefined, () => active);
    const memberBot = f.createBot(alice, 'alice-conflict');
    f.db.transaction((db) =>
      db
        .prepare(
          'INSERT INTO workspace_grants (id, bot_slug, workspace_id, workspace_path, workspace_title, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(
          'grant-conflict',
          memberBot.slug,
          'ws-conflict',
          grantedDir,
          'Granted',
          '2026-11-30T00:00:00Z',
        ),
    );
    f.core.ownership.claim({
      sessionId: 'sess-9',
      botSlug: memberBot.slug,
      rootRole: 'orchestrator',
      cwdReference: sessionDir,
      at: new Date().toISOString(),
    });

    const ownerBridge = f.bridge(owner);
    expect(await ownerBridge.privateFolderAdd({ path: existingDir })).toMatchObject({ ok: true });
    expect(await ownerBridge.privateFolderAdd({ path: childDir })).toMatchObject({
      ok: false,
      error: { code: 'private-folder-overlap', details: { path: existingDir } },
    });
    expect(await ownerBridge.privateFolderAdd({ path: grantedDir })).toMatchObject({
      ok: false,
      error: {
        code: 'private-folder-granted',
        details: { path: grantedDir, botSlug: memberBot.slug },
      },
    });
    expect(await ownerBridge.privateFolderAdd({ path: sessionDir })).toMatchObject({
      ok: false,
      error: {
        code: 'private-folder-session-root',
        details: { path: sessionDir, sessionId: 'sess-9' },
      },
    });
    active = [];
    expect(await ownerBridge.privateFolderAdd({ path: f.home })).toMatchObject({
      ok: false,
      error: { code: 'private-folder-host-data', details: { path: f.home } },
    });
    if (process.platform === 'linux') {
      expect(await ownerBridge.privateFolderAdd({ path: '/usr' })).toMatchObject({
        ok: false,
        error: { code: 'private-folder-system', details: { path: '/usr' } },
      });
    }
    const nodeExec = realpathSync.native(process.execPath);
    const nodeBin = dirname(nodeExec);
    const nodeRoot = dirname(nodeBin);
    if (process.platform === 'linux' && !nodeBin.startsWith('/usr/')) {
      expect(await ownerBridge.privateFolderAdd({ path: nodeBin })).toMatchObject({
        ok: false,
        error: { code: 'private-folder-node', details: { path: nodeRoot } },
      });
    }
    const originalPath = process.env['PATH'];
    process.env['PATH'] = [toolsDir, originalPath].join(delimiter);
    try {
      expect(await ownerBridge.privateFolderAdd({ path: toolsDir })).toMatchObject({
        ok: false,
        error: { code: 'private-folder-tool', details: { path: toolsDir } },
      });
    } finally {
      if (originalPath === undefined) delete process.env['PATH'];
      else process.env['PATH'] = originalPath;
    }
    const notDir = await ownerBridge.privateFolderAdd({ path: join(root, 'missing') });
    expect(notDir).toMatchObject({ ok: false, error: { code: 'private-folder-not-directory' } });
    if (!notDir.ok) expect(notDir.error.details).toBeUndefined();

    expect(await ownerBridge.privateFolderAdd({ path: driftDir })).toMatchObject({ ok: true });
    renameSync(driftDir, join(root, 'drift-moved'));
    symlinkSync(f.home, driftDir, 'dir');
    const listed = ownerBridge.privateFoldersList();
    expect(listed.ok).toBe(true);
    if (listed.ok) {
      expect(listed.value.folders.find((entry) => entry.path === driftDir)).toMatchObject({
        path: driftDir,
        conflict: { code: 'private-folder-host-data', details: { path: f.home } },
      });
    }
  });

  it('never reveals private folder paths or details to register, create, link, member grant, or Bot callers', async () => {
    const f = fixture();
    const role = f.core.team.roles.create(owner, 'Workspace roles', [
      'workspaces.createFolder',
      'workspaces.manageShared',
    ]);
    f.core.team.roles.set(owner, alice.humanId, [role.role.roleId]);
    const memberBot = f.createBot(alice, 'alice-leak');
    const secretRoot = realpathSync.native(createTempRoot('secret-vault-'));
    const secretName = join(secretRoot, 'vault-alpha');
    mkdirSync(secretName);
    const aliceFiles = join(f.home, 'spaces', alice.humanId, 'files');
    const aliceWork = join(aliceFiles, 'work');
    mkdirSync(aliceWork, { recursive: true });
    const sharedDir = join(f.home, 'shared');
    mkdirSync(sharedDir, { recursive: true });

    const vaultForSpace = join(secretRoot, 'vault-space');
    mkdirSync(vaultForSpace);
    f.core.privateFolders.add(owner, secretName);
    f.core.privateFolders.add(owner, vaultForSpace);
    renameSync(vaultForSpace, join(secretRoot, 'vault-space-orig'));
    symlinkSync(aliceFiles, vaultForSpace, 'dir');

    const vaultForShared = join(secretRoot, 'vault-shared');
    mkdirSync(vaultForShared);
    f.core.privateFolders.add(owner, vaultForShared);
    renameSync(vaultForShared, join(secretRoot, 'vault-shared-orig'));
    symlinkSync(sharedDir, vaultForShared, 'dir');

    const linkInAlice = join(aliceFiles, 'shortcut');
    symlinkSync(aliceWork, linkInAlice, 'dir');
    const linkToSecret = join(aliceFiles, 'secret-shortcut');
    symlinkSync(secretName, linkToSecret, 'dir');

    const registerWorkspace = vi.fn(async (path: string) => ({
      id: path,
      path,
      title: 'Workspace',
    }));
    const bridge = createBridgeMethodsForHumans({ ...f.core, registerWorkspace });

    const assertNoLeak = (result: unknown) => {
      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain(secretName);
      expect(serialized).not.toContain(vaultForSpace);
      expect(serialized).not.toContain(vaultForShared);
      expect(serialized).not.toContain('vault-alpha');
      expect(serialized).not.toContain('vault-space');
      expect(serialized).not.toContain('vault-shared');
      if (typeof result === 'object' && result !== null && 'error' in result) {
        const error = (result as { error: { details?: unknown } }).error;
        expect(error.details).toBeUndefined();
      }
    };

    try {
      f.core.privateFolders.assertWorkspace(secretName, alice);
      expect.unreachable();
    } catch (error) {
      expect(error).toMatchObject({ code: 'private-folder-owner-required' });
      expect((error as { details?: unknown }).details).toBeUndefined();
      expect(String(error)).not.toContain(secretName);
    }

    const createFolderRefusal = await bridge(alice).folderCreate({
      parent: aliceFiles,
      name: 'sub',
    });
    expect(createFolderRefusal).toMatchObject({
      ok: false,
      error: { code: 'private-folder-owner-required' },
    });
    assertNoLeak(createFolderRefusal);

    const createSpaceRefusal = await bridge(alice).spaceCreate({
      name: 'Team Space',
      audience: { kind: 'everyone' },
    });
    expect(createSpaceRefusal).toMatchObject({
      ok: false,
      error: { code: 'private-folder-owner-required' },
    });
    assertNoLeak(createSpaceRefusal);

    const linkFolderRefusal = await bridge(alice).folderCreate({
      parent: linkToSecret,
      name: 'child',
    });
    expect(linkFolderRefusal.ok).toBe(false);
    assertNoLeak(linkFolderRefusal);

    const linkInsideSpaceFolderRefusal = await bridge(alice).folderCreate({
      parent: linkInAlice,
      name: 'child',
    });
    expect(linkInsideSpaceFolderRefusal).toMatchObject({
      ok: false,
      error: { code: 'private-folder-owner-required' },
    });
    assertNoLeak(linkInsideSpaceFolderRefusal);

    const aliceSpaceGrant = await bridge(alice).grantCreate({
      slug: memberBot.slug,
      workspaceId: 'spaces/' + alice.humanId,
    });
    expect(aliceSpaceGrant).toMatchObject({
      ok: false,
      error: { code: 'private-folder-owner-required' },
    });
    assertNoLeak(aliceSpaceGrant);

    const linkWsId = f.workspace(linkInAlice);
    const linkGrantRefusal = await bridge(alice).grantCreate({
      slug: memberBot.slug,
      workspaceId: linkWsId,
    });
    expect(linkGrantRefusal).toMatchObject({
      ok: false,
      error: { code: 'private-folder-owner-required' },
    });
    assertNoLeak(linkGrantRefusal);

    const botOwner = { ...owner, caller: 'bot' as const };
    const botMethods = createWorkspacesBridgeMethods(botOwner, f.core);
    for (const result of [
      botMethods.privateFoldersList(),
      await botMethods.privateFolderAdd({ path: join(secretName, 'nested') }),
      botMethods.privateFolderRemove({ path: secretName }),
      bridge(alice).privateFoldersList(),
      await bridge(alice).privateFolderAdd({ path: join(secretName, 'nested') }),
      bridge(alice).privateFolderRemove({ path: secretName }),
    ]) {
      expect(result.ok).toBe(false);
      assertNoLeak(result);
    }

    const nestedSecret = join(secretName, 'nested');
    mkdirSync(nestedSecret);
    const brokeredOverlap = await f.core.privateFolders.withBrokerTicket(
      { humanId: owner.humanId, reviewed: true, guard() {} },
      (ticket) =>
        f.core.privateFolders.invokeBroker(owner, ticket, () =>
          bridge(owner).privateFolderAdd({ path: nestedSecret }),
        ),
    );
    expect(brokeredOverlap).toMatchObject({
      ok: false,
      error: { code: 'private-folder-overlap' },
    });
    assertNoLeak(brokeredOverlap);

    const brokeredRegister = await f.core.privateFolders.withBrokerTicket(
      { humanId: owner.humanId, reviewed: false, guard() {} },
      async (ticket) =>
        bridge(owner).invokeWorkspaceCli({ ticket }, (checkPath) => {
          checkPath(secretName);
          return { ok: true };
        }),
    );
    expect(brokeredRegister).toMatchObject({
      ok: false,
      error: { code: 'private-folder-approval-required' },
    });
    assertNoLeak(brokeredRegister);
  });

  it('annotates overridesPrivateFolder on grant rows for the direct Owner only', async () => {
    const f = fixture();
    const memberBot = f.createBot(alice, 'alice-confined');
    const ownerBot = f.createBot(owner, 'owner-unconfined');
    const shared = f.core.spaces.create(owner, 'Shared Team', { kind: 'everyone' });
    const sharedFiles = join(f.core.spaces.path(shared.spaceId), 'files');
    const plain = f.core.spaces.create(owner, 'Plain Team', { kind: 'everyone' });

    const activeOverlap = await f.core.grants.create(
      memberBot.slug,
      shared.spaceId,
      undefined,
      owner,
    );
    const activePlain = await f.core.grants.create(memberBot.slug, plain.spaceId, undefined, owner);
    const revokedOverlap = await f.core.grants.create(
      memberBot.slug,
      shared.spaceId,
      undefined,
      owner,
    );
    f.core.grants.revoke(memberBot.slug, revokedOverlap.id);
    const regrantedOverlap = await f.core.grants.create(
      memberBot.slug,
      shared.spaceId,
      undefined,
      owner,
    );
    const ownerGrant = await f.core.grants.create(ownerBot.slug, shared.spaceId, undefined, owner);
    expect(activeOverlap.id).toBeTruthy();

    const privRoot = realpathSync.native(createTempRoot('priv-override-'));
    const privAlias = join(privRoot, 'alias');
    mkdirSync(privAlias);
    f.core.privateFolders.add(owner, privAlias);
    renameSync(privAlias, join(privRoot, 'orig'));
    symlinkSync(sharedFiles, privAlias, 'dir');

    const group = f.core.channels.createGroup(owner, {
      name: 'Team Group',
      members: [memberBot.slug],
      humanIds: [alice.humanId],
    });

    f.core.team.bindConfinement(() => ({
      enforcement: 'full',
      filesystem: true,
      network: true,
      missing: [],
    }));

    const ownerMethods = createWorkspacesBridgeMethods(owner, f.core);
    const ownerRead = ownerMethods.grants({ slug: memberBot.slug });
    expect(ownerRead.ok).toBe(true);
    if (ownerRead.ok) {
      const activeRow = ownerRead.value.grants.find((g) => g.id === regrantedOverlap.id);
      const plainRow = ownerRead.value.grants.find((g) => g.id === activePlain.id);
      const revokedRow = ownerRead.value.grants.find((g) => g.id === revokedOverlap.id);
      if (process.platform === 'linux') {
        expect(activeRow?.overridesPrivateFolder).toBe(true);
      } else {
        expect(activeRow?.overridesPrivateFolder).toBeUndefined();
      }
      expect(plainRow?.overridesPrivateFolder).toBeUndefined();
      expect(revokedRow?.overridesPrivateFolder).toBeUndefined();
    }

    const ownerScoped = ownerMethods.grants({
      slug: memberBot.slug,
      scope: { channelId: group.id, path: sharedFiles },
    });
    expect(ownerScoped.ok).toBe(true);
    if (ownerScoped.ok && process.platform === 'linux') {
      expect(ownerScoped.value.grants[0]?.overridesPrivateFolder).toBe(true);
    }

    const ownerBotRead = f.bridge(owner).grants({ slug: ownerBot.slug });
    expect(ownerBotRead.ok).toBe(true);
    if (ownerBotRead.ok) {
      expect(
        ownerBotRead.value.grants.find((g) => g.id === ownerGrant.id)?.overridesPrivateFolder,
      ).toBeUndefined();
    }

    const memberRead = f.bridge(alice).grants({ slug: memberBot.slug });
    expect(memberRead.ok).toBe(true);
    if (memberRead.ok) {
      for (const grant of memberRead.value.grants)
        expect(grant.overridesPrivateFolder).toBeUndefined();
    }
    const memberScoped = f.bridge(alice).grants({
      slug: memberBot.slug,
      scope: { channelId: group.id, path: sharedFiles },
    });
    expect(memberScoped.ok).toBe(true);
    if (memberScoped.ok) {
      for (const grant of memberScoped.value.grants)
        expect(grant.overridesPrivateFolder).toBeUndefined();
    }

    const botCallerRead = createWorkspacesBridgeMethods({ ...owner, caller: 'bot' }, f.core).grants(
      { slug: memberBot.slug },
    );
    expect(botCallerRead.ok).toBe(true);
    if (botCallerRead.ok) {
      for (const grant of botCallerRead.value.grants)
        expect(grant.overridesPrivateFolder).toBeUndefined();
    }

    const brokeredRead = await f.core.privateFolders.withBrokerTicket(
      { humanId: owner.humanId, reviewed: true, guard() {} },
      async (ticket) =>
        f.core.privateFolders.invokeBroker(owner, ticket, () =>
          ownerMethods.grants({ slug: memberBot.slug }),
        ),
    );
    expect(brokeredRead.ok).toBe(true);
    if (brokeredRead.ok) {
      for (const grant of brokeredRead.value.grants)
        expect(grant.overridesPrivateFolder).toBeUndefined();
    }

    const tools: ToolDefinition[] = [];
    registerWorkspaceTools(
      {
        currentRun: () =>
          ({
            assignments: { grants: () => f.core.grants.list(memberBot.slug) },
            channels: { requestGrant: async () => ({ id: 'm' }) },
          }) as never,
      },
      (tool) => tools.push(tool),
    );
    const listTool = tools.find((tool) => tool.name === 'list_workspace_grants')!;
    const toolOutput = JSON.parse(String(await listTool.execute({}, {} as never))) as {
      overridesPrivateFolder?: unknown;
    }[];
    expect(toolOutput.length).toBeGreaterThan(0);
    for (const grant of toolOutput) expect(grant.overridesPrivateFolder).toBeUndefined();

    f.core.team.bindConfinement(() => ({
      enforcement: 'unavailable',
      filesystem: false,
      network: false,
      missing: ['bwrap'],
    }));
    const unconfinedRead = ownerMethods.grants({ slug: memberBot.slug });
    expect(unconfinedRead.ok).toBe(true);
    if (unconfinedRead.ok) {
      for (const grant of unconfinedRead.value.grants)
        expect(grant.overridesPrivateFolder).toBeUndefined();
    }
  });
});

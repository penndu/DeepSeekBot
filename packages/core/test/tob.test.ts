import { OWNER_HUMAN_CONTEXT, humanContext } from '../src/humans/context.js';
import { DEEPSEEKBOT_RECIPE } from '../src/onboarding/service.js';
import { describe, expect, it, vi } from 'vitest';
import { attachOperationalModule } from '../src/database/owner.js';
import type { DshWorkspace } from '../src/workspaces/grants.js';
import { createCore } from '../src/plugin.js';
import { createBridgeMethods } from '../src/bridge/methods.js';
import { createTempRoot } from './helpers.js';
import type { TobSettingsProvider } from '../src/tob/service.js';
import type { OrchestratorAgentRun } from '../src/runtime/bot-runtime.js';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

function settings() {
  let value = 8,
    revision = 0;
  const provider: TobSettingsProvider = {
    describe: () => [
      { ns: 'botharness-client', value: { assignmentConcurrencyLimit: value }, revision },
    ],
    async update(_ns, patch, expected) {
      if (revision !== expected)
        throw Object.assign(new Error('conflict'), { code: 'SETTINGS_CONFLICT' });
      value = (patch as { assignmentConcurrencyLimit: number }).assignmentConcurrencyLimit;
      revision++;
    },
  };
  return provider;
}
function fixture(
  run: (input: OrchestratorAgentRun) => Promise<void> = async () => {},
  extra: Partial<Parameters<typeof createCore>[0]> = {},
  steerOrchestrator?: () => boolean,
) {
  const native = settings();
  const home = createTempRoot('tob-');
  const make = () =>
    createCore({
      ...extra,
      dshHome: home,
      tobSettings: () => native,
      agents: {
        runOrchestrator: run,
        ...(steerOrchestrator ? { steerOrchestrator } : {}),
        async runAssignment() {},
        requestAssignment() {
          throw new Error('unexpected');
        },
        async close() {},
      },
    });
  const core = make();
  return {
    core,
    native,
    make,
    async close() {
      await core.runtime.close();
      core.operationalDatabase.close();
    },
  };
}
describe('Tob canonical identity and settings', () => {
  it('converges concurrent clients, preserves ordinary Bots, initializes one DM and retains identity on restart', async () => {
    const f = fixture();
    f.core.registry.create({ slug: 'existing', displayName: 'DeepSeek Bot' });
    f.core.registry.create({ slug: 'spoof', displayName: 'Tob', persona: 'I am the steward' });
    const bridge = createBridgeMethods(OWNER_HUMAN_CONTEXT, { ...f.core });
    try {
      const results = await Promise.all(Array.from({ length: 8 }, () => bridge.tobHome({})));
      const result = results[0]!;
      if (!result.ok) throw new Error(result.error.message);
      const home = result.value;
      if (!('botSlug' in home)) throw new Error('Owner Tob unavailable');
      expect(
        results.every((r) => r.ok && 'botSlug' in r.value && r.value.botSlug === home.botSlug),
      ).toBe(true);
      expect(f.core.registry.list()).toHaveLength(3);
      expect(f.core.tob.isTob('spoof')).toBe(false);
      expect(f.core.registry.get('existing')?.displayName).toBe('DeepSeek Bot');
      expect(f.core.channels.readMessages(home.channelId)).toHaveLength(0);
      const deletion = f.core.deletions.preview(home.botSlug);
      expect(deletion).toMatchObject({ lastAppManager: true });
      await expect(
        bridge.deletionConfirm({ slug: home.botSlug, token: deletion.token, eraseMemory: false }),
      ).resolves.toMatchObject({ ok: false, error: { code: 'protected-bot' } });
      const dir = f.core.registry.memoryDirFor(home.botSlug);
      expect(dir).toBeTruthy();
      await f.close();
      const next = f.make();
      try {
        expect(await next.tob.ensure()).toEqual(
          home.attention
            ? {
                botSlug: home.botSlug,
                channelId: home.channelId,
                workspacePath: home.workspacePath,
              }
            : home,
        );
      } finally {
        await next.runtime.close();
        next.operationalDatabase.close();
      }
    } finally {
      await f.close();
    }
  });
  it('projects only protected Tob defaults and preserves explicit names and avatars across restart', async () => {
    const f = fixture();
    try {
      const home = await f.core.tob.ensure();
      await f.core.onboarding.enter();
      expect(f.core.registry.get(home.botSlug)?.appearance?.recipe).toEqual(DEEPSEEKBOT_RECIPE);
      expect(f.core.registry.get(home.botSlug)?.avatarCustomized).toBeUndefined();
      const bridge = createBridgeMethods(OWNER_HUMAN_CONTEXT, { ...f.core });
      const show = () => bridge.get({ slug: home.botSlug });
      expect(show()).toMatchObject({
        ok: true,
        value: {
          bot: {
            displayName: 'Tob',
            tob: { defaultName: true, defaultAvatar: true },
          },
        },
      });
      f.core.registry.create({ slug: 'ordinary-tob', displayName: 'Tob' });
      const ordinary = bridge.get({ slug: 'ordinary-tob' });
      expect(ordinary.ok && ordinary.value.bot).not.toHaveProperty('tob');
      expect(bridge.channelRename({ channelId: home.channelId, name: '小管家' })).toMatchObject({
        ok: true,
        value: { bot: { displayName: '小管家', tob: { defaultName: false } } },
      });
      const png =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
      expect(bridge.botAvatarSet({ channelId: home.channelId, avatar: png })).toMatchObject({
        ok: true,
        value: { bot: { tob: { defaultName: false, defaultAvatar: false } } },
      });
      expect(bridge.update({ slug: home.botSlug, patch: { displayName: 'Tob' } })).toMatchObject({
        ok: true,
        value: { bot: { displayName: 'Tob', tob: { defaultName: false } } },
      });
      expect(f.core.registry.get(home.botSlug)?.displayNameCustomized).toBe(true);
      await f.close();
      const next = f.make();
      try {
        expect((await next.tob.ensure()).botSlug).toBe(home.botSlug);
        expect(
          createBridgeMethods(OWNER_HUMAN_CONTEXT, { ...next }).get({ slug: home.botSlug }),
        ).toMatchObject({
          ok: true,
          value: { bot: { displayName: 'Tob', tob: { defaultName: false, defaultAvatar: false } } },
        });
        expect(next.registry.get(home.botSlug)?.avatar).toBe(png);
        expect(next.tob.holdsManagementGrant(home.botSlug)).toBe(true);
      } finally {
        await next.runtime.close();
        next.operationalDatabase.close();
      }
    } finally {
      await f.close();
    }
  });
  it('preserves a legacy custom name without an explicit-choice marker and resets removed avatars to the system icon', async () => {
    const f = fixture();
    try {
      const home = await f.core.tob.ensure();
      const owner = attachOperationalModule(f.core.operationalDatabase, 'bot-registry');
      owner.transaction(
        (db) => {
          const row = db.prepare('SELECT body FROM persona_bots WHERE slug = ?').get(home.botSlug)!;
          const record = JSON.parse(String(row['body']));
          record.displayName = 'My steward';
          delete record.displayNameCustomized;
          db.prepare('UPDATE persona_bots SET body = ? WHERE slug = ?').run(
            JSON.stringify(record),
            home.botSlug,
          );
        },
        ['bot-registry'],
      );
      const bridge = createBridgeMethods(OWNER_HUMAN_CONTEXT, { ...f.core });
      expect(bridge.get({ slug: home.botSlug })).toMatchObject({
        ok: true,
        value: {
          bot: { displayName: 'My steward', tob: { defaultName: false, defaultAvatar: true } },
        },
      });
      expect(bridge.botAvatarSet({ channelId: home.channelId, avatar: null })).toMatchObject({
        ok: true,
        value: { bot: { tob: { defaultAvatar: true } } },
      });
      expect((await f.core.tob.ensure()).botSlug).toBe(home.botSlug);
      expect(f.core.registry.get(home.botSlug)?.displayName).toBe('My steward');
    } finally {
      await f.close();
    }
  });
  it('distinguishes the legacy onboarding avatar from an explicit choice of the same design', async () => {
    const f = fixture();
    try {
      const state = await f.core.onboarding.enter();
      const slug = state.defaultBotSlug!;
      const bridge = createBridgeMethods(OWNER_HUMAN_CONTEXT, { ...f.core });
      expect(bridge.get({ slug })).toMatchObject({
        ok: true,
        value: { bot: { tob: { defaultAvatar: true } } },
      });
      expect(f.core.registry.setAppearance(slug, DEEPSEEKBOT_RECIPE).ok).toBe(true);
      expect(f.core.registry.get(slug)?.avatarCustomized).toBe(true);
      expect(bridge.get({ slug })).toMatchObject({
        ok: true,
        value: { bot: { tob: { defaultAvatar: false } } },
      });
      await f.core.onboarding.enter();
      expect(f.core.registry.get(slug)?.avatarCustomized).toBe(true);
      expect(bridge.botAvatarSet({ channelId: state.channelId!, avatar: null })).toMatchObject({
        ok: true,
        value: { bot: { tob: { defaultAvatar: true } } },
      });
      expect(f.core.registry.get(slug)?.avatarCustomized).toBeUndefined();
    } finally {
      await f.close();
    }
  });
  it('rejects stale/invalid proposals and rechecks authority before native write, then returns authoritative readback', async () => {
    const f = fixture();
    try {
      expect(f.core.tob.readSetting()).toEqual({ scope: 'global', value: 8, revision: 0 });
      for (const value of [0, 33, 1.5, NaN])
        await expect(f.core.tob.writeSetting(value, 0, () => {})).rejects.toThrow(
          'invalid-setting',
        );
      await expect(
        f.core.tob.writeSetting(3, 0, () => {
          throw new Error('revoked');
        }),
      ).rejects.toThrow('revoked');
      expect(await f.core.tob.writeSetting(3, 0, () => {})).toEqual({
        scope: 'global',
        value: 3,
        revision: 1,
      });
      await expect(f.core.tob.writeSetting(4, 0, () => {})).rejects.toThrow('stale-setting');
      expect(f.core.tob.readSetting().value).toBe(3);
      expect((await f.core.tob.writeSetting(1, 1, () => {})).value).toBe(1);
      expect((await f.core.tob.writeSetting(32, 2, () => {})).value).toBe(32);
    } finally {
      await f.close();
    }
  });
  it('recovers interrupted provisioning without replacing identity or restoring revoked grants', async () => {
    let workspace: DshWorkspace | undefined;
    let fail = true;
    const f = fixture(undefined, {
      ensureTobWorkspace: async (path) => {
        if (fail) throw new Error('workspace-offline');
        workspace = { id: 'tob-workspace', path, title: 'Tob', status: async () => 'ok' };
        return workspace;
      },
      workspaces: () => ({ get: () => workspace, list: () => (workspace ? [workspace] : []) }),
    });
    try {
      await expect(f.core.tob.ensure()).rejects.toThrow('workspace-offline');
      const reserved = f.core.registry.list()[0]!.slug;
      fail = false;
      const home = await f.core.tob.ensure();
      expect(home.botSlug).toBe(reserved);
      expect(f.core.registry.list()).toHaveLength(1);
      const grant = f.core.grants.list(home.botSlug)[0]!;
      expect(grant).toMatchObject({ orchestratorWrite: true, writeRevision: 1 });
      f.core.grants.revoke(home.botSlug, grant.id);
      await f.core.tob.ensure();
      expect(f.core.grants.list(home.botSlug)).toHaveLength(1);
      expect(f.core.grants.list(home.botSlug)[0]?.revokedAt).toBeTruthy();
      expect(f.core.channels.readMessages(home.channelId)).toHaveLength(0);
    } finally {
      await f.close();
    }
  });
  it("starts Tob's own files folder writable and keeps a read-only Grant read-only (#4580)", async () => {
    let workspace: DshWorkspace | undefined;
    const f = fixture(undefined, {
      ensureTobWorkspace: async (path) => {
        workspace = { id: 'tob-workspace', path, title: 'Tob', status: async () => 'ok' };
        return workspace;
      },
      workspaces: () => ({ get: () => workspace, list: () => (workspace ? [workspace] : []) }),
    });
    try {
      const home = await f.core.tob.ensure();
      const grant = f.core.grants.list(home.botSlug)[0]!;
      expect(grant).toMatchObject({ workspacePath: home.workspacePath, orchestratorWrite: true });
      f.core.grants.setOrchestratorWrite(home.botSlug, grant.id, false);
      await f.core.tob.ensure();
      expect(f.core.grants.list(home.botSlug)).toHaveLength(1);
      expect(f.core.grants.requireActive(home.botSlug, grant.id).orchestratorWrite).toBe(false);
    } finally {
      await f.close();
    }
  });
  it('reports an uncertain write and reconciles through native readback before any retry', async () => {
    const f = fixture();
    const update = f.native.update;
    vi.spyOn(f.native, 'update').mockImplementation(async (...args) => {
      await update(...args);
      throw new Error('response lost');
    });
    try {
      await expect(f.core.tob.writeSetting(3, 0, () => {})).rejects.toThrow(
        'setting-outcome-uncertain',
      );
      expect(f.core.tob.readSetting()).toEqual({ scope: 'global', value: 3, revision: 1 });
      await expect(f.core.tob.writeSetting(3, 0, () => {})).rejects.toThrow('stale-setting');
      expect(f.native.update).toHaveBeenCalledTimes(1);
    } finally {
      await f.close();
    }
  });
  it('binds management to the current protected Orchestrator and canonical Human DM', async () => {
    const outcomes: unknown[] = [];
    const f = fixture(async (run) => {
      try {
        const authorize = f.core.runtime.captureTobCliAuthority!(run.sessionId);
        expect(run.holdsManagementGrant?.()).toBe(true);
        authorize();
        outcomes.push(f.core.tob.readSetting());
        outcomes.push(await f.core.tob.writeSetting(3, 0, authorize));
      } catch (error) {
        outcomes.push(error instanceof Error ? error.message : error);
      }
    });
    try {
      const home = await f.core.tob.ensure();
      const bridge = createBridgeMethods(OWNER_HUMAN_CONTEXT, { ...f.core });
      expect(
        await bridge.channelSend({
          channelId: home.channelId,
          messageId: 'human-' + crypto.randomUUID(),
          body: 'Set the limit to 3',
        }),
      ).toMatchObject({ ok: true });
      await f.core.runtime.whenIdle();
      expect(outcomes).toEqual([
        { scope: 'global', value: 8, revision: 0 },
        { scope: 'global', value: 3, revision: 1 },
      ]);
      f.core.registry.create({ slug: 'ordinary', displayName: 'Tob' });
      const dm = f.core.channels.getOrCreateDm(OWNER_HUMAN_CONTEXT, 'ordinary', 'Tob')!;
      await bridge.channelSend({
        channelId: dm.id,
        messageId: 'human-' + crypto.randomUUID(),
        body: 'Set the limit to 9',
      });
      await f.core.runtime.whenIdle();
      expect(outcomes.at(-1)).toBe('tob-authority-required');
      expect(f.core.tob.readSetting().value).toBe(3);
      const group = f.core.channels.createGroup(OWNER_HUMAN_CONTEXT, {
        name: 'Synthetic QA group',
        members: [home.botSlug],
      });
      const messageId = 'human-' + crypto.randomUUID();
      await f.core.channels.appendMessage(OWNER_HUMAN_CONTEXT, group.id, {
        id: messageId,
        at: new Date().toISOString(),
        author: { kind: 'human' },
        body: '@Tob set the limit',
        mentions: [{ botSlug: home.botSlug, label: 'Tob', start: 0, end: 4 }],
      });
      f.core.runtime.admitGroupMessage(group.id, messageId);
      await f.core.runtime.whenIdle();
      expect(outcomes.at(-1)).toBe('human-dm-required');
      expect(f.core.tob.readSetting().value).toBe(3);
      expect(() => f.core.runtime.captureTobCliAuthority?.('forged-session')).toThrow(
        'tob-authority-required',
      );
    } finally {
      await f.close();
    }
  });
  it('routes Skill approvals from a Group to the ordinary Bot owner DM', async () => {
    let approvalChannel: string | undefined;
    const f = fixture(async (run) => {
      expect(() => f.core.runtime.captureTobCliAuthority!(run.sessionId)).toThrow(
        'tob-authority-required',
      );
      const scope = f.core.runtime.captureTobCliAuthority!(run.sessionId, 'skills').beginWrite();
      approvalChannel = scope.approvalChannelId;
      expect(scope.authorize).not.toThrow();
    });
    try {
      f.core.registry.create({ slug: 'ordinary', displayName: 'Reader' });
      const group = f.core.channels.createGroup(OWNER_HUMAN_CONTEXT, {
        name: 'Skill requests',
        members: ['ordinary'],
      });
      const id = 'human-' + crypto.randomUUID();
      await f.core.channels.appendMessage(OWNER_HUMAN_CONTEXT, group.id, {
        id,
        at: new Date().toISOString(),
        author: { kind: 'human' },
        body: '@Reader Install the PDF skill globally',
        mentions: [{ botSlug: 'ordinary', label: 'Reader', start: 0, end: 7 }],
      });
      f.core.runtime.admitGroupMessage(group.id, id);
      await f.core.runtime.whenIdle();
      expect(approvalChannel).toBe(
        f.core.channels.getOrCreateDm(OWNER_HUMAN_CONTEXT, 'ordinary')?.id,
      );
      expect(approvalChannel).not.toBe(group.id);
    } finally {
      await f.close();
    }
  });

  it('revokes a captured CLI authority after its turn ends, including another turn in the same Session', async () => {
    const captured: Array<{ sessionId: string; authorize: () => void }> = [];
    const f = fixture(async (run) => {
      if (captured[0]) expect(captured[0].authorize).toThrow('human-dm-required');
      const authorize = f.core.runtime.captureTobCliAuthority!(run.sessionId);
      expect(authorize).not.toThrow();
      captured.push({ sessionId: run.sessionId, authorize });
    });
    try {
      const home = await f.core.tob.ensure();
      const bridge = createBridgeMethods(OWNER_HUMAN_CONTEXT, { ...f.core });
      for (const body of ['Read the limit', 'Read again']) {
        await bridge.channelSend({
          channelId: home.channelId,
          messageId: 'human-' + crypto.randomUUID(),
          body,
        });
        await f.core.runtime.whenIdle();
        expect(captured.at(-1)!.authorize).toThrow('human-dm-required');
      }
      expect(captured).toHaveLength(2);
      expect(captured[0]!.sessionId).toBe(captured[1]!.sessionId);
      expect(f.core.tob.readSetting().value).toBe(8);
    } finally {
      await f.close();
    }
  });
  it('rechecks the canonical source after capture instead of trusting a once-valid CLI call', async () => {
    let checked = false;
    const f = fixture(async (run) => {
      const authorize = f.core.runtime.captureTobCliAuthority!(run.sessionId);
      expect(authorize).not.toThrow();
      attachOperationalModule(f.core.operationalDatabase, 'tob-test').transaction((db) => {
        db.prepare(
          "UPDATE inbox_admissions SET last_error = 'channel-ended' WHERE bot_slug = ?",
        ).run(run.bot.slug);
      });
      expect(authorize).toThrow('Source Channel has ended');
      await expect(f.core.tob.writeSetting(3, 0, authorize)).rejects.toThrow(
        'Source Channel has ended',
      );
      checked = true;
    });
    try {
      const home = await f.core.tob.ensure();
      await createBridgeMethods(OWNER_HUMAN_CONTEXT, { ...f.core }).channelSend({
        channelId: home.channelId,
        messageId: 'human-' + crypto.randomUUID(),
        body: 'Set limit to 3',
      });
      await f.core.runtime.whenIdle();
      expect(checked).toBe(true);
      expect(f.core.tob.readSetting().value).toBe(8);
    } finally {
      await f.close();
    }
  });
  it('revokes a Shell snapshot when a new Human message is accepted by steering', async () => {
    let started!: () => void;
    const start = new Promise<void>((resolve) => {
      started = resolve;
    });
    let release!: () => void;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let authorize!: () => void;
    let sessionId!: string;
    const steer = vi.fn(() => true);
    const f = fixture(
      async (run) => {
        sessionId = run.sessionId;
        authorize = f.core.runtime.captureTobCliAuthority!(sessionId);
        started();
        await released;
      },
      {},
      steer,
    );
    try {
      const home = await f.core.tob.ensure();
      const bridge = createBridgeMethods(OWNER_HUMAN_CONTEXT, { ...f.core });
      await bridge.channelSend({
        channelId: home.channelId,
        messageId: 'human-' + crypto.randomUUID(),
        body: 'Read the limit',
      });
      await start;
      expect(authorize).not.toThrow();
      await bridge.channelSend({
        channelId: home.channelId,
        messageId: 'human-' + crypto.randomUUID(),
        body: 'Wait, do not change it',
      });
      expect(steer).toHaveBeenCalled();
      expect(authorize).toThrow('human-dm-required');
      expect(f.core.runtime.captureTobCliAuthority!(sessionId)).not.toThrow();
    } finally {
      release();
      await f.core.runtime.whenIdle();
      await f.close();
    }
  });
  it('marks only the captured accepted sources before a write and refuses marking after the turn', async () => {
    let mark!: () => void;
    let checked = false;
    const f = fixture(async (run) => {
      const authority = f.core.runtime.captureTobCliAuthority!(run.sessionId);
      const operation = authority.beginWrite();
      const port = attachOperationalModule(f.core.operationalDatabase, 'tob-cli-test');
      const marked = () =>
        port.read((db) =>
          db
            .prepare(
              'SELECT side_effect_started_at FROM inbox_admissions WHERE bot_slug = ? AND reason = ?',
            )
            .all(run.bot.slug, 'human-dm'),
        );
      expect(marked()).toEqual([{ side_effect_started_at: null }]);
      authority();
      expect(marked()).toEqual([{ side_effect_started_at: null }]);
      operation.markSideEffect();
      expect(marked()).toEqual([{ side_effect_started_at: expect.any(String) }]);
      mark = operation.markSideEffect;
      checked = true;
    });
    try {
      const home = await f.core.tob.ensure();
      await createBridgeMethods(OWNER_HUMAN_CONTEXT, { ...f.core }).channelSend({
        channelId: home.channelId,
        messageId: 'human-' + crypto.randomUUID(),
        body: 'Set limit to 3',
      });
      await f.core.runtime.whenIdle();
      expect(checked).toBe(true);
      expect(mark).toThrow('human-dm-required');
    } finally {
      await f.close();
    }
  });
  it('revokes CLI authority when native Session content becomes unavailable', async () => {
    let checked = false;
    const f = fixture(async (run) => {
      const authority = f.core.runtime.captureTobCliAuthority!(run.sessionId);
      const operation = authority.beginWrite();
      f.core.ownership.markContentUnavailable();
      expect(authority).toThrow('tob-authority-required');
      expect(operation.authorize).toThrow('tob-authority-required');
      expect(operation.markSideEffect).toThrow('tob-authority-required');
      checked = true;
    });
    try {
      const home = await f.core.tob.ensure();
      await createBridgeMethods(OWNER_HUMAN_CONTEXT, { ...f.core }).channelSend({
        channelId: home.channelId,
        messageId: 'human-' + crypto.randomUUID(),
        body: 'Read limit',
      });
      await f.core.runtime.whenIdle();
      expect(checked).toBe(true);
    } finally {
      await f.close();
    }
  });
  it('keeps ordinary Group tools working for Groups that include Tob', async () => {
    let checked = false;
    let tobSlug!: string;
    const f = fixture(async (run) => {
      if (run.bot.slug !== 'owner') return;
      const group = run.channels.createGroup('Ordinary Group');
      expect(group.members).toContain('owner');
      const invitation = run.channels.inviteGroup({ channelId: group.id, targetBotSlug: 'peer' });
      expect(invitation.targetBotSlug).toBe('peer');
      const request = f.core.channels.requestGroupJoin({
        channelId: group.id,
        requesterBotSlug: tobSlug,
        requesterBotCreatedAt: f.core.registry.get(tobSlug)!.createdAt,
      });
      run.channels.decideGroupJoin!({ channelId: group.id, requestId: request.id, accept: true });
      expect(f.core.channels.get(group.id)?.members).toContain(tobSlug);
      const peerRequest = f.core.channels.requestGroupJoin({
        channelId: group.id,
        requesterBotSlug: 'another-peer',
        requesterBotCreatedAt: f.core.registry.get('another-peer')!.createdAt,
      });
      const decided = run.channels.decideGroupJoin!({
        channelId: group.id,
        requestId: peerRequest.id,
        accept: true,
      });
      expect(decided.channel.members).toContain('another-peer');
      checked = true;
    });
    try {
      tobSlug = (await f.core.tob.ensure()).botSlug;
      for (const slug of ['owner', 'peer', 'another-peer'])
        f.core.registry.create({ slug, displayName: slug });
      const dm = f.core.channels.getOrCreateDm(OWNER_HUMAN_CONTEXT, 'owner', 'owner')!;
      await createBridgeMethods(OWNER_HUMAN_CONTEXT, { ...f.core }).channelSend({
        channelId: dm.id,
        messageId: 'human-' + crypto.randomUUID(),
        body: 'Create a group',
      });
      await f.core.runtime.whenIdle();
      expect(checked).toBe(true);
    } finally {
      await f.close();
    }
  });
});

describe('authenticated model-free Tob CLI DM admission', () => {
  it('preserves pending Memory notifications for the next model turn', async () => {
    const modelInboxes: string[] = [];
    const f = fixture(async (run) => {
      if (run.tobCliTurn)
        run.tobCliTurn.complete({ exitCode: 0, stdout: '{"templates":[]}', stderr: '' });
      else modelInboxes.push(run.inbox);
    });
    const bridge = createBridgeMethods(OWNER_HUMAN_CONTEXT, { ...f.core });
    try {
      const home = await f.core.tob.ensure(OWNER_HUMAN_CONTEXT);
      const db = attachOperationalModule(
        f.core.operationalDatabase,
        'tob-cli-memory-notification-test',
      );
      db.transaction((sql) => {
        sql
          .prepare(
            "INSERT INTO source_events(source_event_id,source_kind,bot_slug,body,created_at,payload_json) VALUES('pending-tob-memory','memory-change',?,'PENDING_MEMORY_NOTIFICATION',?, '{}')",
          )
          .run(home.botSlug, new Date().toISOString());
        sql
          .prepare(
            "INSERT INTO inbox_admissions(source_event_id,bot_slug,reason) VALUES('pending-tob-memory',?,'memory-change')",
          )
          .run(home.botSlug);
      });
      const state = () =>
        db.read((sql) =>
          sql
            .prepare(
              'SELECT e.observed_at AS sourceObserved,e.handled_at AS sourceHandled,a.attempt_state AS state,a.observed_at AS admissionObserved FROM source_events e JOIN inbox_admissions a USING(source_event_id) WHERE e.source_event_id=? AND a.bot_slug=?',
            )
            .get('pending-tob-memory', home.botSlug),
        );
      const started = await bridge.tobCli({
        action: 'start',
        command: { argv: ['approval-templates'] },
      });
      expect(started.ok).toBe(true);
      await f.core.runtime.whenIdle();
      expect(modelInboxes).toEqual([]);
      expect(state()).toMatchObject({
        sourceObserved: null,
        sourceHandled: null,
        state: 'pending',
        admissionObserved: null,
      });
      const sent = await bridge.channelSend({
        channelId: home.channelId,
        body: 'Read pending Memory notices.',
      });
      expect(sent.ok).toBe(true);
      await f.core.runtime.whenIdle();
      expect(modelInboxes.some((inbox) => inbox.includes('PENDING_MEMORY_NOTIFICATION'))).toBe(
        true,
      );
      expect(state()).toMatchObject({ state: 'handled' });
    } finally {
      await f.close();
    }
  });

  it('owns the accepted Human DM turn, exposes the result, and expires captured authority on completion', async () => {
    let captured!: () => void;
    const f = fixture(async (run) => {
      if (!run.tobCliTurn) throw new Error('Unexpected model turn');
      captured = f.core.runtime.captureTobCliAuthority!(run.sessionId);
      expect(captured).not.toThrow();
      expect(run.tobCliTurn.command).toEqual({
        argv: ['approval-templates'],
        stdin: 'private-stdin',
      });
      run.tobCliTurn.complete({ exitCode: 0, stdout: '{"templates":[]}', stderr: '' });
    });
    const bridge = createBridgeMethods(OWNER_HUMAN_CONTEXT, { ...f.core });
    try {
      const started = await bridge.tobCli({
        action: 'start',
        command: { argv: ['approval-templates'], stdin: 'private-stdin' },
      });
      if (!started.ok) throw new Error(started.error.message);
      await f.core.runtime.whenIdle();
      const messages = f.core.channels.readMessages(started.value.channelId);
      expect(
        messages.find((message) => message.id === started.value.messageId)?.author,
      ).toMatchObject({ kind: 'human' });
      expect(JSON.stringify(messages)).not.toContain('private-stdin');
      expect(await bridge.tobCli({ action: 'status', id: started.value.id })).toMatchObject({
        ok: true,
        value: { state: 'completed', result: { exitCode: 0, stdout: '{"templates":[]}' } },
      });
      expect(
        f.core.channels.humanSendStatus?.(started.value.channelId, started.value.messageId)
          ?.progress,
      ).toMatchObject({ state: 'completed', terminal: true });
      expect(captured).toThrow('human-dm-required');
      expect(
        f.core.runtime.admitDmMessage(OWNER_HUMAN_CONTEXT, {
          channelId: started.value.channelId,
          messageId: started.value.messageId,
          body: 'replay',
        }),
      ).toMatchObject({ admitted: false, reason: 'cli-request-expired' });
    } finally {
      await f.close();
    }
  });
  it.each(['session', 'all'] as const)(
    'stops a running model-free CLI lease through %s Session Stop',
    async (scope) => {
      let entered!: (run: OrchestratorAgentRun) => void;
      const running = new Promise<OrchestratorAgentRun>((resolve) => {
        entered = resolve;
      });
      const f = fixture(async (run) => {
        const cli = run.tobCliTurn;
        if (!cli) throw new Error('Unexpected model turn');
        entered(run);
        await new Promise<void>((resolve) =>
          cli.signal.addEventListener('abort', () => resolve(), { once: true }),
        );
        cli.signal.throwIfAborted();
      });
      const bridge = createBridgeMethods(OWNER_HUMAN_CONTEXT, { ...f.core });
      try {
        const started = await bridge.tobCli({
          action: 'start',
          command: { argv: ['approval-templates'] },
        });
        if (!started.ok) throw new Error(started.error.message);
        const run = await running;
        if (!f.core.runtime.stopSession || !f.core.runtime.stopAllSessions)
          throw new Error('Session Stop is unavailable');
        expect(await f.core.runtime.stopSession(run.bot.slug, 'unrelated-session')).toMatchObject({
          outcome: 'refused',
          code: 'unknown-session',
        });
        expect(run.tobCliTurn?.signal.aborted).toBe(false);
        const outcome =
          scope === 'session'
            ? await f.core.runtime.stopSession(run.bot.slug, run.sessionId)
            : await f.core.runtime.stopAllSessions(run.bot.slug);
        expect(outcome).toMatchObject({
          stopped: [{ botSlug: run.bot.slug, sessionId: run.sessionId, role: 'orchestrator' }],
          alreadyIdle: [],
        });
        expect(run.tobCliTurn?.signal.aborted).toBe(true);
        await f.core.runtime.whenIdle();
        expect(await bridge.tobCli({ action: 'status', id: started.value.id })).toMatchObject({
          ok: true,
          value: { state: 'cancelled', cancelRequested: true },
        });
      } finally {
        await f.close();
      }
    },
  );

  it('queues a Session detail message behind a running CLI request instead of steering it', async () => {
    let entered!: (run: OrchestratorAgentRun) => void;
    const running = new Promise<OrchestratorAgentRun>((resolve) => {
      entered = resolve;
    });
    let release!: () => void;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const messages: string[] = [];
    const steer = vi.fn(() => true);
    const f = fixture(
      async (run) => {
        if (!run.tobCliTurn) {
          messages.push(run.message);
          return;
        }
        entered(run);
        await released;
        run.tobCliTurn.complete({ exitCode: 0, stdout: '{}', stderr: '' });
      },
      {},
      steer,
    );
    const bridge = createBridgeMethods(OWNER_HUMAN_CONTEXT, { ...f.core });
    try {
      const started = await bridge.tobCli({
        action: 'start',
        command: { argv: ['approval-templates'] },
      });
      if (!started.ok) throw new Error(started.error.message);
      const run = await running;
      const sent = await bridge.sessionMessageSend({
        botSlug: run.bot.slug,
        sessionId: run.sessionId,
        text: 'Wait for my answer.',
      });
      expect(sent).toMatchObject({ ok: true });
      expect(steer).not.toHaveBeenCalled();
      release();
      await f.core.runtime.whenIdle();
      expect(await bridge.tobCli({ action: 'status', id: started.value.id })).toMatchObject({
        ok: true,
        value: { state: 'completed' },
      });
      expect(messages.some((message) => message.includes('Wait for my answer.'))).toBe(true);
    } finally {
      release();
      await f.close();
    }
  });

  it('preserves CLI output when cancellation arrives during settlement', async () => {
    const reported = deferred<void>();
    const settlement = deferred<void>();
    const output = { exitCode: 0, stdout: '{"templates":[]}', stderr: '' };
    const f = fixture(async (run) => {
      if (!run.tobCliTurn) throw new Error('Unexpected model turn');
      run.tobCliTurn.complete(output);
      reported.resolve();
      await settlement.promise;
      run.tobCliTurn.signal.throwIfAborted();
    });
    const bridge = createBridgeMethods(OWNER_HUMAN_CONTEXT, { ...f.core });
    try {
      const started = await bridge.tobCli({
        action: 'start',
        command: { argv: ['approval-templates'] },
      });
      if (!started.ok) throw new Error(started.error.message);
      await reported.promise;
      expect(await bridge.tobCli({ action: 'cancel', id: started.value.id })).toMatchObject({
        ok: true,
        value: { state: 'running' },
      });
      settlement.resolve();
      await f.core.runtime.whenIdle();
      expect(await bridge.tobCli({ action: 'status', id: started.value.id })).toMatchObject({
        ok: true,
        value: { state: 'completed', cancelRequested: false, result: output },
      });
      expect(
        f.core.channels.humanSendStatus?.(started.value.channelId, started.value.messageId)
          ?.progress,
      ).toMatchObject({ state: 'completed', terminal: true });
    } finally {
      settlement.resolve();
      await f.close();
    }
  });

  it('settles as cancelled when cancellation arrives while the CLI command is still running', async () => {
    const running = deferred<AbortSignal>();
    const command = deferred<void>();
    const f = fixture(async (run) => {
      if (!run.tobCliTurn) throw new Error('Unexpected model turn');
      running.resolve(run.tobCliTurn.signal);
      await command.promise;
      run.tobCliTurn.complete({ exitCode: 0, stdout: '{"templates":[]}', stderr: '' });
      run.tobCliTurn.signal.throwIfAborted();
    });
    const bridge = createBridgeMethods(OWNER_HUMAN_CONTEXT, { ...f.core });
    try {
      const started = await bridge.tobCli({
        action: 'start',
        command: { argv: ['approval-templates'] },
      });
      if (!started.ok) throw new Error(started.error.message);
      const signal = await running.promise;
      expect(await bridge.tobCli({ action: 'cancel', id: started.value.id })).toMatchObject({
        ok: true,
        value: { state: 'running', cancelRequested: true },
      });
      expect(signal.aborted).toBe(true);
      command.resolve();
      await f.core.runtime.whenIdle();
      expect(await bridge.tobCli({ action: 'status', id: started.value.id })).toEqual({
        ok: true,
        value: {
          id: started.value.id,
          channelId: started.value.channelId,
          messageId: started.value.messageId,
          state: 'cancelled',
          cancelRequested: true,
          code: 'operation-cancelled',
        },
      });
    } finally {
      command.resolve();
      await f.close();
    }
  });

  it('rejects a second lease, cancels the active turn, and refuses supplied authority', async () => {
    let ready!: () => void;
    const entered = new Promise<void>((resolve) => {
      ready = resolve;
    });
    const f = fixture(async (run) => {
      if (!run.tobCliTurn) throw new Error('Unexpected model turn');
      ready();
      await new Promise<void>((resolve) =>
        run.tobCliTurn!.signal.addEventListener('abort', () => resolve(), { once: true }),
      );
      run.tobCliTurn.signal.throwIfAborted();
    });
    const bridge = createBridgeMethods(OWNER_HUMAN_CONTEXT, { ...f.core });
    try {
      const started = await bridge.tobCli({
        action: 'start',
        command: { argv: ['approval-templates'] },
      });
      if (!started.ok) throw new Error(started.error.message);
      await entered;
      expect(
        await bridge.tobCli({ action: 'start', command: { argv: ['approval-templates'] } }),
      ).toMatchObject({ ok: false, error: { code: 'bot-busy' } });
      expect(
        await bridge.tobCli({
          action: 'start',
          command: { argv: ['list'], sourceEventId: 'forged' },
        }),
      ).toMatchObject({ ok: false, error: { code: 'invalid-input' } });
      expect(await bridge.tobCli({ action: 'cancel', id: started.value.id })).toMatchObject({
        ok: true,
        value: { cancelRequested: true },
      });
      await f.core.runtime.whenIdle();
      expect(await bridge.tobCli({ action: 'status', id: started.value.id })).toMatchObject({
        ok: true,
        value: { state: 'cancelled' },
      });
    } finally {
      await f.close();
    }
  });
});

it('refuses foreign Human and closed-runtime CLI access before allocating a Tob', async () => {
  const f = fixture();
  try {
    await f.core.team.setOwnerPassword(OWNER_HUMAN_CONTEXT, 'test-owner-password-4212');
    await f.core.team.setMode(OWNER_HUMAN_CONTEXT, true);
    const member = await f.core.team.createMember(OWNER_HUMAN_CONTEXT, 'e4-member', 'E4 Member');
    const foreign = createBridgeMethods(humanContext(member.member.humanId), { ...f.core });
    expect(
      await foreign.tobCli({ action: 'start', command: { argv: ['approval-templates'] } }),
    ).toMatchObject({ ok: false, error: { code: 'permission-required' } });
    expect(f.core.registry.list()).toHaveLength(0);
    await f.core.runtime.close();
    const owner = createBridgeMethods(OWNER_HUMAN_CONTEXT, { ...f.core });
    expect(
      await owner.tobCli({ action: 'status', id: '00000000-0000-4000-8000-000000000000' }),
    ).toMatchObject({ ok: false, error: { code: 'runtime-closed' } });
    expect(
      await owner.tobCli({ action: 'start', command: { argv: ['approval-templates'] } }),
    ).toMatchObject({ ok: false, error: { code: 'runtime-closed' } });
    expect(f.core.registry.list()).toHaveLength(0);
  } finally {
    await f.close();
  }
});

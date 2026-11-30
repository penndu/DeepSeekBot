import { setImmediate } from 'node:timers/promises';
import { expect, it, onTestFinished } from 'vitest';
import { createBridgeMethodsForHumans } from '../src/bridge/methods.js';
import { attachOperationalModule } from '../src/database/owner.js';
import { humanContext, OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import {
  MessagingError,
  type MessagingAccount,
  type MessagingProvider,
} from '../src/messaging/provider.js';
import { createCore } from '../src/plugin.js';
import { ALL_PERMISSIONS } from '../src/team-policy/permissions.js';
import { createTempRoot } from './helpers.js';

const alice = humanContext('alice');

async function fixture() {
  const core = createCore({
    dshHome: createTempRoot('team-im-apps-'),
    agents: {
      async runOrchestrator() {},
      async runAssignment() {},
      requestAssignment() {
        throw new Error('unexpected-assignment');
      },
      async close() {},
    },
  });
  onTestFinished(async () => {
    core.externalMessaging.close();
    await core.runtime.close();
    core.operationalDatabase.close();
  });
  attachOperationalModule(core.operationalDatabase, 'team').transaction((db) => {
    db.prepare("INSERT INTO humans VALUES ('alice', 'alice', 'active', ?)").run(
      new Date().toISOString(),
    );
    db.prepare("INSERT INTO human_roles VALUES ('alice', 'member')").run();
    db.prepare('UPDATE team_settings SET enabled = 1').run();
  });
  for (const [slug, human] of [
    ['owner-bot', owner],
    ['alice-bot', alice],
  ] as const) {
    core.team.spaces.ensureAccount(human.humanId);
    core.registry.create({ slug, displayName: slug, ownerHumanId: human.humanId });
  }
  const accounts = new Map<string, MessagingAccount>();
  const provider: MessagingProvider = {
    id: 'qa/im',
    accounts: async () => [...accounts.values()],
    inspectAccount: async (ref) => {
      const account = accounts.get(ref);
      if (!account) throw new MessagingError('rebind-required');
      return account;
    },
    targets: async () => [],
    async inspect() {
      throw new Error('unused');
    },
    async send() {
      throw new Error('unused');
    },
    setup: async () => ({ version: 1, platform: 'feishu', kind: 'credentials' }) as never,
  };
  core.externalMessaging.register(provider);
  await setImmediate();
  const add = (ref: string, mark: string) =>
    accounts.set(ref, {
      ref,
      platform: 'discord',
      name: ref,
      fingerprint: mark.repeat(64),
      connected: true,
      contactWorkspaceId: 'private-workspace',
    });
  add('free-app', 'a');
  add('owner-app', 'b');
  add('alice-app', 'c');
  const bind = (slug: string, ref: string, mark: string) =>
    core.externalMessaging.identity(slug, {
      kind: 'bind',
      providerId: provider.id,
      accountRef: ref,
      fingerprint: mark.repeat(64),
    });
  await bind('owner-bot', 'owner-app', 'b');
  const own = await bind('alice-bot', 'alice-app', 'c');
  const grant = (permissions: readonly string[]) => {
    const { role } = core.team.roles.create(owner, `Role ${permissions.length}`, [...permissions]);
    core.team.roles.set(owner, alice.humanId, [role.roleId]);
  };
  return { core, own, grant, methods: createBridgeMethodsForHumans(core) };
}

const refused = { ok: false, error: { code: 'permission-required' } };

it('gives a member with im.bind only unbound apps and apps on their own Bots', async () => {
  const { own, grant, methods } = await fixture();
  grant(['im.bind']);
  expect(await methods(alice).messagingApps()).toEqual({
    ok: true,
    value: {
      apps: [
        {
          providerId: 'qa/im',
          ref: 'free-app',
          platform: 'discord',
          name: 'free-app',
          fingerprint: 'a'.repeat(64),
          connected: true,
        },
        {
          providerId: 'qa/im',
          ref: 'alice-app',
          platform: 'discord',
          name: 'alice-app',
          fingerprint: 'c'.repeat(64),
          connected: true,
          boundBotSlug: 'alice-bot',
          bindingId: own.id,
          bindingRevision: own.revision,
        },
      ],
      setups: [],
    },
  });
});

it('says nothing about another person’s Bot or app, whatever else the member may do', async () => {
  const { grant, methods } = await fixture();
  grant(ALL_PERMISSIONS);
  const answer = JSON.stringify(await methods(alice).messagingApps());
  for (const hidden of ['owner-bot', 'owner-app', 'private-workspace', 'credentials'])
    expect(answer).not.toContain(hidden);
});

it('refuses members without im.bind and every Bot acting for a member', async () => {
  const { grant, methods } = await fixture();
  expect(await methods(alice).messagingApps()).toMatchObject(refused);
  grant(ALL_PERMISSIONS.filter((permission) => permission !== 'im.bind'));
  expect(await methods(alice).messagingApps()).toMatchObject({
    ok: false,
    error: { code: 'permission-required', details: { permission: 'im.bind' } },
  });
  grant(['im.bind']);
  expect(await methods({ ...alice, caller: 'bot' }).messagingApps()).toMatchObject(refused);
});

it('lets that member bind a free app and unbind their own with what the list gave them', async () => {
  const { grant, methods } = await fixture();
  grant(['im.bind']);
  const listed = await methods(alice).messagingApps();
  if (!listed.ok) throw new Error('list refused');
  const [free, mine] = listed.value.apps;
  expect(
    await methods(alice).messagingIdentity({
      slug: 'alice-bot',
      input: {
        kind: 'bind',
        providerId: free!.providerId,
        accountRef: free!.ref,
        fingerprint: free!.fingerprint,
      },
    }),
  ).toMatchObject({ ok: true });
  expect(
    await methods(alice).messagingIdentity({
      slug: 'alice-bot',
      input: { kind: 'unbind', id: mine!.bindingId, expectedRevision: mine!.bindingRevision },
    }),
  ).toMatchObject({ ok: true });
  expect(
    await methods(alice).messagingIdentity({
      slug: 'owner-bot',
      input: {
        kind: 'bind',
        providerId: mine!.providerId,
        accountRef: mine!.ref,
        fingerprint: mine!.fingerprint,
      },
    }),
  ).toMatchObject({ ok: false, error: { code: 'bot-principal-required' } });
});

it('keeps the full list and App setups for the Owner', async () => {
  const { methods } = await fixture();
  const listed = await methods(owner).messagingApps();
  if (!listed.ok) throw new Error('list refused');
  expect(listed.value.apps.map((app) => [app.ref, app.boundBotSlug])).toEqual([
    ['free-app', undefined],
    ['owner-app', 'owner-bot'],
    ['alice-app', 'alice-bot'],
  ]);
  expect(listed.value.setups).toHaveLength(1);
});

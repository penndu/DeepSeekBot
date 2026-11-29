import { afterEach, expect, it } from 'vitest';
import { createBridgeMethods } from '../src/bridge/methods.js';
import { attachOperationalModule } from '../src/database/owner.js';
import { humanContext, OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { observeContact } from '../src/messaging/contact-identity.js';
import { blockSender, sourceBlocked } from '../src/messaging/permissions/index.js';
import { cleanup, dm, fixture } from './messaging-default-traffic-fixtures.js';
import { directMessage } from './messaging-pairing-text-fixtures.js';
import { cleanup as cleanupTeam, enabledFixture } from './team-mode-fixtures.js';

afterEach(cleanup);
afterEach(cleanupTeam);

const actorId = 'U54321';

async function setup() {
  const fx = await fixture('slack', [], 'T12345');
  const { core } = fx;
  const methods = createBridgeMethods(owner, core);
  const database = attachOperationalModule(core.operationalDatabase, 'external-contacts-test');
  const addApp = (
    slug: string,
    account: string,
    platform: 'slack' | 'feishu' | 'discord',
    workspace: string | null,
  ) => {
    if (!core.registry.get(slug))
      expect(core.registry.create({ slug, displayName: slug }).ok).toBe(true);
    const id = crypto.randomUUID();
    const fingerprint = account.padEnd(64, 'f');
    const event = {
      ...(platform === 'feishu'
        ? dm('contact', { actor: { kind: 'user', id: actorId } })
        : directMessage(
            platform,
            'contact',
            platform === 'discord' ? '123456789012345678' : actorId,
          )),
      botId: account,
      fingerprint,
    };
    database.transaction((db) => {
      db.prepare(`INSERT INTO messaging_bindings
        (id, bot_slug, provider_id, platform, account_ref, fingerprint, created_at, display_name, contact_workspace_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
        id,
        slug,
        `dsh-im/${platform}`,
        platform,
        account,
        fingerprint,
        event.at,
        account,
        workspace,
      );
      observeContact(db, id, slug, event);
    });
    return { id, event };
  };
  return { ...fx, methods, database, addApp };
}

it('groups verified workspace identities across Bots while separating platforms and workspaces', async () => {
  const fx = await setup();
  fx.addApp('bea', 'feishu-1', 'feishu', 'verified-lark-workspace');
  fx.addApp('cy', 'feishu-2', 'feishu', 'verified-lark-workspace');
  fx.addApp('bea', 'slack-1', 'slack', 'T12345');
  fx.addApp('cy', 'slack-2', 'slack', 'T12345');
  fx.addApp('da', 'slack-3', 'slack', 'T98765');
  const result = await fx.methods.externalContacts({});
  expect(result).toMatchObject({ ok: true });
  if (!result.ok) throw new Error(result.error.code);
  expect(result.value.contacts).toHaveLength(3);
  expect(result.value.contacts).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        platform: 'feishu',
        bots: [expect.objectContaining({ slug: 'bea' }), expect.objectContaining({ slug: 'cy' })],
      }),
      expect.objectContaining({
        platform: 'slack',
        workspaceId: 'T12345',
        bots: [expect.objectContaining({ slug: 'bea' }), expect.objectContaining({ slug: 'cy' })],
      }),
    ]),
  );
});

it('observes ordinary inbound users and shares one Bot-wide block across list scopes and Apps', async () => {
  const fx = await setup();
  await fx.receive(directMessage('slack', 'contact', actorId));
  const second = fx.addApp('ada', 'slack-2', 'slack', 'T12345');
  const other = fx.addApp('bea', 'slack-3', 'slack', 'T12345');
  const read = await fx.methods.externalContacts({ botSlugs: ['ada'] });
  if (!read.ok || !read.value.contacts[0]) throw new Error('Contact missing');
  const contactId = read.value.contacts[0].id;
  expect(read.value.contacts[0].accessibleBotSlugs).toEqual(['ada', 'bea']);
  expect(read.value.contacts[0].bots.map(({ slug }) => slug)).toEqual(['ada']);
  const change = (blocked: boolean) =>
    fx.methods.externalContactBlock({ slug: 'ada', contactId, blocked });

  expect(await change(true)).toEqual({ ok: true, value: { blocked: true } });
  expect(await fx.methods.externalContacts({ status: 'blocked', botSlugs: ['ada'] })).toMatchObject(
    {
      ok: true,
      value: {
        contacts: [
          { id: contactId, bots: [{ slug: 'ada', status: 'blocked', personBlocked: true }] },
        ],
      },
    },
  );
  expect(fx.database.read((db) => sourceBlocked(db, 'ada', second.event))).toBe(true);
  expect(fx.database.read((db) => sourceBlocked(db, 'bea', other.event))).toBe(false);
  expect(await change(false)).toEqual({ ok: true, value: { blocked: false } });
  expect(await fx.methods.externalContacts({ status: 'blocked' })).toEqual({
    ok: true,
    value: { contacts: [] },
  });
});

it('keeps the exact legacy App-scoped effect when the Bot-wide block is set and cleared', async () => {
  const fx = await setup();
  const first = fx.addApp('bea', 'slack-1', 'slack', 'T12345');
  const second = fx.addApp('bea', 'slack-2', 'slack', 'T12345');
  fx.database.transaction((db) => blockSender(db, 'bea', { bindingId: first.id, actorId }));
  const result = await fx.methods.externalContacts({});
  if (!result.ok || !result.value.contacts[0]) throw new Error('Contact missing');
  const contact = result.value.contacts[0];
  expect(contact.bots).toMatchObject([
    { status: 'blocked', personBlocked: false, hasLegacyBlock: true },
  ]);
  for (const blocked of [true, false]) {
    expect(
      await fx.methods.externalContactBlock({ slug: 'bea', contactId: contact.id, blocked }),
    ).toMatchObject({ ok: true });
  }
  expect(fx.database.read((db) => sourceBlocked(db, 'bea', first.event))).toBe(true);
  expect(fx.database.read((db) => sourceBlocked(db, 'bea', second.event))).toBe(false);
});

it('refuses contact discovery and mutation to an ordinary member and scopes im.bind to owned Bots', async () => {
  const f = await enabledFixture();
  const member = f.methods(f.human);
  expect(await member.externalContacts({})).toMatchObject({
    ok: false,
    error: { code: 'permission-required' },
  });
  const input = { slug: 'someone-elses-bot', contactId: 'a'.repeat(64), blocked: true };
  expect(await member.externalContactBlock(input)).toMatchObject({
    ok: false,
    error: { code: 'permission-required' },
  });
  f.registry.create({ slug: input.slug, displayName: input.slug, ownerHumanId: owner.humanId });
  const role = f.team.roles.create(owner, 'Bind IM Apps', ['im.bind']).role;
  f.team.roles.set(owner, f.human.humanId, [role.roleId]);
  expect(await member.externalContacts({ botSlugs: [input.slug] })).toEqual({
    ok: true,
    value: { contacts: [] },
  });
  expect(await member.externalContactBlock(input)).toMatchObject({
    ok: false,
    error: { code: 'permission-required' },
  });
});

it('exempts a newly paired Owner across the Bot’s Apps', async () => {
  const fx = await setup();
  const second = fx.addApp('ada', 'slack-2', 'slack', 'T12345');
  const result = await fx.methods.externalContacts({});
  if (!result.ok || !result.value.contacts[0]) throw new Error('Contact missing');
  const input = { slug: 'ada', contactId: result.value.contacts[0].id, blocked: true };
  expect(await fx.methods.externalContactBlock(input)).toMatchObject({ ok: true });
  const isBlocked = () => fx.database.read((db) => sourceBlocked(db, 'ada', second.event));
  expect(isBlocked()).toBe(true);
  const request = fx.core.externalMessaging.pairing.request(
    fx.identity.id,
    directMessage('slack', 'owner', actorId, '/pair'),
    'management',
  );
  expect(
    await fx.methods.pairingReview({
      slug: 'ada',
      input: {
        kind: 'approve',
        id: request.id,
        expectedRevision: request.revision,
        capabilities: ['approve'],
      },
    }),
  ).toMatchObject({ ok: true });
  expect(isBlocked()).toBe(false);
  expect(await fx.methods.externalContactBlock(input)).toMatchObject({
    ok: false,
    error: { code: 'sender-block-owner' },
  });
});

it('shares a Discord contact and person block across two Apps on one Bot', async () => {
  const fx = await setup();
  const first = fx.addApp('ada', 'discord-1', 'discord', null);
  const second = fx.addApp('ada', 'discord-2', 'discord', null);
  const result = await fx.methods.externalContacts({});
  if (!result.ok || !result.value.contacts[0]) throw new Error('Contact missing');
  expect(result.value.contacts).toHaveLength(1);
  expect(
    await fx.methods.externalContactBlock({
      slug: 'ada',
      contactId: result.value.contacts[0].id,
      blocked: true,
    }),
  ).toMatchObject({ ok: true });
  expect(
    fx.database.read((db) => [first, second].map(({ event }) => sourceBlocked(db, 'ada', event))),
  ).toEqual([true, true]);
});

it('allows a member with im.bind to list and block contacts on their own Bot', async () => {
  const fx = await setup();
  await fx.core.team.setOwnerPassword(owner, 'test-owner-password-4212');
  await fx.core.team.setMode(owner, true);
  const { member } = await fx.core.team.createMember(owner, 'own-bot-member', 'Bot member');
  const role = fx.core.team.roles.create(owner, 'Bind IM Apps', ['im.bind']).role;
  fx.core.team.roles.set(owner, member.humanId, [role.roleId]);
  expect(
    fx.core.registry.create({
      slug: 'member-bot',
      displayName: 'Member Bot',
      ownerHumanId: member.humanId,
    }).ok,
  ).toBe(true);
  const app = fx.addApp('member-bot', 'member-slack', 'slack', 'T12345');
  fx.addApp('ada', 'owner-slack', 'slack', 'T12345');
  const methods = createBridgeMethods(humanContext(member.humanId), fx.core);
  const result = await methods.externalContacts({});
  if (!result.ok || !result.value.contacts[0]) throw new Error('Contact missing');
  const contact = result.value.contacts[0];
  expect(contact.bots.map(({ slug }) => slug)).toEqual(['member-bot']);
  expect(
    await methods.externalContactBlock({
      slug: 'member-bot',
      contactId: contact.id,
      blocked: true,
    }),
  ).toMatchObject({ ok: true });
  expect(fx.database.read((db) => sourceBlocked(db, 'member-bot', app.event))).toBe(true);
});

it('drops blocked DMs and mentioned group messages before Bot admission', async () => {
  const fx = await setup();
  await fx.receive(directMessage('slack', 'before-block', actorId));
  const result = await fx.methods.externalContacts({});
  if (!result.ok || !result.value.contacts[0]) throw new Error('Contact missing');
  expect(
    await fx.methods.externalContactBlock({
      slug: 'ada',
      contactId: result.value.contacts[0].id,
      blocked: true,
    }),
  ).toMatchObject({ ok: true });
  const before = fx.admissions();
  await fx.receive(directMessage('slack', 'blocked-dm', actorId));
  const group = directMessage('slack', 'blocked-group', actorId);
  await fx.receive({
    ...group,
    conversation: { kind: 'group', id: 'C54321' },
    mentionedAccount: true,
    reply: { ...group.reply, conversationId: 'C54321' },
  });
  expect(fx.admissions()).toEqual(before);
});

it('drops a blocked group sender at the explicit grant receiver', async () => {
  const fx = await fixture('feishu', [
    { targetId: 'team', name: 'QA team', kind: 'group', route: { chatId: 'oc_team' } },
  ]);
  const messaging = fx.core.externalMessaging;
  const [target] = await messaging.targets('dsh-im/feishu', fx.identity.accountRef);
  if (!target) throw new Error('Target missing');
  const grant = await messaging.authorize({
    botSlug: 'ada',
    providerId: 'dsh-im/feishu',
    accountRef: fx.identity.accountRef,
    fingerprint: fx.identity.fingerprint,
    targetRef: target.ref,
    targetDigest: target.digest,
  });
  await messaging.inbound.setEnabled('ada', grant.id, true);
  await fx.settle();
  const event = (id: string) =>
    dm(id, {
      conversation: { kind: 'group', id: 'oc_team' },
      at: new Date(Date.now() + 1000).toISOString(),
      mentionedAccount: true,
      reply: { messageId: `om-${id}`, conversationId: 'oc_team', actorId: 'ou_owner' },
    });
  await fx.receive(event('grant-before-block'));
  expect(fx.admissions()).toEqual([
    expect.objectContaining({ messageId: 'om-grant-before-block' }),
  ]);
  const bridge = createBridgeMethods(owner, fx.core);
  const result = await bridge.externalContacts({ botSlugs: ['ada'] });
  if (!result.ok || !result.value.contacts[0]) throw new Error('Contact missing');
  expect(
    await bridge.externalContactBlock({
      slug: 'ada',
      contactId: result.value.contacts[0].id,
      blocked: true,
    }),
  ).toMatchObject({ ok: true });
  await fx.receive(event('grant-blocked'));
  expect(fx.admissions()).toEqual([
    expect.objectContaining({ messageId: 'om-grant-before-block' }),
  ]);
});

it('refuses the request list and review through the real Bridge for a member and a Bot caller', async () => {
  const f = await enabledFixture();
  for (const caller of [f.human, { ...owner, caller: 'bot' as const }]) {
    const methods = f.methods(caller);
    expect(await methods.pairingRequests({})).toMatchObject({
      ok: false,
      error: { code: 'permission-required' },
    });
    expect(
      await methods.pairingReview({
        slug: 'ada',
        input: { kind: 'reject', id: crypto.randomUUID(), expectedRevision: 1 },
      }),
    ).toMatchObject({ ok: false, error: { code: 'permission-required' } });
  }
});

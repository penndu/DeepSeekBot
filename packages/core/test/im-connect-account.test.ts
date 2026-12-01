import type { Agent } from '@deepseek-ai/dsh-agent';
import { ToolCallId } from '@deepseek-ai/dsh-llm';
import { SessionId } from '@deepseek-ai/dsh-session';
import type { ToolRunContext } from '@deepseek-ai/dsh-tools';
import { afterEach, expect, it, vi } from 'vitest';
import { imConnectTool } from '../src/features/connectors/im-connect-tool.js';
import { OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { createOutboundMessaging } from '../src/messaging/outbound.js';
import type { MessagingAccount, MessagingProvider } from '../src/messaging/provider.js';
import { messagingPlatformIds } from '../src/messaging/platforms/index.js';
import { alice, cleanup, fixture } from './team-approvals-fixtures.js';
import {
  imConnectAccount,
  reconnectImConnectAccount,
} from '@botharness/host-client/im-connect-account';

afterEach(cleanup);

it.each(messagingPlatformIds)(
  'lists, binds, moves and refuses stale %s card choices through the Host',
  async (platform) => {
    const f = fixture(undefined, (database) =>
      createOutboundMessaging({
        database,
        isBotActive: () => true,
      }),
    );
    const messaging = f.externalMessaging;
    if (!messaging) throw new Error('Missing fixture Messaging service');
    const providerId = `dsh-im/${platform}`;
    const initial = {
      platform,
      ref: 'fixture-config-id',
      name: 'Fixture IM account',
      fingerprint: 'a'.repeat(64),
      connected: true,
    };
    let account: MessagingAccount | undefined;
    const readAccount = vi.fn(async () => (account ? [account] : []));
    const provider: MessagingProvider = {
      id: providerId,
      accounts: readAccount,
      targets: async () => [],
      async inspect() {
        throw new Error('No fixture target');
      },
      async send() {
        throw new Error('No fixture send');
      },
    };
    messaging.register(provider);
    f.registry.create({
      slug: 'move-target',
      displayName: 'Fixture destination',
      ownerHumanId: owner.humanId,
    });
    f.registry.create({
      slug: 'move-source',
      displayName: 'Fixture previous Bot',
      ownerHumanId: owner.humanId,
    });
    const host = { call: (method: string, args = {}) => f.invoke(owner, method, args) };
    let requestNumber = 0;
    const open = async (slug = 'move-target') => {
      const channel = f.channels.getOrCreateDm(owner, slug, f.registry.get(slug)?.displayName);
      if (!channel) throw new Error('Missing fixture DM');
      const sessionId = SessionId(`im-fixture-${++requestNumber}`);
      const callId = ToolCallId(`im-fixture-${requestNumber}`);
      f.ownership.claim({
        sessionId,
        botSlug: slug,
        rootRole: 'orchestrator',
        at: new Date().toISOString(),
      });
      const agent: Agent = Object.assign(Object.create(null), {
        session: { id: sessionId, header: { cwd: '/' }, snapshotEvents: () => [] },
      });
      const tool = imConnectTool({
        botSlug: slug,
        live: () => true,
        approval: () => f.toolApproval,
        core: {
          runtime: { toolApprovalOrigin: () => ({ kind: 'direct', channelId: channel.id }) },
          registry: f.registry,
          channels: f.channels,
          team: f.team,
          externalMessaging: messaging,
        },
      });
      const signal = AbortSignal.timeout(25_000);
      const call: ToolRunContext = {
        agent,
        callId,
        rootCallId: callId,
        signal,
        name: 'im_connect',
        arguments: { platform },
        token: Object.assign(Object.create(null), Symbol('im-fixture')),
        deferContext() {},
        concludeTurn() {},
      };
      const running = tool.execute({ platform }, call);
      const request = await vi.waitFor(() => {
        const found = f.toolApproval.requests(slug).find((notice) => notice.callId === callId);
        expect(found).toBeDefined();
        return found!;
      });
      const args = { channelId: channel.id, messageId: request.messageId };
      return {
        args,
        running,
        list: async () => {
          const found = await imConnectAccount(host, args.channelId, args.messageId);
          if (found.kind !== 'accounts') throw new Error('Expected a list');
          return found.choices;
        },
        select: (id: string, confirmMove?: true) =>
          imConnectAccount(host, args.channelId, args.messageId, {
            id,
            ...(confirmMove ? { confirmMove } : {}),
          }),
      };
    };

    const first = await open();
    expect(await first.list()).toEqual([]);
    expect(readAccount).toHaveBeenCalledTimes(1);
    await expect(
      f.invoke(owner, 'toolApprovalDecide', { ...first.args, outcome: 'allowed-once' }),
    ).rejects.toThrow();
    expect(f.toolApproval.requests('move-target')[0]?.allowAlways).toBe(false);
    for (const outcome of ['allowed-always-tool', 'allowed-always-exact', 'allowed-always-all']) {
      await expect(
        f.invoke(owner, 'toolApprovalDecide', { ...first.args, outcome }),
      ).rejects.toThrow();
    }
    await expect(f.invoke(alice, 'imConnectAccount', first.args)).rejects.toThrow();
    await expect(
      f.invoke(owner, 'imConnectAccount', { ...first.args, channelId: f.group.id }),
    ).rejects.toThrow();
    account = initial;
    const [listed] = await first.list();
    expect(listed?.state).toBe('available');
    expect(JSON.stringify(listed)).not.toContain(initial.fingerprint);
    expect(JSON.stringify(listed)).not.toContain(initial.ref);
    if (!listed) throw new Error('Expected a reusable account');
    account = { ...initial, connected: false };
    const [disconnected] = await first.list();
    expect(disconnected?.state).toBe('disconnected');
    if (!disconnected) throw new Error('Expected a disconnected account');
    await expect(first.select(listed.id)).rejects.toThrow();
    const reconnect = (fingerprint: string) =>
      reconnectImConnectAccount(
        {
          call: async (method, args = {}) => {
            if (method !== providerId) return host.call(method, args);
            expect(args).toEqual({ method: 'bot.reconnect', payload: { botId: initial.ref } });
            account = { ...initial, fingerprint };
            return {};
          },
        },
        first.args.channelId,
        first.args.messageId,
        disconnected.id,
      );
    await expect(reconnect(initial.fingerprint)).resolves.toMatchObject({
      choices: [expect.objectContaining({ id: listed.id, state: 'available' })],
    });
    account = { ...initial, connected: false };
    await expect(reconnect('d'.repeat(64))).rejects.toThrow('The listed IM account changed.');
    expect((await messaging.apps())[0]?.bindingId).toBeUndefined();
    account = { ...initial, fingerprint: 'b'.repeat(64) };
    await expect(first.select(listed.id)).rejects.toThrow();
    account = initial;
    expect(f.toolApproval.status('move-target', first.args.messageId)).toBe('pending');
    const other = await open('move-source');
    const [otherChoice] = await other.list();
    if (!otherChoice) throw new Error('Expected a reusable account on the second card');
    const race = await Promise.allSettled([
      first.select(listed.id),
      first.select(listed.id),
      other.select(otherChoice.id),
    ]);
    expect(race.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    const [winner] = await messaging.apps();
    const startingSlug = winner?.boundBotSlug;
    if (!startingSlug) throw new Error('Expected one winner');
    const winningRequest = startingSlug === 'move-target' ? first : other;
    const losingRequest = startingSlug === 'move-target' ? other : first;
    const nextSlug = startingSlug === 'move-target' ? 'move-source' : 'move-target';
    expect(await winningRequest.running).toEqual(expect.stringContaining('"status":"connected"'));
    expect(f.toolApproval.status(nextSlug, losingRequest.args.messageId)).toBe('pending');
    const [move] = await losingRequest.list();
    expect(move).toMatchObject({
      state: 'bound-elsewhere',
      botName: f.registry.get(startingSlug)?.displayName,
    });
    if (!move) throw new Error('Expected a move choice');
    await expect(losingRequest.select(move.id)).rejects.toThrow();
    expect((await messaging.apps())[0]?.boundBotSlug).toBe(startingSlug);
    expect(await losingRequest.select(move.id, true)).toEqual({ kind: 'accepted' });
    expect(await losingRequest.running).toEqual(expect.stringContaining('"status":"connected"'));
    const [moved] = await messaging.apps();
    expect(moved?.boundBotSlug).toBe(nextSlug);
    expect(moved?.bindingId).not.toBe(winner?.bindingId);

    const reopened = await open(nextSlug);
    const [own] = await reopened.list();
    if (own?.state !== 'bound-here') throw new Error('Expected the current binding');
    expect(await reopened.select(own.id)).toEqual({ kind: 'accepted' });
    expect(await reopened.running).toEqual(expect.stringContaining('"status":"connected"'));
    expect((await messaging.apps())[0]?.bindingId).toBe(moved?.bindingId);
  },
);

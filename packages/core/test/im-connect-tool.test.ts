import type { Agent } from '@deepseek-ai/dsh-agent';
import { SessionId } from '@deepseek-ai/dsh-session';
import { ToolCallId } from '@deepseek-ai/dsh-llm';
import type { ToolRunContext } from '@deepseek-ai/dsh-tools';
import { describe, expect, it, vi } from 'vitest';
import type { ChannelRecord } from '../src/channels/channel.js';
import { imCatalogFor } from '../src/features/connectors/im-catalog.js';
import { imConnectDirectTool, imConnectTool } from '../src/features/connectors/im-connect-tool.js';
import type { MessagingApp } from '../src/messaging/outbound-types.js';
import { OWNER_HUMAN_CONTEXT } from '../src/humans/context.js';
import { requiresHumanToolApproval } from '../src/workspaces/grant-execution.js';

const account: MessagingApp = {
  platform: 'weixin',
  providerId: 'dsh-im/weixin',
  connected: true,
  boundBotSlug: 'tob',
  ref: 'private-ref',
  fingerprint: 'private-fingerprint',
  name: 'QA WeChat',
  bindingId: 'test-binding',
};

describe('external messaging search', () => {
  it.each(['qq', 'weixin', 'feishu', 'discord', 'slack'] as const)(
    'guides the Owner through each saved account state for %s',
    (platform) => {
      const app = { ...account, platform, providerId: `dsh-im/${platform}` };
      const { boundBotSlug: _boundBotSlug, bindingId: _bindingId, ...unbound } = app;
      const read = (apps: MessagingApp[]) =>
        imCatalogFor({ query: 'IM', apps, setups: [], botSlug: 'tob' }).find(
          (entry) => entry.id === platform,
        );
      const cases = [
        { apps: [], state: 'none', next: /im_connect/ },
        { apps: [app], state: 'bound-here', next: /Already connected/ },
        {
          apps: [unbound],
          state: 'available',
          next: /reuse/i,
        },
        {
          apps: [{ ...app, boundBotSlug: 'another-bot' }],
          state: 'bound-elsewhere',
          next: /confirm/i,
        },
        { apps: [{ ...app, connected: false }], state: 'disconnected', next: /reconnect/i },
      ];
      for (const { apps, state, next } of cases) {
        const entry = read(apps);
        expect(entry).toMatchObject({ state, next: expect.stringMatching(next) });
        expect(JSON.stringify(entry)).not.toMatch(/private-|QA WeChat|another-bot/);
      }
    },
  );
  it('does not return platform results for unrelated app searches', () => {
    expect(
      imCatalogFor({ query: 'check my email', apps: [account], setups: [], botSlug: 'tob' }),
    ).toEqual([]);
  });
  it.each([
    ['怎么接入 QQ IM', 'qq'],
    ['接一个 QQ 群', 'qq'],
    ['微信接群', 'weixin'],
    ['微信', 'weixin'],
    ['飞书', 'feishu'],
    ['Lark', 'feishu'],
    ['Discord', 'discord'],
    ['Slack', 'slack'],
  ])('matches %s', (query, platform) => {
    expect(imCatalogFor({ query, apps: [], setups: [], botSlug: 'tob' })).toMatchObject([
      { kind: 'im', id: platform, connected: false, settings: expect.stringContaining('Settings') },
    ]);
  });

  it.each(['接群', '帮我接群', '接入群', '帮我接一个群', '接入群聊', 'connect a group chat'])(
    'lists every platform that can join a group for %s',
    (query) => {
      expect(
        imCatalogFor({ query, apps: [], setups: [], botSlug: 'tob' }).map(({ id }) => id),
      ).toEqual(expect.arrayContaining(['qq', 'feishu', 'discord', 'slack']));
      expect(imCatalogFor({ query, apps: [], setups: [], botSlug: 'tob' })).toHaveLength(4);
    },
  );

  it.each(['接口群组文档', 'group my tasks'])('does not treat %s as a group setup', (query) => {
    expect(imCatalogFor({ query, apps: [], setups: [], botSlug: 'tob' })).toEqual([]);
  });

  it('lists the supported platforms and private setup or connected next steps', () => {
    const catalog = imCatalogFor({
      query: 'IM',
      apps: [account],
      setups: [{ platform: 'feishu' }],
      botSlug: 'tob',
    });
    expect(catalog).toHaveLength(5);
    expect(catalog).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'weixin',
          connected: true,
          next: expect.stringContaining('Already connected'),
        }),
        expect.objectContaining({ id: 'feishu', next: expect.stringContaining('im_connect') }),
        expect.objectContaining({
          id: 'qq',
          steps: [
            expect.stringContaining('Settings'),
            expect.stringContaining('QR code'),
            expect.stringContaining('@mention'),
          ],
        }),
      ]),
    );
    expect(JSON.stringify(catalog)).not.toContain('private-');
  });
});

function fixture(
  channel: ChannelRecord = {
    type: 'dm',
    id: 'dm-tob',
    name: 'Tob',
    botSlug: 'tob',
    members: ['tob'],
    createdAt: '',
    updatedAt: '',
  },
  accounts: MessagingApp[] = [],
) {
  const untrack = vi.fn();
  const approval = {
    track: vi.fn(() => untrack),
    ask: vi.fn(async () => 'allowed-once' as const),
    executionGuard: () => () => true,
  };
  const sessionId = SessionId('test-session');
  const call: ToolRunContext = {
    name: 'im_connect',
    agent: { session: { id: sessionId } } as Agent,
    callId: ToolCallId('test-call'),
    rootCallId: ToolCallId('test-call'),
    token: Symbol('test-call') as ToolRunContext['token'],
    signal: new AbortController().signal,
    arguments: { platform: 'weixin', credential: 'secret-sentinel' },
    deferContext() {},
    concludeTurn() {},
  };
  const tool = imConnectTool({
    botSlug: 'tob',
    live: () => true,
    approval: () => approval,
    core: {
      runtime: { toolApprovalOrigin: () => ({ kind: 'turn', channelId: channel.id }) },
      channels: { get: () => channel },
      team: { ownerContext: () => OWNER_HUMAN_CONTEXT },
      registry: { get: () => undefined },
      externalMessaging: {
        apps: async () => accounts,
        setups: async () => [],
        snapshot: async () => ({ accounts, grants: [], sources: [], intents: [] }),
      },
    },
  });
  return {
    tool,
    approval,
    untrack,
    async execute(platform = 'weixin') {
      const result = await tool.execute({ platform }, call);
      if (typeof result !== 'string') throw new Error('Expected a JSON tool result');
      return result;
    },
  };
}

describe('IM setup approval', () => {
  it.each([
    ['qq', /@mention it/u],
    ['weixin', /WeChat direct message/u],
    ['feishu', /@mention it/u],
    ['discord', /@mention it/u],
    ['slack', /@mention it/u],
  ] as const)(
    'only gives remaining conversation instructions after connecting %s',
    async (platform, action) => {
      const apps = [{ ...account, platform, providerId: `dsh-im/${platform}` }];
      const result = JSON.parse(await fixture(undefined, apps).execute(platform));
      const catalog = imCatalogFor({ apps, setups: [], botSlug: 'tob' }).find(
        (entry) => entry.id === platform,
      );
      expect(result).toMatchObject({
        status: 'connected',
        steps: [expect.stringMatching(action)],
        next: expect.stringMatching(action),
      });
      expect(catalog).toMatchObject({
        state: 'bound-here',
        steps: [expect.stringMatching(action)],
        next: expect.stringMatching(action),
      });
      for (const text of [result, catalog]) {
        expect(JSON.stringify(text)).not.toMatch(
          /\bbind\b|authoriz(?:e|ing)|QR code|App Secret|Bot Token/iu,
        );
      }
    },
  );

  it('lets the tool validate the source and open its own approval without an outer approval', () => {
    expect(requiresHumanToolApproval('im_connect', { platform: 'qq' })).toBe(false);
  });
  it.each(['group', 'other-human'] as const)(
    'refuses %s before creating an approval',
    async (kind) => {
      const state = fixture({
        type: kind === 'group' ? 'group' : 'dm',
        id: 'test',
        name: 'Test',
        members: ['tob'],
        botSlug: 'tob',
        dmHumanId: 'another-human',
        createdAt: '',
        updatedAt: '',
      });
      expect(JSON.parse(await state.execute())).toMatchObject({
        status: 'owner-dm-required',
        next: expect.stringContaining('Host Owner'),
      });
      expect(state.approval.track).not.toHaveBeenCalled();
    },
  );

  it('uses the same tool for direct CLI and scopes the card payload to just the platform', async () => {
    const state = fixture(undefined, [account]);
    expect(imConnectDirectTool.name).toBe(state.tool.name);
    const result = await state.execute();
    expect(JSON.parse(result)).toMatchObject({
      status: 'connected',
      accountCount: 1,
      groups: [],
    });
    expect(result).not.toMatch(/private-|secret-sentinel|QA WeChat/);
    expect(state.approval.track).toHaveBeenCalledWith(
      expect.objectContaining({ arguments: { platform: 'weixin' } }),
      'each-use',
      false,
      undefined,
      undefined,
      expect.objectContaining({ requireExplicitApproval: true }),
    );
    expect(state.untrack).toHaveBeenCalledOnce();
  });

  it('requires canonical connected state after approval and offers a concrete next step', async () => {
    const state = fixture();
    expect(JSON.parse(await state.execute())).toMatchObject({
      status: 'account-not-bound',
      next: expect.stringContaining('diagnostics bundle'),
    });
  });
});

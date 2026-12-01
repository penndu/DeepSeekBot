import { createServer } from 'node:http';
import { Context } from '@deepseek-ai/cordis';
import type { PeerScope } from '@deepseek-ai/dsh-typert-protocol';
import { Peer } from '@deepseek-ai/dsh-client-connection';
import { TypertGatewayService } from '@deepseek-ai/dsh-api-gateway';
import { RemoteAccessService } from '@deepseek-ai/dsh-api-remote-access';
import { afterEach, expect, vi } from 'vitest';
import { z } from 'zod';
import { createCore } from '../src/plugin.js';
import { createBridgeMethodsForHumans } from '../src/bridge/methods.js';
import { registerBridge } from '../src/bridge/rpc.js';
import { humanContext, OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { attachOperationalModule } from '../src/database/owner.js';
import { DUMMY_PASSWORD_HASH } from '../src/team/password.js';
import { TeamService } from '../src/team/service.js';
import { memberPolicy } from '../src/features/team/member-remote-policy.js';
import { auditRecordSchema } from '../src/team/private-contract.js';
import { runBotCreateCli } from '../src/cli/bot-create-cli.js';
import { createTempRoot } from './helpers.js';
import { requestListener } from './async-listener.js';

export const alice = humanContext('alice');
export const bob = humanContext('bob');
export const carol = humanContext('carol');
const closes: Array<() => unknown | Promise<unknown>> = [];
afterEach(async () => {
  for (const close of closes.splice(0).reverse()) await close();
  vi.restoreAllMocks();
});
export const openedSchema = z.object({
  viewId: z.string(),
  object: z.object({ objectId: z.string() }),
  messages: z.array(z.object({ id: z.string(), body: z.string() })),
});
export const logSchema = z.object({
  records: z.array(auditRecordSchema),
  next: z.string().optional(),
});

export async function fixture() {
  let now = Date.parse('2026-11-15T00:00:00Z');
  const core = createCore({ dshHome: createTempRoot('private-audit-') });
  closes.push(async () => {
    await core.runtime.close();
    core.operationalDatabase.close();
  });
  const db = attachOperationalModule(core.operationalDatabase, 'team');
  db.transaction((sql) => {
    for (const human of [alice, bob, carol]) {
      sql
        .prepare("INSERT INTO humans VALUES (?, ?, 'active', ?)")
        .run(human.humanId, human.humanId, new Date(now).toISOString());
      sql.prepare("INSERT INTO human_roles VALUES (?, 'member')").run(human.humanId);
      sql
        .prepare('INSERT INTO member_credentials VALUES (?, ?, ?, ?, 0)')
        .run(human.humanId, human.humanId, JSON.stringify(DUMMY_PASSWORD_HASH), '[]');
    }
    sql.prepare('UPDATE team_settings SET enabled = 1').run();
  });
  for (const human of [owner, alice, bob, carol]) core.team.spaces.ensureAccount(human.humanId);
  const team = new TeamService(db, core.channels, {
    now: () => now,
    spaces: () => core.team.spaces,
  });
  team.privateAccess.bind({ registry: core.registry, memory: core.memory });
  const auditor = team.roles.create(owner, 'Auditor', ['privateContent.view', 'audit.view']).role;
  team.roles.set(owner, carol.humanId, ['member', auditor.roleId]);
  const bot = core.registry.create({
    slug: 'alice-bot',
    displayName: 'Alice Bot',
    description: 'private profile',
    ownerHumanId: alice.humanId,
  });
  expect(bot.ok).toBe(true);
  expect(
    core.registry.create({ slug: 'bob-bot', displayName: 'Bob Bot', ownerHumanId: bob.humanId }).ok,
  ).toBe(true);
  db.transaction((sql) =>
    sql
      .prepare("UPDATE persona_bots SET visibility_json=? WHERE slug='bob-bot'")
      .run(JSON.stringify({ kind: 'public', audience: { kind: 'everyone' } })),
  );
  const dm = core.channels.getOrCreateDm(alice, 'alice-bot', 'Alice Bot');
  const botDm = core.channels.getOrCreateBotDm(alice, 'alice-bot', 'bob-bot', 'Bot conversation');
  const group = core.channels.createGroup(alice, { name: 'Private group', members: [] });
  const humanDm = core.channels.getOrCreateHumanDm?.(alice, 'dm-humans-a-b', [
    alice.humanId,
    bob.humanId,
  ]);
  if (!dm || !botDm || !humanDm) throw new Error('missing-channel');
  for (const id of [botDm.id, dm.id, group.id, humanDm.id]) {
    for (let index = 0; index < 52; index++)
      await core.channels.appendMessage(alice, id, {
        id: 'message-' + index,
        at: new Date(now + index).toISOString(),
        author:
          id === botDm.id
            ? { kind: 'bot', slug: 'alice-bot' }
            : { kind: 'human', humanId: alice.humanId, displayName: 'alice' },
        body: 'private-' + index,
        ...(id === botDm.id
          ? { botCausation: { rootSourceEventId: 'root', parentSourceEventId: 'parent', hop: 1 } }
          : {}),
      });
  }
  const methods = createBridgeMethodsForHumans({ ...core, team });
  const ctx = new Context();
  ctx.provide('typert');
  ctx.set('typert', {
    local: { get: () => undefined, hasSeen: () => false },
    lookups: { definitions: () => [], get: () => undefined },
    resources: { entries: () => [] },
  });
  const access = new RemoteAccessService(ctx);
  access.registerPolicy('botharness-member', memberPolicy(team));
  const gateway = new TypertGatewayService(ctx, {});
  registerBridge(ctx, methods, undefined, undefined, team);
  const off = team.bindRuntime({
    createPeer: (principal) => new Peer(ctx, { principal }),
    invalidate: () => access.invalidate(),
    urls: () => [],
  });
  closes.push(async () => {
    await off();
    await ctx.fiber.dispose();
  });
  const ownerPeer = new Peer(ctx, { principal: { kind: 'owner' } });
  const invoke = (
    method: string,
    args: Record<string, unknown> = {},
    peer: PeerScope = ownerPeer,
  ) => gateway.invoke({ namespace: 'botharness', method, args, peer });
  const targets = [
    { kind: 'bot', objectId: 'alice-bot' },
    { kind: 'channel', objectId: group.id },
    { kind: 'dm', objectId: dm.id },
    { kind: 'dm', objectId: humanDm.id },
    { kind: 'bot-dm', objectId: botDm.id },
  ];
  const log = () => logSchema.parse(team.privateAccess.log(owner, {}));
  return {
    core,
    team,
    db,
    targets,
    methods,
    invoke,
    log,
    advance: () => {
      now += 30 * 60 * 1000;
    },
  };
}

export async function cliHost(f: Awaited<ReturnType<typeof fixture>>) {
  const server = createServer(
    requestListener(async (request, response) => {
      if (request.method === 'GET') {
        response.writeHead(302, { 'set-cookie': 'authority=owner; HttpOnly', location: '/' }).end();
        return;
      }
      if (request.headers.cookie !== 'authority=owner') {
        response.writeHead(401).end();
        return;
      }
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(Buffer.from(chunk));
      const input = z
        .object({
          method: z.string(),
          args: z.record(z.string(), z.unknown()).optional(),
          payload: z.object({ args: z.record(z.string(), z.unknown()) }).optional(),
          rpcId: z.unknown().optional(),
          username: z.string().optional(),
        })
        .parse(JSON.parse(Buffer.concat(chunks).toString()));
      try {
        const value =
          input.username === undefined
            ? await f.invoke(input.method.replace('botharness/', ''), input.payload?.args ?? {})
            : await f.team.asMember(input.username, (peer) =>
                f.invoke(input.method, input.args ?? {}, peer),
              );
        response.setHeader('content-type', 'application/json');
        response.end(
          JSON.stringify(
            input.username === undefined
              ? { type: 'server-response', rpcId: input.rpcId, result: { ok: true, value } }
              : { ok: true, value },
          ),
        );
      } catch (error) {
        const failure = z
          .object({ code: z.string(), message: z.string(), details: z.unknown().optional() })
          .parse(error);
        response.setHeader('content-type', 'application/json');
        response.end(
          JSON.stringify(
            input.username === undefined
              ? {
                  type: 'server-response',
                  rpcId: input.rpcId,
                  result: { ok: false, error: failure },
                }
              : { ok: false, error: failure },
          ),
        );
      }
    }),
  );
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  closes.push(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('missing-port');
  return async (argv: string[]) => {
    const output: string[] = [];
    const status = await runBotCreateCli(argv, {
      env: {
        DEEPSEEKBOT_HOST: `http://127.0.0.1:${address.port}`,
        DEEPSEEKBOT_HOST_TOKEN: 'test-secret',
      },
      stdout: (line) => output.push(line),
      stderr: () => {},
    });
    expect(output).toHaveLength(1);
    expect(output[0]).not.toContain('test-secret');
    return { status, output: JSON.parse(output[0] ?? '{}') };
  };
}

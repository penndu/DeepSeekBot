import { Context } from '@deepseek-ai/cordis';
import LocalCredentialProvider from '@deepseek-ai/dsh-credentials-local';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CloudConnections } from '../src/cloud/connections.js';
import { publicInstance } from '../src/cloud/instance-contract.js';
import { createCloudProvider } from '../src/cloud/provider.js';
import { CloudTransport, connectionFor } from '../src/cloud/transport.js';
import { attachOperationalModule } from '../src/database/owner.js';
import { senderAdmission, sourceAdmission } from '../src/messaging/permissions/index.js';
import type { MessagingInboundEvent, MessagingProvider } from '../src/messaging/provider.js';
import { createCore } from '../src/plugin.js';
import { createTempRoot } from './helpers.js';

const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
  vi.useRealTimers();
  for (const close of cleanup.splice(0).reverse()) await close();
});

const credential = {
  version: 1 as const,
  config: publicInstance({
    instanceId: 'uat-test',
    environment: 'uat',
    server: 'https://uat.example.test',
    clientId: 'client_test',
    issuer: 'https://api.workos.com/user_management/client_test',
    authkitDomain: 'test-staging.authkit.app',
  }),
  organizationId: 'org_test',
  channelId: 'ch_' + 'a'.repeat(64),
  actorId: 'ag_' + 'b'.repeat(64),
  ownerUserId: 'user_owner',
  name: 'Test',
  operationId: 'cloud-admission-0001',
  secret: 'c'.repeat(64),
};
const connection = connectionFor(credential);
const delegate = 'ag_' + 'f'.repeat(64);
type Event = Omit<MessagingInboundEvent, 'text'>;

async function cloudHost(
  dshHome = createTempRoot('cloud-admission-'),
  turn: () => Promise<void> = async () => {},
) {
  const ctx = new Context();
  const fiber = ctx.plugin(LocalCredentialProvider, {
    path: join(dshHome, '.credentials.yaml'),
    watch: false,
  });
  await fiber.await();
  const runs: string[] = [];
  const core = createCore({
    dshHome,
    agents: {
      async runOrchestrator(run) {
        runs.push(run.bot.slug);
        await turn();
      },
      async runAssignment() {},
      requestAssignment() {
        return { delivery: 'steer' };
      },
      async stopAssignment() {},
      async close() {},
    },
  });
  const port = attachOperationalModule(core.operationalDatabase, 'messaging');
  const owner = new CloudConnections(
    port,
    () => ctx.credentials,
    new CloudTransport(async (url) =>
      String(url).endsWith('/.well-known/open-cloud-groups')
        ? Response.json(credential.config)
        : Response.json({
            organizationId: credential.organizationId,
            channelId: credential.channelId,
            agent: {
              actorId: credential.actorId,
              ownerUserId: credential.ownerUserId,
              name: 'Test',
              kind: 'agent',
              state: 'active',
              historyAfter: 12,
            },
          }),
    ),
  );
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    core.externalMessaging.close();
    await core.runtime.close();
    await owner.close();
    core.operationalDatabase.close();
    await fiber.dispose();
  };
  cleanup.push(close);
  return { core, port, owner, runs, close, dshHome };
}

type Consumer = Parameters<NonNullable<MessagingProvider['consume']>>[0];
function connect({ core, owner }: Awaited<ReturnType<typeof cloudHost>>) {
  const consumers: Consumer[] = [];
  const provider = createCloudProvider(owner);
  core.externalMessaging.register({
    ...provider,
    async consume(input) {
      consumers.push(input);
      return () => {};
    },
  });
  return { provider, consumers };
}

async function fixture(turn?: () => Promise<void>) {
  const host = await cloudHost(undefined, turn);
  const { core, owner } = host;
  await owner.import(credential);
  owner.setPolicy(connection.id, 1, {
    allowedUsers: ['user_original'],
    forwardTargets: [],
    environment: 'host-b',
  });
  core.registry.create({ slug: 'cloud-b', displayName: 'Cloud B' });
  core.registry.create({ slug: 'other-bot', displayName: 'Other' });
  const { provider, consumers } = connect(host);
  const identity = await core.externalMessaging.identity('cloud-b', {
    kind: 'bind',
    providerId: provider.id,
    accountRef: connection.id,
    fingerprint: connection.fingerprint,
  });
  await vi.waitFor(() => expect(consumers).toHaveLength(1));
  return { ...host, identity, consumer: consumers[0]! };
}

function work(over: Record<string, unknown> = {}) {
  return {
    version: 1 as const,
    requestId: 'wr_' + 'd'.repeat(64),
    channelId: credential.channelId,
    requesterUserId: 'user_original',
    targetActorId: credential.actorId,
    capability: 'health-check' as const,
    createdAt: new Date(Date.now() - 1000).toISOString(),
    expiresAt: new Date(Date.now() + 240_000).toISOString(),
    ...over,
  };
}
const delegation = {
  parentRequestId: 'wr_' + 'e'.repeat(64),
  actorId: delegate,
  hops: 1 as const,
};

function event(over: Partial<Event> = {}): Event {
  return {
    version: 1,
    channel: 'tob',
    botId: connection.id,
    fingerprint: connection.fingerprint,
    eventId: '13',
    messageId: 'm13',
    actor: { kind: 'user', id: 'user_original' },
    conversation: { kind: 'group', id: credential.channelId },
    mentions: [],
    mentionedAccount: true,
    at: new Date().toISOString(),
    reply: { messageId: 'm13', conversationId: credential.channelId, actorId: 'user_original' },
    replay: { kind: 'provider-redelivery', resumeCursor: false, gapPossible: true },
    cloudWork: work(),
    ...over,
  } as Event;
}

let stored = 0;
function verdicts(f: Awaited<ReturnType<typeof fixture>>, value: Event, bot = 'cloud-b') {
  const id = `stored-${++stored}`;
  f.port.transaction((db) =>
    db
      .prepare(
        "INSERT INTO source_events (source_event_id, source_kind, bot_slug, body, created_at, payload_json) VALUES (?, 'bridge-message', ?, 'x', ?, ?)",
      )
      .run(
        id,
        bot,
        new Date().toISOString(),
        JSON.stringify({ external: { event: { ...value, text: 'x' } } }),
      ),
  );
  return f.port.read((db) => ({
    sender: senderAdmission(db, bot, value),
    source: sourceAdmission(db, bot, id),
  }));
}

type Row = {
  name: string;
  arrange?: (f: Awaited<ReturnType<typeof fixture>>) => unknown;
  event?: () => Event;
  bot?: string;
};
const rows: Row[] = [
  { name: 'allowed requester' },
  {
    name: 'delegated agent',
    event: () =>
      event({ actor: { kind: 'agent', id: delegate }, cloudWork: work({ delegation }) } as never),
  },
  {
    name: 'delegated work from another agent',
    event: () =>
      event({
        actor: { kind: 'agent', id: 'ag_' + '9'.repeat(64) },
        cloudWork: work({ delegation }),
      } as never),
  },
  {
    name: 'actor is not the requester',
    event: () => event({ actor: { kind: 'user', id: 'user_other' } }),
  },
  {
    name: 'requester not in allowedUsers',
    event: () =>
      event({
        actor: { kind: 'user', id: 'user_other' },
        cloudWork: work({ requesterUserId: 'user_other' }),
      } as never),
  },
  {
    name: 'expired work',
    event: () =>
      event({
        cloudWork: work({
          createdAt: new Date(Date.now() - 120_000).toISOString(),
          expiresAt: new Date(Date.now() - 60_000).toISOString(),
        }),
      } as never),
  },
  {
    name: 'work for another channel',
    event: () => event({ cloudWork: work({ channelId: 'ch_' + '1'.repeat(64) }) } as never),
  },
  {
    name: 'work for another actor',
    event: () => event({ cloudWork: work({ targetActorId: delegate }) } as never),
  },
  { name: 'no work', event: () => event({ cloudWork: undefined } as never) },
  { name: 'no mention', event: () => event({ mentionedAccount: false }) },
  { name: 'fingerprint mismatch', event: () => event({ fingerprint: '0'.repeat(64) }) },
  {
    name: 'conversation mismatch',
    event: () => event({ conversation: { kind: 'group', id: 'ch_' + '1'.repeat(64) } }),
  },
  {
    name: 'direct message',
    event: () => event({ conversation: { kind: 'dm', id: credential.channelId } }),
  },
  { name: 'unknown connection', event: () => event({ botId: 'unknown' }) },
  { name: 'another Bot', bot: 'other-bot' },
  {
    name: 'policy withdrawn',
    arrange: (f) =>
      f.owner.setPolicy(connection.id, 2, {
        allowedUsers: [],
        forwardTargets: [],
        environment: 'host-b',
      }),
  },
  {
    name: 'connection inactive',
    arrange: (f) =>
      f.port.transaction((db) =>
        db.prepare('UPDATE cloud_connections SET active = 0 WHERE id = ?').run(connection.id),
      ),
  },
  {
    name: 'binding revoked',
    arrange: (f) =>
      f.port.transaction((db) =>
        db
          .prepare('UPDATE messaging_bindings SET revoked_at = ? WHERE id = ?')
          .run(new Date().toISOString(), f.identity.id),
      ),
  },
  {
    name: 'identity disabled',
    arrange: (f) =>
      f.port.transaction((db) =>
        db.prepare('UPDATE messaging_bindings SET enabled = 0 WHERE id = ?').run(f.identity.id),
      ),
  },
];

describe('Cloud admission', () => {
  it.each(rows)('$name', async ({ arrange, event: value, bot }) => {
    const f = await fixture();
    await arrange?.(f);
    expect(verdicts(f, (value ?? event)(), bot)).toMatchSnapshot();
  });

  it('leaves ordinary platforms to their own sender policy', async () => {
    const f = await fixture();
    const ordinary = event({ channel: 'feishu', cloudWork: undefined } as never);
    expect(verdicts(f, ordinary)).toMatchSnapshot();
  });

  it('grants no interaction capability', async () => {
    const f = await fixture();
    expect(verdicts(f, event())).toEqual({ sender: 'wake', source: 'wake' });
    for (const capability of ['approve', 'reject', 'answer', 'review-pairing'] as const)
      expect(() =>
        f.core.externalMessaging.pairing.assert(
          'cloud-b',
          f.identity.id,
          'user_original',
          capability,
        ),
      ).toThrow('pairing-unauthorized');
  });

  it('keeps two cores in one process apart', async () => {
    const first = await fixture();
    const second = await fixture();
    expect(verdicts(second, event())).toEqual({ sender: 'wake', source: 'wake' });
    await first.close();
    expect(verdicts(second, event())).toEqual({ sender: 'wake', source: 'wake' });
  });

  it('keeps a pending admission through a restart', async () => {
    let started!: () => void;
    let fail!: (error: Error) => void;
    const running = new Promise<void>((resolve) => (started = resolve));
    const held = new Promise<void>((_resolve, reject) => (fail = reject));
    held.catch(() => undefined);
    const f = await fixture(async () => {
      started();
      await held;
    });
    const deliver = async (sequence: number, letter: string) =>
      f.consumer.onEvent(
        {
          ...event({
            eventId: String(sequence),
            messageId: `m${sequence}`,
            cloudWork: work({ requestId: 'wr_' + letter.repeat(64) }),
            reply: {
              messageId: `m${sequence}`,
              conversationId: credential.channelId,
              actorId: 'user_original',
            },
          } as never),
          text: `Cloud work ${sequence}`,
        },
        f.consumer.signal,
      );
    const states = (port: typeof f.port) =>
      port.read((db) =>
        db
          .prepare(
            "SELECT json_extract(e.payload_json, '$.external.event.eventId') AS event, a.attempt_state AS state, a.ignored_at AS ignored FROM inbox_admissions a JOIN source_events e USING (source_event_id) WHERE a.bot_slug = 'cloud-b' AND e.source_kind = 'bridge-message' ORDER BY event",
          )
          .all(),
      );
    await deliver(21, '1');
    await running;
    await deliver(22, '2');
    const before = states(f.port);
    fail(new Error('Host stopped'));
    await f.close();
    const reopened = await cloudHost(f.dshHome);
    const { consumers } = connect(reopened);
    await vi.waitFor(() => expect(consumers).toHaveLength(1));
    await vi.waitFor(() =>
      expect(states(reopened.port)).toEqual([
        { event: '21', state: 'handled', ignored: null },
        { event: '22', state: 'handled', ignored: null },
      ]),
    );
    await reopened.core.runtime.whenIdle();
    expect({ before, runs: reopened.runs.length > 0 }).toEqual({
      before: [
        { event: '21', state: 'running', ignored: null },
        { event: '22', state: 'pending', ignored: null },
      ],
      runs: true,
    });
  });
});

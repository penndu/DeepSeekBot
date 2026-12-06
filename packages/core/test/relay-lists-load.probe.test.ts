import { it, vi } from 'vitest';
import { createHostRequests } from '@botharness/host-client/client-requests';
import { readChannels } from '@botharness/host-client/channel-management';
import { sessionTranscript } from '@botharness/host-client/session-detail';
import { ownedSessions } from '@botharness/host-client/session-model';
import {
  readAllExternalContacts,
  readExternalContacts,
} from '@botharness/host-client/external-contacts';
import { readHumanAvatars } from '@botharness/host-client/human-profile';
import { readProfileActivity } from '@botharness/host-client/profile-activity';
import { readImportableSessions } from '@botharness/host-client/session-bot';
import { relayPhoneFixture } from './relay-load-fixture.js';
import {
  assignmentFixture,
  channelFixture,
  humanAvatarFixture,
  humanAvatarIds,
  importableSessionFixture,
  ownedSessionFixture,
  profileActivityFixture,
  transcriptFixture,
  type ListSurfaceFixture,
} from './relay-list-fixtures.js';
import { contactFixture } from './relay-contact-fixture.js';
import { cleanup as closeContactCores } from './messaging-default-traffic-fixtures.js';

const mapping = vi.hoisted((): { relay: string } => ({ relay: '' }));
vi.mock('ws', async (original) => {
  const actual = await original<typeof import('ws')>();
  return {
    ...actual,
    WebSocket: class extends actual.WebSocket {
      constructor(url: string | URL, options?: import('ws').ClientOptions) {
        super(String(url).replace('wss://relay.example.com', mapping.relay), options);
      }
    },
  };
});

const probe = process.env.BOTHARNESS_RELAY_PROBE;

type Host = { call(method: string, args?: Record<string, unknown>): Promise<unknown> };

type Run = (host: Host, mode: string, first: () => void) => Promise<number>;

const SURFACES: Record<
  string,
  {
    sizes: string;
    modes: string;
    fixture(size: string): ListSurfaceFixture | Promise<ListSurfaceFixture>;
    run: Run;
  }
> = {
  transcript: {
    sizes: 'typical-200,heavy-zh-200,max-zh-200,heavy-zh-5000',
    modes: 'full',
    fixture: transcriptFixture,
    run: async (host, mode, first) => {
      const transcript = await sessionTranscript(host, 'probe', 'session-probe', {
        ...(mode === 'full' ? {} : { maxBytes: Number(mode.replace('page-', '')) * 1024 }),
      });
      first();
      return transcript.items.length;
    },
  },
  assignments: {
    sizes: '500,2000,5000,10000',
    modes: 'full',
    fixture: assignmentFixture,
    run: async (host, mode, first) => {
      if (mode === 'full') {
        const answer = (await host.call('assignments', { slug: 'probe' })) as {
          assignments: unknown[];
        };
        first();
        return answer.assignments.length;
      }
      const limit = Number(mode.replace('page-', '').replace('-all', ''));
      let shown = 0;
      let cursor: string | undefined;
      do {
        const page = (await host.call('assignments', {
          slug: 'probe',
          limit,
          ...(cursor === undefined ? {} : { cursor }),
        })) as { assignments: unknown[]; nextCursor?: string };
        if (shown === 0) first();
        shown += page.assignments.length;
        cursor = page.nextCursor;
      } while (cursor !== undefined && mode.endsWith('-all'));
      return shown;
    },
  },
  channels: {
    sizes: '200,500,1000,2000',
    modes: 'full,paged,preview',
    fixture: channelFixture,
    run: async (host, mode, first) => {
      const channels = await readChannels(host, {
        ...(mode === 'full' ? {} : mode === 'paged' ? { paged: true } : { preview: true }),
        onPage: first,
      });
      first();
      return channels.length;
    },
  },
  sessions: {
    sizes: '600,1000,5000',
    modes: 'before,web,phone',
    fixture: ownedSessionFixture,
    run: async (host, mode, first) => {
      if (mode === 'before') {
        const answer = (await host.call('sessions', { slug: 'probe', includeTitles: true })) as {
          sessions: unknown[];
        };
        first();
        return answer.sessions.length;
      }
      const rows = await ownedSessions(host, 'probe', mode === 'phone' ? true : undefined, {
        ...(mode === 'web' ? { includeArchived: true } : {}),
        onPage: first,
      });
      first();
      return rows.length;
    },
  },
  contacts: {
    sizes: '1000,2000,5000',
    modes: 'before,page,all',
    fixture: contactFixture,
    run: async (host, mode, first) => {
      if (mode === 'before') {
        const answer = (await host.call('externalContacts', { query: {} })) as {
          contacts: unknown[];
        };
        first();
        return answer.contacts.length;
      }
      if (mode === 'page') {
        const page = await readExternalContacts(host, { status: 'all', limit: 100 });
        first();
        return page.contacts.length;
      }
      const all = await readAllExternalContacts(host, {});
      first();
      return all.length;
    },
  },
  avatars: {
    sizes: '64x30,64x96',
    modes: 'batch,old',
    fixture: humanAvatarFixture,
    run: async (host, mode, first) => {
      const size = process.env.PROBE_AVATAR_SIZE ?? '64x30';
      if (mode === 'old') {
        const answer = (await host.call('humanAvatars', { humanIds: humanAvatarIds(size) })) as {
          avatars: unknown[];
        };
        first();
        return answer.avatars.length;
      }
      const images = await readHumanAvatars(host, humanAvatarIds(size), first);
      first();
      return images.length;
    },
  },
  activity: {
    sizes: '26w-4-2,26w-8-6,104w-8-6',
    modes: 'read',
    fixture: profileActivityFixture,
    run: async (host, _mode, first) => {
      const activity = await readProfileActivity(host, { channelId: 'dm-probe', weeks: 26 });
      first();
      return activity.modelUsageRows?.length ?? 0;
    },
  },
  picker: {
    sizes: '1200,3000',
    modes: 'before,picker',
    fixture: importableSessionFixture,
    run: async (host, mode, first) => {
      if (mode === 'before') {
        const answer = (await host.call('sessionList', { source: 'native', queryVersion: 1 })) as {
          sessions: unknown[];
        };
        first();
        return answer.sessions.length;
      }
      const rows = await readImportableSessions(host, first);
      first();
      return rows.length;
    },
  },
};

it.runIf(probe)(
  'benchmarks relay-fetched lists over the private relay',
  async () => {
    let fixture: ListSurfaceFixture | undefined;
    let hostMs = 0;
    let bytes = 0;
    const realFetch = globalThis.fetch;
    const phone = await relayPhoneFixture({
      ...(process.env.BOTHARNESS_TEST_GO_RELAY
        ? { binary: process.env.BOTHARNESS_TEST_GO_RELAY }
        : {}),
      phoneLink: {
        bytesPerSecond: Number(process.env.PHONE_BPS ?? 300_000),
        latencyMs: Number(process.env.PHONE_LATENCY ?? 60),
      },
      mapRelay: (url) => (mapping.relay = url),
      stubFetch: (map) =>
        vi.stubGlobal('fetch', (url: string, init: RequestInit) => realFetch(map(url), init)),
      handler: (request, body, response) => {
        void (async () => {
          const call = JSON.parse(body) as {
            rpcId: string;
            payload: { args: Record<string, unknown> };
          };
          const method = request.url?.split('/').at(-1) ?? '';
          const started = performance.now();
          const result = (await fixture?.answer(method, call.payload.args)) ?? {
            ok: true,
            value: {},
          };
          hostMs += performance.now() - started;
          const text = JSON.stringify({ type: 'server-response', rpcId: call.rpcId, result });
          bytes += Buffer.byteLength(text);
          response.setHeader('content-type', 'application/json');
          response.end(text);
        })();
      },
    });
    const rows: string[] = [];
    try {
      for (const name of (process.env.PROBE_SURFACES ?? 'transcript,assignments,channels').split(
        ',',
      )) {
        const surface = SURFACES[name];
        if (surface === undefined) throw new Error(`unknown surface ${name}`);
        for (const size of (process.env.PROBE_SIZES ?? surface.sizes).split(',')) {
          if (name === 'avatars') process.env.PROBE_AVATAR_SIZE = size;
          fixture = await surface.fixture(size);
          const known = surface.modes.split(',');
          const modes = process.env.PROBE_MODES?.split(',').filter(
            (mode) => known.includes(mode) || mode.startsWith('page-'),
          );
          for (const mode of modes ?? known) {
            const carrier = phone.dial();
            const requests = createHostRequests(
              { routes: [phone.origin], credential: 'probe', carrier },
              carrier,
              {},
              {
                'content-type': 'application/json',
                ...(process.env.PROBE_APP_VERSION
                  ? { 'x-tobs-app-version': process.env.PROBE_APP_VERSION }
                  : {}),
              },
              10_000,
              { route: phone.origin },
            );
            await requests.call('ping', {}).catch(() => {});
            hostMs = 0;
            bytes = 0;
            const started = performance.now();
            let first = 0;
            let shown = 0;
            let outcome = 'ok';
            try {
              shown = await surface.run(requests.host, mode, () => {
                if (first === 0) first = performance.now() - started;
              });
            } catch (error) {
              const failure = error as Error & { reason?: string; cause?: unknown };
              outcome = `FAILED: ${failure.message}${failure.reason ? ` (route ${failure.reason})` : ''}${failure.cause instanceof Error ? ` (cause ${failure.cause.message})` : ''}`;
            }
            const total = performance.now() - started;
            rows.push(
              `| ${name} | ${size} | ${mode} | ${first === 0 ? '—' : Math.round(first)} | ${Math.round(total)} | ${(bytes / 1024).toFixed(0)} | ${Math.round(hostMs)} | ${shown} | ${outcome} |`,
            );
            carrier.close?.();
          }
        }
      }
      process.stdout.write(
        `\n| surface | size | mode | first content ms | total ms | answer KiB | Host ms | rows | outcome |\n|---|---|---|---|---|---|---|---|---|\n${rows.join('\n')}\n`,
      );
    } finally {
      await phone.close();
      await closeContactCores();
      vi.unstubAllGlobals();
    }
  },
  3_600_000,
);

import fc from 'fast-check';
import { expect, it, vi } from 'vitest';
import {
  readVisibleSessionRows,
  sessionAccessKey,
} from '../src/features/sessions/session-list-rows.js';
import { privateBotRegistry } from '../src/features/team/private-bot-registry.js';
import { OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { alice, bob, carol, fixture } from './team-bot-visibility-fixtures.js';

const HUMANS = [alice, bob, carol, owner];
const BOTS = ['alice-bot', 'bob-bot', 'owner-bot', 'spare-bot'];

const slug = fc.constantFrom(...BOTS);
const human = fc.integer({ min: 0, max: HUMANS.length - 1 });
const step = fc.oneof(
  fc.record({ kind: fc.constant('own' as const), slug, human }),
  fc.record({ kind: fc.constant('dm' as const), slug, human }),
  fc.record({ kind: fc.constant('undm' as const), slug }),
  fc.record({ kind: fc.constant('rename' as const), slug }),
  fc.record({ kind: fc.constant('public' as const), slug }),
  fc.record({ kind: fc.constant('role' as const), human }),
  fc.record({ kind: fc.constant('session' as const), slug }),
  fc.record({ kind: fc.constant('message' as const) }),
);

it(
  'changes the Session access key exactly when the visible Bots change',
  { timeout: 120_000 },
  async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 14 }), async (steps) => {
        const sessions = new Map(BOTS.map((bot) => [`root-${bot}`, bot]));
        const service = {
          list: vi.fn(async () =>
            [...sessions.keys()].map((sessionId) => ({
              sessionId,
              running: false,
              lastPromptAt: null,
              updatedAt: 1,
            })),
          ),
          read: vi.fn(),
          isRoot: vi.fn(),
          send: vi.fn(),
          answer: vi.fn(),
        };
        const f = fixture({ nativeSessions: service });
        f.registry.create({ slug: 'spare-bot', displayName: 'Spare', ownerHumanId: carol.humanId });
        const claim = (sessionId: string, botSlug: string) =>
          f.ownership.claim({
            sessionId,
            botSlug,
            rootRole: 'orchestrator',
            at: '2026-12-01T00:00:00Z',
          });
        for (const [sessionId, bot] of sessions) claim(sessionId, bot);
        const group = f.channels.createGroup(owner, { name: 'Room', members: ['owner-bot'] });
        const scope = (who: typeof alice) => ({
          human: who,
          deps: {
            nativeSessions: service,
            ownership: f.ownership,
            registry: privateBotRegistry(f.registry, who),
            team: f.team,
          },
          globalRegistry: f.registry,
          owner: false,
        });
        const observe = async (who: typeof alice) => {
          const read = await readVisibleSessionRows(scope(who), {
            source: 'all',
            includeArchived: true,
            withSources: true,
          });
          const bots = new Set(
            read?.sessions.flatMap((row) =>
              row.source.kind === 'bot' ? [row.source.botSlug] : [],
            ),
          );
          return { bots: [...bots].sort().join(), key: sessionAccessKey(scope(who)) };
        };
        let before = await Promise.all([alice, bob, carol].map(observe));
        for (const [index, next] of steps.entries()) {
          if (next.kind === 'own') {
            const { humanId } = HUMANS[next.human]!;
            f.db.transaction((db) =>
              db
                .prepare(
                  "UPDATE persona_bots SET owner_human_id = ?, body = json_set(body, '$.ownerHumanId', ?) WHERE slug = ?",
                )
                .run(humanId, humanId, next.slug),
            );
          } else if (next.kind === 'dm')
            f.channels.getOrCreateDm(HUMANS[next.human]!, next.slug, next.slug);
          else if (next.kind === 'undm')
            f.db.transaction((db) =>
              db
                .prepare(
                  "UPDATE channel_records SET record_json = json_remove(record_json, '$.dmHumanId') WHERE json_extract(record_json, '$.botSlug') = ?",
                )
                .run(next.slug),
            );
          else if (next.kind === 'rename')
            f.registry.update(next.slug, { displayName: `Name ${index}` });
          else if (next.kind === 'public')
            f.db.transaction((db) =>
              db
                .prepare('UPDATE persona_bots SET visibility_json = ? WHERE slug = ?')
                .run(JSON.stringify({ kind: 'public', audience: { kind: 'everyone' } }), next.slug),
            );
          else if (next.kind === 'role') {
            const { humanId } = HUMANS[next.human]!;
            const role = f.team.roles.create(owner, `Role ${index}`, ['channels.create']).role;
            if (humanId !== owner.humanId)
              f.team.roles.set(owner, humanId, [role.roleId, 'member']);
          } else if (next.kind === 'session') {
            sessions.set(`extra-${index}`, next.slug);
            claim(`extra-${index}`, next.slug);
          } else
            await f.channels.appendMessage(owner, group.id, {
              id: `m-${index}`,
              at: '2026-12-01T00:00:00Z',
              author: { kind: 'human' },
              body: 'unrelated',
            });
          const after = await Promise.all([alice, bob, carol].map(observe));
          for (const [who, current] of after.entries())
            expect(current.key === before[who]!.key, `${next.kind} for ${who}`).toBe(
              current.bots === before[who]!.bots,
            );
          before = after;
        }
        expect(sessionAccessKey({ ...scope(owner), owner: true })).toBeUndefined();
      }),
      { numRuns: 25 },
    );
  },
);

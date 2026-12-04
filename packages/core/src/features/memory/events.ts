import type { DatabaseSync } from 'node:sqlite';
import { setImmediate } from 'node:timers/promises';
import type { PersonaBotRegistry } from '../../bots/registry.js';
import type { OperationalDatabaseModulePort } from '../../database/owner.js';
import {
  MemoryAcceptError,
  type MemoryChangeDelta,
  type MemoryChangeScan,
} from '../../memory/accepted.js';
import type { MemoryService } from '../../memory/service.js';
import {
  recordSchedulingDiagnostic,
  schedulingIdentity,
  withinSchedulingScan,
} from '../../process/scheduling-diagnostics.js';
import type { PromptText } from '../../prompts/prompt-parts.js';
import { renderInbox, type InboxUnit } from '../../runtime/inbox-render.js';

interface MemoryInboxRow {
  source_event_id: string;
  source_kind: 'memory-change';
  assignment_session_id: string | null;
  body: string;
  created_at: string;
  expects_reply: number;
  continuity_key: null;
  activity: null;
}

interface ActiveMemoryEvents {
  eventIds: string[];
  preserveObservation: boolean;
}

export function createMemoryEvents({
  database,
  registry,
  memory,
  now,
  createEventId,
  insertMemoryChange,
  coalesceInbox,
  promptText,
  setObserved,
  trackSteer,
  warn,
}: {
  database: OperationalDatabaseModulePort;
  registry: Pick<PersonaBotRegistry, 'list'>;
  memory: Partial<Pick<MemoryService, 'scanChanges' | 'scanChangesAsync'>> | undefined;
  now: () => Date;
  createEventId: () => string;
  insertMemoryChange: (
    database: DatabaseSync,
    sourceEventId: string,
    botSlug: string,
    change: MemoryChangeDelta,
  ) => void;
  coalesceInbox: (rows: MemoryInboxRow[]) => InboxUnit[];
  promptText: (botSlug: string) => PromptText;
  setObserved: (eventIds: string[], at: string | null) => void;
  trackSteer: (settlement: Promise<void>) => void;
  warn: ((message: string) => void) | undefined;
}) {
  const steerMemoryScans = new Map<string, { again: boolean; done: Promise<void> }>();
  let startupScans: Promise<void> | undefined;
  const activeStartupScans = new Map<string, Promise<void>>();
  let startupPause: { promise: Promise<void>; resume(): void; holders: number } | undefined;

  function admitMemoryChange(botSlug: string, change: MemoryChangeDelta): string {
    const sourceEventId = createEventId();
    database.transaction(
      (db) => insertMemoryChange(db, sourceEventId, botSlug, change),
      ['source-event', 'bot-inbox'],
    );
    return sourceEventId;
  }

  function recordMemoryObservation(botSlug: string, scan: MemoryChangeScan): void {
    if (
      scan.change === undefined &&
      database.read((db) =>
        db
          .prepare(
            `SELECT 1 FROM memory_change_checkpoints
             WHERE bot_slug = ? AND repository_root = ? AND repository_identity = ? AND observation_json = ?`,
          )
          .get(botSlug, scan.repositoryRoot, scan.repositoryIdentity, scan.observationJson),
      ) !== undefined
    )
      return;
    const sourceEventId = scan.change === undefined ? undefined : createEventId();
    database.transaction(
      (database) => {
        if (scan.change !== undefined && sourceEventId !== undefined)
          insertMemoryChange(database, sourceEventId, botSlug, scan.change);
        database
          .prepare(
            `
            INSERT INTO memory_change_checkpoints
              (bot_slug, repository_root, repository_identity, observation_json, observed_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(bot_slug) DO UPDATE SET
              repository_root = excluded.repository_root,
              repository_identity = excluded.repository_identity,
              observation_json = excluded.observation_json,
              observed_at = excluded.observed_at
          `,
          )
          .run(
            botSlug,
            scan.repositoryRoot,
            scan.repositoryIdentity,
            scan.observationJson,
            now().toISOString(),
          );
      },
      ['source-event', 'bot-inbox', 'memory'],
    );
  }

  function collectMemoryInbox(botSlug: string): {
    units: InboxUnit[];
    eventIds: string[];
  } {
    const rows = database.read(
      (database) =>
        database
          .prepare(
            `
          SELECT e.source_event_id, e.source_kind, e.assignment_session_id,
                 e.body, e.created_at, e.expects_reply,
                 NULL AS continuity_key, NULL AS activity
            FROM source_events e
            JOIN inbox_admissions a ON a.source_event_id = e.source_event_id
           WHERE e.bot_slug = ? AND a.bot_slug = ?
             AND e.source_kind = 'memory-change'
             AND a.reason = 'memory-change'
             AND a.attempt_state IN ('pending', 'retryable')
             AND e.observed_at IS NULL
           ORDER BY e.rowid ASC
           LIMIT 20
        `,
          )
          .all(botSlug, botSlug) as unknown as MemoryInboxRow[],
    );
    return {
      units: coalesceInbox(rows),
      eventIds: rows.map((row) => row.source_event_id),
    };
  }

  return {
    admitMemoryChange,
    recordMemoryObservation,
    reconcileMemoryChangesOnStartup(
      closed: () => boolean,
      busy: (botSlug: string) => boolean,
    ): Promise<void> {
      if (startupScans !== undefined) return startupScans;
      const scan = memory?.scanChangesAsync;
      if (closed() || scan === undefined) return Promise.resolve();
      const bots = registry.list();
      if (bots.length === 0) return Promise.resolve();
      startupScans = (async () => {
        await setImmediate();
        const started = performance.now();
        const queue = bots.values();
        let scanned = 0;
        const worker = async () => {
          for (const { slug } of queue) {
            while (startupPause !== undefined && !closed()) await startupPause.promise;
            if (closed()) return;
            if (busy(slug)) continue;
            const done = (async () => {
              try {
                const observation = await scan(slug);
                if (!closed()) recordMemoryObservation(slug, observation);
              } catch (error) {
                if (!closed()) {
                  const code = error instanceof MemoryAcceptError ? error.code : 'unknown';
                  warn?.(`memory-observation-failed phase=startup bot=${slug} reason=${code}`);
                }
              }
            })();
            activeStartupScans.set(slug, done);
            await done;
            activeStartupScans.delete(slug);
            scanned++;
          }
        };
        await Promise.all(Array.from({ length: Math.min(4, bots.length) }, worker));
        if (!closed())
          warn?.(
            `memory-observation phase=startup-complete bots=${scanned} durationMs=${Math.round(performance.now() - started)}`,
          );
      })()
        .catch(() => {
          if (!closed()) warn?.('memory-observation-failed phase=startup reason=scan-failed');
        })
        .finally(() => {
          startupScans = undefined;
        });
      trackSteer(startupScans);
      return startupScans;
    },
    startupScanFor(botSlug: string): Promise<void> | undefined {
      return activeStartupScans.get(botSlug);
    },
    pauseStartupScans() {
      if (!startupPause) {
        let resume!: () => void;
        const promise = new Promise<void>((resolve) => (resume = resolve));
        startupPause = { promise, resume, holders: 0 };
      }
      const pause = startupPause;
      pause.holders++;
      let released = false;
      return {
        remaining: () => activeStartupScans.size,
        async drained() {
          await Promise.all(activeStartupScans.values());
        },
        release: () => {
          if (released) return;
          released = true;
          if (--pause.holders === 0 && startupPause === pause) {
            startupPause = undefined;
            pause.resume();
          }
        },
      };
    },
    async settleStartupScans(): Promise<void> {
      const pause = startupPause;
      startupPause = undefined;
      pause?.resume();
      await startupScans;
    },
    collectMemoryInbox,
    steerMemoryInbox(
      botSlug: string,
      activeEvents: ActiveMemoryEvents,
      prompt: string | undefined,
      deliver: (text: string) => boolean | Promise<boolean>,
    ): boolean | Promise<boolean> {
      const { units, eventIds } = collectMemoryInbox(botSlug);
      if (prompt === undefined && units.length === 0) return false;
      const rendered = units.length === 0 ? undefined : renderInbox(units, promptText(botSlug));
      const text = [prompt, rendered].filter((part) => part !== undefined).join('\n\n');
      const delivery = deliver(text);
      if (delivery === false) return false;
      setObserved(eventIds, now().toISOString());
      const accept = () => activeEvents.eventIds.push(...eventIds);
      if (delivery === true) {
        accept();
        return true;
      }
      const settled = delivery.then(
        (delivered) => {
          if (delivered) accept();
          else setObserved(eventIds, null);
          return delivered;
        },
        (error: unknown) => {
          setObserved(eventIds, null);
          throw error;
        },
      );
      trackSteer(settled.then(() => undefined));
      return settled;
    },
    scanMemoryWhileSteering(
      botSlug: string,
      activeEvents: ActiveMemoryEvents,
      current: () => boolean,
      steerMemoryInbox: () => void,
    ): void {
      const running = steerMemoryScans.get(botSlug);
      if (running !== undefined) {
        if (!running.again)
          recordSchedulingDiagnostic({
            kind: 'scan-coalesced',
            turn: schedulingIdentity(activeEvents),
            operation: schedulingIdentity(running),
          });
        running.again = true;
        return;
      }
      const scan =
        memory?.scanChangesAsync ??
        (memory?.scanChanges === undefined
          ? undefined
          : async (slug: string) => memory.scanChanges!(slug));
      if (scan === undefined) return;
      const entry = { again: false, done: Promise.resolve() };
      entry.done = (async () => {
        do {
          entry.again = false;
          const operation = schedulingIdentity(entry);
          const turn = schedulingIdentity(activeEvents);
          recordSchedulingDiagnostic({ kind: 'scan-start', turn, operation });
          let outcome: 'ok' | 'stale' | 'error' = 'error';
          try {
            const observation = await withinSchedulingScan(operation, () => scan(botSlug));
            if (!current()) {
              outcome = 'stale';
              return;
            }
            recordMemoryObservation(botSlug, observation);
            steerMemoryInbox();
            outcome = 'ok';
          } catch (error) {
            activeEvents.preserveObservation = true;
            warn?.(`Memory observation failed for ${botSlug}: ${String(error)}`);
            return;
          } finally {
            recordSchedulingDiagnostic({ kind: 'scan-end', turn, operation, outcome });
          }
        } while (entry.again && current());
      })().finally(() => {
        if (steerMemoryScans.get(botSlug) === entry) steerMemoryScans.delete(botSlug);
      });
      steerMemoryScans.set(botSlug, entry);
    },
    async settleSteerMemoryScan(botSlug: string): Promise<void> {
      await steerMemoryScans.get(botSlug)?.done;
    },
  };
}

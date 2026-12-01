import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS gate_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  kind TEXT NOT NULL,
  pr INTEGER,
  payload_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS gate_events_pr ON gate_events (pr, seq);
CREATE TRIGGER IF NOT EXISTS gate_events_no_replace BEFORE INSERT ON gate_events
WHEN NEW.seq IS NOT NULL AND EXISTS (SELECT 1 FROM gate_events WHERE seq = NEW.seq)
BEGIN SELECT RAISE(ABORT, 'Run Ledger is append-only'); END;
CREATE TRIGGER IF NOT EXISTS gate_events_no_update BEFORE UPDATE ON gate_events
BEGIN SELECT RAISE(ABORT, 'Run Ledger is append-only'); END;
CREATE TRIGGER IF NOT EXISTS gate_events_no_delete BEFORE DELETE ON gate_events
BEGIN SELECT RAISE(ABORT, 'Run Ledger is append-only'); END;
`;

export const EVENT_KINDS = new Set([
  'queued',
  'dropped',
  'attempt-failed',
  'run-started',
  'job-finished',
  'run-finished',
  'recovered',
  'landed',
  'post-merge-started',
  'post-merge-planned',
  'post-merge-finished',
  'ops-alerted',
]);

export function openLedger(file, { now = () => new Date() } = {}) {
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  const insert = db.prepare(
    'INSERT INTO gate_events (at, kind, pr, payload_json) VALUES (?, ?, ?, ?) RETURNING seq, at',
  );
  const all = db.prepare('SELECT seq, at, kind, pr, payload_json FROM gate_events ORDER BY seq');
  const forPr = db.prepare(
    'SELECT seq, at, kind, pr, payload_json FROM gate_events WHERE pr = ? ORDER BY seq',
  );
  const decode = (row) => ({
    seq: row.seq,
    at: row.at,
    kind: row.kind,
    pr: row.pr,
    ...JSON.parse(row.payload_json),
  });
  return {
    append(kind, pr, payload = {}) {
      if (!EVENT_KINDS.has(kind)) throw new Error(`Unknown Run Ledger event: ${kind}`);
      const row = insert.get(now().toISOString(), kind, pr ?? null, JSON.stringify(payload));
      return { seq: row.seq, at: row.at, kind, pr: pr ?? null, ...payload };
    },
    events(pr) {
      return (pr === undefined ? all.all() : forPr.all(pr)).map(decode);
    },
    close() {
      db.close();
    },
  };
}

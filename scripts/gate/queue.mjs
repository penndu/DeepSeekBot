const LANES = ['priority', 'normal'];
const OPEN = new Set(['queued', 'running', 'passed']);

function queuedEntry({ pr, sha, lane, by, seq }) {
  return {
    pr,
    sha,
    lane,
    by,
    queuedSeq: seq,
    status: 'queued',
    runs: [],
    failures: 0,
    retryAt: null,
  };
}

export function foldEntries(events) {
  const entries = new Map();
  for (const event of events) {
    if (event.kind === 'queued') {
      entries.set(event.pr, queuedEntry(event));
      continue;
    }
    const entry = entries.get(event.pr);
    if (!entry || event.entrySeq !== entry.queuedSeq) continue;
    if (event.kind === 'dropped') {
      Object.assign(entry, { status: 'dropped', reason: event.reason, paths: event.paths ?? [] });
    }
    if (event.kind === 'attempt-failed') {
      entry.failures += 1;
      Object.assign(entry, { retryAt: event.retryAt, reason: event.reason });
    }
    if (event.kind === 'run-started') {
      entry.status = 'running';
      entry.runs.push({ ...event, jobs: [] });
    }
    if (event.kind === 'recovered') {
      if (entry.status === 'running' && latestRun(entry).runId === event.runId)
        entries.set(event.pr, queuedEntry({ ...entry, by: 'recovered', seq: event.seq }));
      continue;
    }
    const run = entry.runs.find((candidate) => candidate.runId === event.runId);
    if (event.kind === 'job-finished' && run) run.jobs.push(event);
    if (event.kind === 'run-finished' && run) {
      Object.assign(run, { verdict: event.verdict, reason: event.reason });
      entry.status = event.verdict === 'pass' ? 'passed' : 'failed';
      if (event.verdict !== 'pass') entry.reason = event.reason;
    }
    if (event.kind === 'landed') Object.assign(entry, { status: 'landed', landed: event });
  }
  return [...entries.values()];
}

export function unfinishedRuns(events) {
  const runs = new Map();
  for (const event of events) {
    if (event.kind === 'run-started') runs.set(event.runId, event);
    if (event.kind === 'run-finished' || event.kind === 'recovered') runs.delete(event.runId);
  }
  return [...runs.values()];
}

export function nextEntry(entries, now = new Date()) {
  for (const lane of LANES) {
    const waiting = entries
      .filter((entry) => entry.lane === lane && entry.status === 'queued')
      .filter((entry) => !entry.retryAt || Date.parse(entry.retryAt) <= now.getTime())
      .sort((left, right) => left.queuedSeq - right.queuedSeq);
    if (waiting.length > 0) return waiting[0];
  }
  return undefined;
}

export function entryFor(entries, pr) {
  return entries.find((entry) => entry.pr === pr);
}

export function isOpen(entry) {
  return entry !== undefined && OPEN.has(entry.status);
}

export function latestRun(entry) {
  return entry?.runs.at(-1);
}

export function validLane(lane) {
  return LANES.includes(lane);
}

import { setTimeout as delay } from 'node:timers/promises';
import { fetchPullRequest, makeCandidate } from './candidate.mjs';
import { latestRun } from './queue.mjs';

export class GateClientError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export function gateClient({ url, token, fetchImpl = fetch }) {
  async function call(method, path, body) {
    const response = await fetchImpl(new URL(path, url), {
      method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const payload = await response.json();
    if (!response.ok) throw new GateClientError(payload.error, payload.message ?? payload.error);
    return payload;
  }
  return {
    queue: (request) => call('POST', '/queue', request),
    status: (pr) => call('GET', `/status?pr=${pr}`),
    main: () => call('GET', '/main'),
    entries: () => call('GET', '/entries'),
    eligible: ({ pr, runId, sha }) =>
      call('GET', `/eligible?pr=${pr}&run=${encodeURIComponent(runId)}&sha=${sha}`),
    landed: (request) => call('POST', '/landed', request),
  };
}

const SETTLED = new Set(['passed', 'failed', 'dropped', 'landed']);

export async function waitFor(client, pr, { timeoutMs = 60 * 60_000, pollMs = 5_000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const entry = await client.status(pr);
    if (!entry || SETTLED.has(entry.status)) return entry;
    if (Date.now() > deadline)
      throw new GateClientError('timeout', `PR #${pr} is still ${entry.status}`);
    await delay(pollMs);
  }
}

export async function delegatedLanding({ client, repo, pr, by, push, waitOptions }) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const entry = await waitFor(client, pr, waitOptions);
    if (entry?.status !== 'passed') {
      throw new GateClientError('not-passed', `PR #${pr} is ${entry?.status ?? 'not queued'}`);
    }
    const run = latestRun(entry);
    const { head, base } = fetchPullRequest(repo, pr);
    if (head !== run.head) {
      throw new GateClientError('head-moved', `PR #${pr} head moved to ${head}; queue it again`);
    }
    if (base !== run.base) {
      await client.queue({ pr, sha: head, lane: entry.lane, by });
      continue;
    }
    const local = makeCandidate(repo, { base, head, pr, date: run.date });
    if (local.conflict || local.sha !== run.candidate) {
      throw new GateClientError(
        'candidate-mismatch',
        `Rebuilt Candidate Commit ${local.sha ?? 'conflicts'} differs from verified ${run.candidate}`,
      );
    }
    await client.eligible({ pr, runId: run.runId, sha: local.sha });
    push(run.candidate, run.base);
    return client.landed({ pr, runId: run.runId, sha: run.candidate, by });
  }
  throw new GateClientError('main-moving', `main kept moving while landing PR #${pr}`);
}

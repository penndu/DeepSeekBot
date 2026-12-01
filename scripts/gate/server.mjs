import { timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { GateRefusal } from './coordinator.mjs';

const BODY_LIMIT = 16_000;

function authorized(request, token) {
  const header = request.headers.authorization ?? '';
  const expected = Buffer.from(`Bearer ${token}`);
  const actual = Buffer.from(header);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

async function readJson(request) {
  let raw = '';
  for await (const chunk of request) {
    raw += chunk;
    if (raw.length > BODY_LIMIT) throw new GateRefusal('bad-request', 'Request body too large');
  }
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    throw new GateRefusal('bad-request', 'Request body is not JSON');
  }
}

function send(response, status, body) {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
}

export function createGateServer({ gate, token, postMerge }) {
  const routes = {
    'POST /queue': async (request) => gate.queue(await readJson(request)),
    'POST /landed': async (request) => gate.recordLanding(await readJson(request)),
    'GET /status': async (_request, url) => gate.status(Number(url.searchParams.get('pr'))) ?? null,
    'GET /main': async () => postMerge?.status() ?? null,
    'GET /entries': async () => gate.entries(),
    'GET /eligible': async (_request, url) =>
      gate.eligibility({
        pr: Number(url.searchParams.get('pr')),
        runId: url.searchParams.get('run'),
        sha: url.searchParams.get('sha'),
      }),
  };
  async function handle(request, response) {
    const url = new URL(request.url, 'http://gate');
    if (!authorized(request, token)) return send(response, 401, { error: 'unauthorized' });
    const route = routes[`${request.method} ${url.pathname}`];
    if (!route) return send(response, 404, { error: 'not-found' });
    try {
      return send(response, 200, await route(request, url));
    } catch (error) {
      if (error instanceof GateRefusal) {
        return send(response, 409, { error: error.code, message: error.message });
      }
      return send(response, 500, { error: 'internal', message: error.message });
    }
  }
  return createServer((request, response) => {
    handle(request, response).catch((error) => {
      if (!response.headersSent) send(response, 500, { error: 'internal', message: error.message });
    });
  });
}

export async function workLoop(gate, { signal, idleMs = 5_000, onError = () => {} } = {}) {
  while (!signal?.aborted) {
    let worked;
    try {
      worked = await gate.runNext();
    } catch (error) {
      onError(error);
    }
    if (!worked) await delay(idleMs, undefined, { signal }).catch(() => {});
  }
}

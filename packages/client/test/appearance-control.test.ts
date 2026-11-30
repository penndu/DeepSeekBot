import { afterEach, expect, it, vi } from 'vitest';
import { Appearance } from '../src/client/appearance.js';
import { mountAppearanceControl } from '../src/client/appearance-control.js';
import { createAppearancePollTick } from '../src/client/appearance-poll-tick.js';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('registers again after HTTP authorization recovers and ignores responses in between', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('location', { protocol: 'http:' });
  let registrations = 0;
  let delivered = false;
  const calls: string[] = [];
  const command = () => ({
    id: 'read',
    expiresAt: Date.now() + 8000,
  });
  vi.stubGlobal('fetch', async (_path: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push(body.action === 'register' ? 'register' : body.action + '/' + body.clientId);
    if (body.action === 'register') {
      registrations++;
      if (registrations === 2) return Response.json({}, { status: 401 });
      return Response.json({
        clientId: registrations === 1 ? 'before' : 'after',
        token: 'lease',
        shortPoll: true,
      });
    }
    if (body.action === 'poll' && body.clientId === 'before')
      return Response.json({ command: command() }, { status: 401 });
    if (body.action === 'poll') {
      const result = delivered ? null : command();
      delivered = true;
      return Response.json({ command: result });
    }
    return Response.json({});
  });
  const stop = mountAppearanceControl(new Appearance(undefined, () => 'light'));
  try {
    await vi.advanceTimersByTimeAsync(2900);
    expect(calls).toEqual(['register', 'poll/before']);
    await vi.advanceTimersByTimeAsync(6000);
    expect(calls).toEqual(['register', 'poll/before', 'register']);
    await vi.advanceTimersByTimeAsync(150);
    expect(calls.slice(0, 7)).toEqual([
      'register',
      'poll/before',
      'register',
      'register',
      'poll/after',
      'reply/after',
      'poll/after',
    ]);
    expect(calls.filter((call) => call.startsWith('reply/'))).toEqual(['reply/after']);
  } finally {
    stop();
  }
});

it.each(['network', 'stale'] as const)(
  'recovers within three seconds after a long %s outage',
  async (outage) => {
    vi.useFakeTimers();
    vi.stubGlobal('location', { protocol: 'http:' });
    let reachable = false;
    let replies = 0;
    let sent = false;
    vi.stubGlobal('fetch', async (_path: string, init: RequestInit) => {
      const { action } = JSON.parse(String(init.body));
      if (!reachable && outage === 'network') throw new TypeError('Host unavailable');
      if (action === 'register') {
        return Response.json({ clientId: 'recovered', token: 'lease', shortPoll: true });
      }
      if (action === 'poll') {
        if (!reachable)
          return Response.json({ error: { code: 'appearance-client-stale' } }, { status: 404 });
        const command = sent ? null : { id: 'read', expiresAt: Date.now() + 8000 };
        sent = true;
        return Response.json({ command });
      }
      if (action === 'reply') replies++;
      return Response.json({});
    });
    const stop = mountAppearanceControl(new Appearance(undefined, () => 'light'));
    try {
      await vi.advanceTimersByTimeAsync(240_001);
      expect(replies).toBe(0);
      reachable = true;
      await vi.advanceTimersByTimeAsync(3000);
      expect(replies).toBe(1);
    } finally {
      stop();
    }
  },
);

it('immediately renews a held poll when the Host omits short-poll support', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('location', { protocol: 'http:' });
  const calls: string[] = [];
  let endFirst!: (value: Response) => void;
  vi.stubGlobal('fetch', async (_path: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push(body.action);
    if (body.action === 'register') {
      expect(body.hold).toBe(false);
      return Response.json({ clientId: 'old-host', token: 'lease' });
    }
    if (body.action === 'poll' && !endFirst)
      return new Promise<Response>((resolve) => {
        endFirst = resolve;
      });
    if (body.action === 'poll')
      return new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('Poll disposed')), {
          once: true,
        });
      });
    return Response.json({});
  });
  const stop = mountAppearanceControl(new Appearance(undefined, () => 'light'));
  try {
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toEqual(['register', 'poll']);
    endFirst(Response.json({ command: { id: 'read', expiresAt: Date.now() + 8000 } }));
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toEqual(['register', 'poll', 'reply', 'poll']);
  } finally {
    stop();
  }
});

function stubPollWorkers() {
  const workers: PollWorker[] = [];
  class PollWorker {
    onmessage: (() => void) | null = null;
    postMessage = vi.fn();
    terminate = vi.fn();

    constructor() {
      workers.push(this);
    }
  }
  vi.stubGlobal('Worker', PollWorker);
  return workers;
}

it('polls again within the lease when a Worker neither ticks nor reports an error', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('location', { protocol: 'dsh-app:' });
  const workers = stubPollWorkers();
  const actions: string[] = [];
  vi.stubGlobal('fetch', async (_path: string, init: RequestInit) => {
    const { action } = JSON.parse(String(init.body));
    actions.push(action);
    if (action === 'register')
      return Response.json({ clientId: 'desktop', token: 'lease', shortPoll: true });
    return Response.json({ command: null });
  });
  const stop = mountAppearanceControl(new Appearance(undefined, () => 'light'));
  try {
    await vi.advanceTimersByTimeAsync(0);
    expect(actions).toEqual(['register', 'poll']);
    expect(workers[0]?.postMessage).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(4300);
    expect(actions).toEqual(['register', 'poll', 'poll']);
    expect(workers[0]?.terminate).toHaveBeenCalledTimes(1);
    expect(workers[1]?.postMessage).toHaveBeenCalledTimes(1);
  } finally {
    stop();
  }
});

it('keeps the Worker for a five millisecond burst tick that is 300 ms late', async () => {
  vi.useFakeTimers();
  const workers = stubPollWorkers();
  const abort = new AbortController();
  const tick = createAppearancePollTick(abort.signal);
  try {
    const first = tick.wait(5);
    await vi.advanceTimersByTimeAsync(305);
    expect(workers[0]?.terminate).not.toHaveBeenCalled();
    workers[0]?.onmessage?.();
    await first;
    const second = tick.wait(5);
    expect(workers).toHaveLength(1);
    expect(workers[0]?.postMessage).toHaveBeenCalledTimes(2);
    workers[0]?.onmessage?.();
    await second;
  } finally {
    abort.abort();
  }
});

it('replaces a missed Worker, ignores its late tick and resets the misses on recovery', async () => {
  vi.useFakeTimers();
  const workers = stubPollWorkers();
  const abort = new AbortController();
  const tick = createAppearancePollTick(abort.signal);
  const miss = async () => {
    const wait = tick.wait(5);
    await vi.advanceTimersByTimeAsync(2010);
    await wait;
  };
  try {
    const initial = tick.wait(5);
    const oldTick = workers[0]?.onmessage;
    await vi.advanceTimersByTimeAsync(2010);
    await initial;
    const settled = vi.fn();
    const recovery = tick.wait(5).then(settled);
    expect(workers).toHaveLength(2);
    oldTick?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).not.toHaveBeenCalled();
    workers[1]?.onmessage?.();
    await recovery;
    await miss();
    await miss();
    const next = tick.wait(5);
    expect(workers).toHaveLength(4);
    workers[3]?.onmessage?.();
    await next;
  } finally {
    abort.abort();
  }
});

it('uses the page timer after three consecutive Worker misses', async () => {
  vi.useFakeTimers();
  const workers = stubPollWorkers();
  const abort = new AbortController();
  const tick = createAppearancePollTick(abort.signal);
  try {
    for (let round = 0; round < 3; round++) {
      const wait = tick.wait(25);
      await vi.advanceTimersByTimeAsync(2030);
      await wait;
      expect(workers[round]?.terminate).toHaveBeenCalledTimes(1);
    }
    const settled = vi.fn();
    const next = tick.wait(25).then(settled);
    expect(workers).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(24);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await next;
  } finally {
    abort.abort();
  }
});

it('keeps using the Worker when its tick is queued alongside the page timer', async () => {
  vi.useFakeTimers();
  const terminate = vi.fn();
  const postMessage = vi.fn();
  const handlers: Array<() => void> = [];
  vi.stubGlobal(
    'Worker',
    class {
      onmessage: (() => void) | null = null;
      terminate = terminate;

      postMessage(delay: number) {
        postMessage(delay);
        if (this.onmessage) handlers.push(this.onmessage);
        setTimeout(() => setTimeout(() => this.onmessage?.(), delay + 2000), 1);
      }
    },
  );
  const abort = new AbortController();
  const tick = createAppearancePollTick(abort.signal);
  try {
    const first = tick.wait(2000);
    await vi.advanceTimersByTimeAsync(4001);
    await first;
    const settled = vi.fn();
    const second = tick.wait(2000).then(settled);
    expect(postMessage).toHaveBeenCalledTimes(2);
    expect(terminate).not.toHaveBeenCalled();
    handlers[0]?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(4001);
    await second;
  } finally {
    abort.abort();
  }
});

it('fetches another command promptly after an acknowledgment', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('location', { protocol: 'http:' });
  const replies: string[] = [];
  let sent = 0;
  vi.stubGlobal('fetch', async (_path: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (body.action === 'register')
      return Response.json({ clientId: 'client', token: 'lease', shortPoll: true });
    if (body.action === 'poll') {
      sent++;
      const id = sent === 1 ? '1' : sent === 3 ? '2' : undefined;
      return Response.json({ command: id ? { id, expiresAt: Date.now() + 8000 } : null });
    }
    if (body.action === 'reply') replies.push(body.requestId);
    return Response.json({});
  });
  const stop = mountAppearanceControl(new Appearance(undefined, () => 'light'));
  try {
    await vi.advanceTimersByTimeAsync(250);
    expect(replies).toEqual(['1', '2']);
  } finally {
    stop();
  }
});

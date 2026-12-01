import { describe, expect, it, vi } from 'vitest';

import type { HostApiAnswer, HostApiInit } from '@botharness/host-client/client';
import {
  addedText,
  createComputerViewer,
  createPhoneComputerViewer,
  typedInputs,
  wheelInput,
  WHEEL_STEP,
  type ComputerViewerState,
} from '@botharness/host-client/computer-viewer';

type Call = { path: string; body?: Record<string, unknown> };

function host(answers: ((call: Call) => HostApiAnswer | Promise<HostApiAnswer>)[]) {
  const calls: Call[] = [];
  let next = 0;
  return {
    calls,
    client: {
      async api(path: string, init: HostApiInit = {}) {
        const call: Call = {
          path,
          ...(init.body === undefined ? {} : { body: init.body }),
        };
        calls.push(call);
        const answer = answers[Math.min(next, answers.length - 1)]!;
        next += 1;
        if (init.signal?.aborted === true) throw new Error('cancelled');
        return answer(call);
      },
    },
  };
}

const frame = (seq: number): HostApiAnswer => ({
  status: 200,
  body: {
    ok: true,
    target: 'local',
    seq,
    mimeType: 'image/png',
    data: 'cG5n',
    width: 1440,
    height: 900,
  },
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

it.each(['transport', 'refusal'])(
  'rediscovers the desktop after an initial %s failure',
  async (failure) => {
    let probeCount = 0;
    const operations: string[] = [];
    const binding = {
      computerId: 'local',
      runtimeId: 'runtime',
      viewerId: 'viewer',
      attemptId: 'attempt',
    };
    const viewer = createPhoneComputerViewer({
      async api(path, init) {
        const kind = String(init?.body?.['kind']);
        operations.push(`${path} ${kind}`);
        if (kind === 'status' && ++probeCount === 1) {
          if (failure === 'transport') throw new Error('Connection interrupted');
          return { status: 409, body: { ok: false, code: 'not-ready', error: 'Host is starting' } };
        }
        if (kind === 'frame' && init?.body?.['after'] === 1)
          await new Promise<void>((resolve) =>
            init?.signal?.addEventListener('abort', () => resolve(), { once: true }),
          );
        return {
          status: 200,
          body: {
            ok: true,
            state: {
              transport: 'frames',
              binding,
              paused: false,
              controller: false,
              ...(kind === 'frame'
                ? {
                    frame: { seq: 1, data: 'test', mimeType: 'image/jpeg', width: 100, height: 50 },
                  }
                : {}),
            },
          },
        };
      },
    });
    try {
      const interrupted = watch(viewer, (state) => state.status === 'unreachable');
      viewer.start();
      expect(await interrupted).toMatchObject({ control: false, notice: expect.any(String) });
      expect(operations).toEqual(['/api/computer/video status']);
      const live = watch(viewer, (state) => state.status === 'live');
      viewer.start();
      await live;
      expect(operations.slice(0, 4)).toEqual([
        '/api/computer/video status',
        '/api/computer/video status',
        '/api/computer/video open',
        '/api/computer/video frame',
      ]);
    } finally {
      viewer.stop();
    }
  },
);

it('observes a current desktop without acquiring control and resumes separately from release', async () => {
  const operations: string[] = [];
  const binding = {
    computerId: 'local',
    runtimeId: 'runtime',
    viewerId: 'viewer',
    attemptId: 'attempt',
  };
  let paused = false;
  let controller = false;
  let releaseAttempts = 0;
  let allowKeys = () => {};
  const blockedKeys = new Promise<void>((resolve) => {
    allowKeys = resolve;
  });
  const keys: unknown[] = [];
  const viewer = createPhoneComputerViewer({
    async api(_path, init) {
      const kind = String(init?.body?.['kind']);
      operations.push(kind);
      if (kind === 'frame' && init?.body?.['after'] !== undefined) {
        await new Promise<void>((resolve) => {
          if (init.signal?.aborted) resolve();
          else init.signal?.addEventListener('abort', () => resolve(), { once: true });
        });
      }
      if (kind === 'takeover') paused = controller = true;
      if (kind === 'release') {
        if (++releaseAttempts === 1) throw new Error('Release request lost');
        controller = false;
      }
      if (kind === 'resume') paused = false;
      const input = init?.body?.['input'];
      if (kind === 'input' && typeof input === 'object' && input !== null && 'key' in input) {
        await blockedKeys;
        keys.push(input.key);
      }
      return {
        status: 200,
        body: {
          ok: true,
          state: {
            binding,
            runtimeId: 'runtime',
            transport: 'frames',
            paused,
            controller,
            ...(controller ? { grant: { generation: 1 }, lastInputSequence: 0 } : {}),
            ...(kind === 'frame'
              ? { frame: { seq: 1, data: 'test', mimeType: 'image/jpeg', width: 100, height: 50 } }
              : {}),
          },
        },
      };
    },
  });
  const live = watch(viewer, (state) => state.status === 'live');
  viewer.start();
  try {
    await live;
    await viewer.send({ kind: 'click', x: 1, y: 2 });
    expect(operations).not.toContain('takeover');
    expect(operations).not.toContain('input');
    await viewer.setControl(true);
    await viewer.send({ kind: 'type', text: 'fixture' });
    const accepted = Array.from({ length: 8 }, (_, i) =>
      viewer.send({ kind: 'key', key: String(i) }),
    );
    await viewer.send({ kind: 'key', key: 'BackSpace' });
    expect(viewer.getState().noticeCode).toBe('desktop-input-queue-full');
    allowKeys();
    await Promise.all(accepted);
    expect(keys).toEqual(['0', '1', '2', '3', '4', '5', '6', '7']);
    await viewer.setControl(false);
    expect(viewer.getState()).toMatchObject({
      paused: true,
      control: true,
      releasing: true,
      notice: 'Release request lost',
    });
    await viewer.send({ kind: 'type', text: 'discard' });
    await viewer.resume?.();
    await viewer.setControl(false);
    expect(viewer.getState()).toMatchObject({ paused: true, control: false });
    await viewer.send({ kind: 'type', text: 'discard' });
    await viewer.resume?.();
    expect(viewer.getState()).toMatchObject({ paused: false, control: false });
    expect(operations.filter((kind) => !['status', 'open', 'frame'].includes(kind))).toEqual([
      'takeover',
      'input',
      ...Array.from({ length: 8 }, () => 'input'),
      'release',
      'release',
      'resume',
    ]);
  } finally {
    viewer.stop();
  }
});

it('clears a locked Wayland frame and reconnects without taking control or resuming Bots', async () => {
  vi.useFakeTimers();
  let afterLock = 0;
  let opened = 0;
  const operations: string[] = [];
  const locked = { code: 'desktop-locked', detail: 'Unlock this computer.' };
  const viewing = { computerId: 'local', runtimeId: 'runtime', viewerId: 'phone' };
  let endFirstFrame = () => {};
  const firstFrameEnded = new Promise<void>((resolve) => {
    endFirstFrame = resolve;
  });
  const viewer = createPhoneComputerViewer({
    async api(_path, init) {
      const kind = init?.body?.['kind'];
      operations.push(String(kind));
      if (kind === 'open') opened += 1;
      if (kind === 'status' && opened > 0 && ++afterLock === 1)
        throw new Error('Connection interrupted');
      if (kind === 'frame' && init?.body?.['after'] === 1) {
        await firstFrameEnded;
        return { status: 409, body: { ok: false, code: locked.code, error: locked.detail } };
      }
      if (kind === 'frame' && init?.body?.['after'] === 2) {
        await new Promise<void>((resolve) => {
          if (init.signal?.aborted) resolve();
          else init.signal?.addEventListener('abort', () => resolve(), { once: true });
        });
      }
      return {
        status: 200,
        body: {
          ok: true,
          state: {
            binding: { ...viewing, attemptId: String(opened) },
            transport: 'frames',
            paused: opened > 1 || afterLock > 0,
            controller: false,
            ...(kind === 'status' && afterLock === 2 ? { unavailable: locked } : {}),
            ...(kind === 'frame'
              ? {
                  frame: {
                    seq: opened,
                    data: 'test',
                    mimeType: 'image/jpeg',
                    width: 100,
                    height: 50,
                  },
                }
              : {}),
          },
        },
      };
    },
  });
  try {
    const live = watch(viewer, (state) => state.frame?.seq === 1);
    viewer.start();
    await live;
    const offline = watch(viewer, (state) => state.noticeCode === 'desktop-locked');
    endFirstFrame();
    expect(await offline).toMatchObject({ status: 'unreachable', paused: true, control: false });
    expect(viewer.getState().frame).toBeUndefined();
    await vi.advanceTimersByTimeAsync(2_500);
    expect(viewer.getState().frame).toBeUndefined();
    await vi.advanceTimersByTimeAsync(2_500);
    expect(viewer.getState().frame).toBeUndefined();
    const recovered = watch(viewer, (state) => state.frame?.seq === 2);
    await vi.advanceTimersByTimeAsync(2_500);
    expect(await recovered).toMatchObject({ status: 'live', paused: true, control: false });
    expect(operations.filter((kind) => kind === 'open')).toHaveLength(2);
    expect(operations).not.toContain('resume');
    expect(operations).not.toContain('takeover');
  } finally {
    viewer.stop();
    vi.useRealTimers();
  }
});

function watch(
  viewer: ReturnType<typeof createComputerViewer>,
  until: (state: ComputerViewerState) => boolean,
) {
  return new Promise<ComputerViewerState>((resolve) => {
    const stop = viewer.subscribe(() => {
      const state = viewer.getState();
      if (until(state)) {
        stop();
        resolve(state);
      }
    });
  });
}

describe('Computer viewer', () => {
  it('long-polls desktop frames after the last sequence it saw', async () => {
    const fake = host([() => frame(1), () => ({ status: 204, body: undefined }), () => frame(2)]);
    const viewer = createComputerViewer({
      client: fake.client,
      wait: async () => undefined,
    });
    const second = watch(viewer, (state) => state.frame?.seq === 2);
    viewer.start();
    const state = await second;
    viewer.stop();
    expect(state).toMatchObject({
      status: 'live',
      control: false,
      frame: {
        seq: 2,
        uri: 'data:image/png;base64,cG5n',
        width: 1440,
        height: 900,
      },
    });
    expect(fake.calls.slice(0, 3).map((call) => call.path)).toEqual([
      '/api/computer/frame',
      '/api/computer/frame?after=1',
      '/api/computer/frame?after=1',
    ]);
  });

  it('shows a stopped Computer and starts over when it comes back', async () => {
    const fake = host([
      () => ({
        status: 409,
        body: { ok: false, code: 'not-running', error: 'stopped' },
      }),
      () => frame(5),
    ]);
    const viewer = createComputerViewer({
      client: fake.client,
      wait: async () => undefined,
    });
    const stopped = watch(viewer, (state) => state.status === 'not-running');
    viewer.start();
    await stopped;
    await watch(viewer, (state) => state.status === 'live');
    viewer.stop();
    expect(fake.calls[1]!.path).toBe('/api/computer/frame');
  });

  it('keeps loading while the Computer prepares instead of reporting it unreachable', async () => {
    const fake = host([
      () => ({
        status: 503,
        body: { ok: false, code: 'preparing', error: 'preparing' },
      }),
      () => frame(3),
    ]);
    const viewer = createComputerViewer({
      client: fake.client,
      wait: async () => undefined,
    });
    const seen: ComputerViewerState[] = [];
    const record = viewer.subscribe(() => seen.push(viewer.getState()));
    const live = watch(viewer, (state) => state.status === 'live');
    viewer.start();
    await live;
    viewer.stop();
    record();
    expect(seen.map((state) => state.status)).not.toContain('unreachable');
    expect(seen.some((state) => state.status === 'loading' && state.notice === undefined)).toBe(
      true,
    );
    expect(fake.calls[1]!.path).toBe('/api/computer/frame');
  });

  it('pauses the Bot on the first input, hands back when idle and when the screen closes', async () => {
    const fake = host([
      async (call) => {
        if (call.path === '/api/computer/input') return { status: 200, body: { ok: true } };
        if (call.path === '/api/computer/takeover')
          return { status: 200, body: { ok: true, paused: call.body?.['active'] === true } };
        await new Promise((resolve) => setTimeout(resolve, 5));
        return frame(1);
      },
    ]);
    const viewer = createComputerViewer({
      client: fake.client,
      wait: async () => undefined,
      releaseMs: 20,
    });
    viewer.start();
    await watch(viewer, (state) => state.status === 'live');
    await viewer.send({ kind: 'click', x: 3, y: 4 });
    expect(viewer.getState().control).toBe(true);
    await watch(viewer, (state) => !state.control);
    await viewer.send({ kind: 'click', x: 5, y: 6 });
    viewer.stop();
    await settle();
    expect(fake.calls.filter((call) => !call.path.startsWith('/api/computer/frame'))).toEqual([
      { path: '/api/computer/takeover', body: { active: true } },
      { path: '/api/computer/input', body: { kind: 'click', x: 3, y: 4 } },
      { path: '/api/computer/takeover', body: { active: false } },
      { path: '/api/computer/takeover', body: { active: true } },
      { path: '/api/computer/input', body: { kind: 'click', x: 5, y: 6 } },
      { path: '/api/computer/takeover', body: { active: false } },
    ]);
    expect(viewer.getState().control).toBe(false);
  });

  it('pauses again and resends when the pause lapsed on the Host', async () => {
    let refused = false;
    const fake = host([
      (call) => {
        if (call.path === '/api/computer/takeover')
          return { status: 200, body: { ok: true, paused: call.body?.['active'] === true } };
        if (call.path !== '/api/computer/input') return frame(1);
        if (refused) return { status: 200, body: { ok: true } };
        refused = true;
        return { status: 409, body: { ok: false, code: 'not-paused', error: 'Pause first' } };
      },
    ]);
    const viewer = createComputerViewer({ client: fake.client, wait: async () => undefined });
    viewer.start();
    await watch(viewer, (state) => state.status === 'live');
    await viewer.setControl(true);
    await viewer.send({ kind: 'type', text: 'a' });
    viewer.stop();
    expect(
      fake.calls.filter((call) => !call.path.startsWith('/api/computer/frame')).map((c) => c.path),
    ).toEqual([
      '/api/computer/takeover',
      '/api/computer/input',
      '/api/computer/takeover',
      '/api/computer/input',
      '/api/computer/takeover',
    ]);
    expect(viewer.getState().notice).toBeUndefined();
  });

  it('sends input one at a time, in the order it was given', async () => {
    let release: () => void = () => {};
    const slowFirst = new Promise<void>((resolve) => {
      release = resolve;
    });
    let inputs = 0;
    const fake = host([
      async (call) => {
        if (call.path === '/api/computer/takeover')
          return { status: 200, body: { ok: true, paused: true } };
        if (call.path !== '/api/computer/input') {
          await new Promise((resolve) => setTimeout(resolve, 5));
          return frame(1);
        }
        inputs += 1;
        if (inputs === 1) await slowFirst;
        return { status: 200, body: { ok: true } };
      },
    ]);
    const viewer = createComputerViewer({ client: fake.client, wait: async () => undefined });
    viewer.start();
    await watch(viewer, (state) => state.status === 'live');
    await viewer.setControl(true);
    const typed = viewer.send({ kind: 'type', text: 'hi' });
    const chord = viewer.send({ kind: 'key', key: 'a', modifiers: ['meta'] });
    await settle();
    const sent = () => fake.calls.filter((call) => call.path === '/api/computer/input');
    expect(sent()).toHaveLength(1);
    release();
    await Promise.all([typed, chord]);
    viewer.stop();
    expect(sent().map((call) => call.body)).toEqual([
      { kind: 'type', text: 'hi' },
      { kind: 'key', key: 'a', modifiers: ['meta'] },
    ]);
  });
});

describe('Computer pointer and keys', () => {
  it('turns wheel travel into notches scrolled under the pointer', () => {
    expect(wheelInput(WHEEL_STEP - 1)).toBeUndefined();
    expect(wheelInput(-WHEEL_STEP * 2.5, { x: 10.4, y: 20.6 })).toEqual({
      kind: 'scroll',
      direction: 'down',
      amount: 2,
      x: 10,
      y: 21,
    });
    expect(wheelInput(WHEEL_STEP * 100)).toEqual({ kind: 'scroll', direction: 'up', amount: 15 });
  });

  it('types plain text, and turns text into chords while a modifier is latched', () => {
    expect(typedInputs('', ['meta'])).toEqual([]);
    expect(typedInputs('Hello', [])).toEqual([{ kind: 'type', text: 'Hello' }]);
    expect(typedInputs('C', ['meta', 'shift'])).toEqual([
      { kind: 'key', key: 'c', modifiers: ['meta', 'shift'] },
    ]);
  });

  it('reads each keystroke as the text added to the hidden field', () => {
    expect(addedText('', 'H')).toBe('H');
    expect(addedText('He', 'Hel')).toBe('l');
    expect(addedText('Hel', 'He')).toBe('');
    expect(addedText('abc', 'x')).toBe('');
  });
});

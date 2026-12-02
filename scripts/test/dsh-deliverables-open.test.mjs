import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { afterEach, expect, it, vi } from 'vitest';

const requireFromDsh = createRequire(import.meta.resolve('@deepseek-ai/dsh/package.json'));
const requireFromWeb = createRequire(
  requireFromDsh.resolve('@deepseek-ai/dsh-web-app/package.json'),
);
const entry = requireFromWeb.resolve('@deepseek-ai/dsh-client-ui-deliverables/client');
const url = 'api/present.open?sessionId=session-1&seq=2&index=1';

function loadDeliverables(fetch) {
  let plugin;
  runInNewContext(readFileSync(entry, 'utf8'), {
    window: {
      __ModuleLoader__: {
        load: ({ factory }) => {
          plugin = factory((id) =>
            id === '@deepseek-ai/dsh-client-store' ? requireFromWeb(id) : {},
          );
        },
      },
    },
    AbortController,
    AbortSignal,
    URLSearchParams,
    setTimeout,
    clearTimeout,
    fetch,
  });

  const listeners = new Map();
  const registrations = new Map();
  const disposers = [];
  plugin.apply({
    effect: (setup) => disposers.push(setup()),
    on: (event, listener) => listeners.set(event, listener),
    uiConversation: { events: { register() {} } },
    locale: { register() {}, bind: () => (key) => key },
    configForms: { developerTools: {} },
    sidebarRightTabs: { register() {} },
    slots: {
      inject: (_name, register) => register(),
      register: (registration) => {
        registrations.set(registration.name, registration);
      },
    },
    provide() {},
  });
  const { openPresented, hooks } = registrations.get('conversation.chat.turnTail').inject();
  return {
    open: (action) => openPresented('session-1', 2, 1, action),
    phase: () => hooks.presentedOpen.getSnapshot()[url],
    reset: listeners.get('connection/reset'),
    dispose: () => Promise.all(disposers.map((dispose) => dispose?.())),
  };
}

afterEach(() => vi.useRealTimers());

it.each([
  ['open', 'opening', 'error', 'opened', url],
  ['reveal', 'revealing', 'revealError', 'revealed', `${url}&action=reveal`],
])(
  'retries a Session file %s after the connection resets',
  async (action, pending, error, done, target) => {
    const abandoned = Promise.withResolvers();
    const retried = Promise.withResolvers();
    const fetch = vi
      .fn()
      .mockReturnValueOnce(abandoned.promise)
      .mockReturnValueOnce(retried.promise);
    const card = loadDeliverables(fetch);
    try {
      const first = card.open(action);
      expect(card.phase()).toBe(pending);
      card.reset();
      expect(card.phase()).toBe(error);
      expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);

      const second = card.open(action);
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(fetch).toHaveBeenLastCalledWith(target, expect.objectContaining({ method: 'POST' }));
      await expect(first).resolves.toEqual({ kind: 'skipped' });
      abandoned.resolve(new Response(null, { status: 500 }));
      await Promise.resolve();
      expect(card.phase()).toBe(pending);
      retried.resolve(new Response(null, { status: 204 }));
      await expect(second).resolves.toEqual({ kind: done });
      expect(card.phase()).toBeUndefined();
    } finally {
      abandoned.resolve(new Response(null, { status: 204 }));
      retried.resolve(new Response(null, { status: 204 }));
      await card.dispose();
    }
  },
);

it('retries a Session file open after four seconds with no transport response', async () => {
  vi.useFakeTimers();
  const abandoned = Promise.withResolvers();
  const fetch = vi
    .fn()
    .mockReturnValueOnce(abandoned.promise)
    .mockResolvedValue(new Response(null, { status: 204 }));
  const card = loadDeliverables(fetch);
  try {
    const first = card.open();
    await vi.advanceTimersByTimeAsync(3999);
    expect(card.phase()).toBe('opening');
    await vi.advanceTimersByTimeAsync(1);
    expect(card.phase()).toBe('error');
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    await expect(first).resolves.toEqual({ kind: 'failed', failure: 'openError' });
    await expect(card.open()).resolves.toEqual({ kind: 'opened' });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(card.phase()).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    abandoned.resolve(new Response(null, { status: 204 }));
    await card.dispose();
  }
});

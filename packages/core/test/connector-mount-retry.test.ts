import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import { createScope } from '@deepseek-ai/dsh-scope';
import { ToolRuntime } from '@deepseek-ai/dsh-tools';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ConnectorService } from '../src/connectors/service.js';
import { mountConnectors } from '../src/features/connectors/plugin.js';
import type { BotAgentSetup } from '../src/plugin-types.js';

const agent = { id: 'agent', session: { id: 'session' } } as unknown as Agent;
const account = {
  accountId: 'a',
  service: 'gmail',
  label: 'Work',
  provider: 'composio',
  status: 'active',
  access: 'write',
};

const REMOTE = {
  accountId: 'm',
  service: 'mcp_example',
  label: 'Example',
  provider: 'mcp',
  status: 'active',
  access: 'read',
};

function connectors(url: (made: number) => string, remote = false) {
  const listeners = new Set<() => void>();
  let signature = 'one';
  let revision = 1;
  let made = 0;
  let cached: { url: string; headers: object; signature: string } | undefined;
  let key = 0;
  const forgetSession = vi.fn(async (_botSlug: string, _sessionId: string, url: string) => {
    if (cached?.url === url) cached = undefined;
  });
  const emit = () => {
    cached = undefined;
    for (const listener of listeners) listener();
  };
  const connection = vi.fn(async () => ({
    url: 'https://mcp.example.com',
    headers: {},
    expiresAt: Date.now(),
  }));
  const service = {
    forBot: () => (remote ? [account, REMOTE] : [account]),
    googleForBot: () => [],
    account: () => ({ revision }),
    session: async () => {
      if (cached?.signature !== signature) cached = { url: url(++made), headers: {}, signature };
      return cached;
    },
    forgetSession,
    keyRevision: () => key,
    remote: { connection },
    onChange: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    google: {},
  } as unknown as ConnectorService;
  return {
    service,
    forgetSession,
    made: () => made,
    connection,
    change(next: string) {
      signature = next;
      revision++;
      emit();
    },
    regrant() {
      revision++;
      emit();
    },
    rekey() {
      key++;
      emit();
    },
    touch: emit,
  };
}

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<undefined>((done, failed) => {
    resolve = () => done(undefined);
    reject = failed;
  });
  return { promise, resolve, reject };
}

type Mount = {
  dispose: ReturnType<typeof vi.fn<() => Promise<undefined>>>;
  succeed(): void;
  fail(): void;
};

function harness(remote = false) {
  const effects: Array<() => void> = [];
  const collect = (effect: () => () => void) => {
    effects.push(effect());
  };
  const guard = vi.fn<Context['tools']['guard']>();
  const ctx = {
    effect: collect,
    on: vi.fn(),
    logger: { warn: vi.fn() },
    tools: { guard },
    agents: { get: () => agent },
  } as unknown as Context;
  const mounts: Mount[] = [];
  const composio = vi.fn();
  let throwing = 0;
  const plugin = vi.fn((_client: unknown, options: { serverName: string; url: string }) => {
    if (options.serverName !== 'composio') return { dispose: vi.fn(async () => undefined) };
    composio();
    if (throwing > 0) {
      throwing--;
      throw new Error('inactive context');
    }
    const started = deferred();
    const mount = {
      dispose: vi.fn<() => Promise<undefined>>(async () => undefined),
      succeed: () => started.resolve(),
      fail: () => started.reject(new Error('connect failed')),
    };
    mounts.push(mount);
    const fiber = { dispose: mount.dispose };
    return Object.assign(fiber, {
      then: (done: (value: unknown) => unknown, failed: (error: unknown) => unknown) =>
        started.promise.then(() => done(undefined), failed),
    });
  });
  const agentCtx = {
    effect: collect,
    plugin,
    tools: { register: vi.fn(() => () => undefined) },
  } as unknown as Context;
  const state = connectors((made) => `https://backend.composio.dev/mcp/${made}`, remote);
  const contribute = vi.fn<(setup: BotAgentSetup) => () => void>(() => () => undefined);
  mountConnectors(
    ctx,
    { contributeBotAgentSetup: contribute, ownership: { resolve: vi.fn() } as never },
    state.service,
  );
  contribute.mock.calls[0]![0](agentCtx, agent, { botSlug: 'ada', rootRole: 'helper' } as never);
  const call = {
    agent,
    name: 'mcp__composio__COMPOSIO_SEARCH_TOOLS',
    arguments: {},
  } as Parameters<Parameters<Context['tools']['guard']>[0]>[0];
  return {
    ...state,
    plugin,
    composio,
    mounts,
    throwNext: (times: number) => {
      throwing = times;
    },
    refusal: () => guard.mock.calls[1]![0](call),
    close: () => {
      for (const dispose of effects.reverse()) dispose();
    },
  };
}

describe('Composio MCP mount retry', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const settle = () => vi.advanceTimersByTimeAsync(0);

  it('mounts again after a failed mount and stops once it succeeds', async () => {
    const state = harness();
    await settle();
    expect(state.plugin).toHaveBeenCalledOnce();
    state.mounts[0]!.fail();
    await settle();
    expect(state.refusal()).toBeDefined();
    expect(state.mounts[0]!.dispose).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(4_999);
    expect(state.plugin).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    expect(state.plugin).toHaveBeenCalledTimes(2);
    state.mounts[1]!.succeed();
    await settle();
    expect(state.refusal()).toBeUndefined();
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
    expect(state.plugin).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
    state.close();
  });

  it('asks the MCP client to report a failed start', async () => {
    const state = harness();
    await settle();
    expect(state.plugin).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ serverName: 'composio', failOnStartupError: true }),
    );
    state.close();
  });

  it('gives up after a bounded number of growing waits', async () => {
    const state = harness();
    const at: number[] = [];
    const started = Date.now();
    await settle();
    for (let round = 0; round < 40; round++) {
      const mount = state.mounts.at(-1)!;
      if (at.length < state.mounts.length) {
        at.push((Date.now() - started) / 1000);
        mount.fail();
        await settle();
      }
      await vi.advanceTimersByTimeAsync(300_000);
    }
    expect(state.plugin).toHaveBeenCalledTimes(9);
    expect(vi.getTimerCount()).toBe(0);
    expect(state.refusal()).toBeDefined();
    expect(state.mounts.every(({ dispose }) => dispose.mock.calls.length === 1)).toBe(true);
    state.close();
  });

  it('doubles the wait up to five minutes', async () => {
    const state = harness();
    await settle();
    for (const wait of [5, 10, 20, 40, 80, 160, 300, 300]) {
      const before = state.mounts.length;
      state.mounts.at(-1)!.fail();
      await settle();
      await vi.advanceTimersByTimeAsync(wait * 1000 - 1);
      expect(state.mounts).toHaveLength(before);
      await vi.advanceTimersByTimeAsync(1);
      expect(state.mounts).toHaveLength(before + 1);
    }
    state.close();
  });

  const giveUp = async (state: ReturnType<typeof harness>) => {
    for (let round = 0; round < 9; round++) {
      state.mounts.at(-1)!.fail();
      await settle();
      await vi.advanceTimersByTimeAsync(300_000);
    }
  };

  it('starts over at once when the pinned accounts change after giving up', async () => {
    const state = harness();
    await settle();
    await giveUp(state);
    expect(state.plugin).toHaveBeenCalledTimes(9);
    state.change('two');
    await settle();
    expect(state.plugin).toHaveBeenCalledTimes(10);
    state.mounts.at(-1)!.fail();
    await settle();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(state.plugin).toHaveBeenCalledTimes(11);
    state.close();
  });

  it.each(['regrant', 'rekey'] as const)(
    'tries once, without another round of retries, after a %s that follows giving up',
    async (change) => {
      const state = harness();
      await settle();
      await giveUp(state);
      for (const calls of [10, 11]) {
        state[change]();
        await settle();
        expect(state.plugin).toHaveBeenCalledTimes(calls);
        state.mounts.at(-1)!.fail();
        await settle();
        expect(vi.getTimerCount()).toBe(0);
      }
      state.close();
    },
  );

  it('leaves a failed mount alone when something else changes', async () => {
    const state = harness();
    await settle();
    state.mounts[0]!.fail();
    await settle();
    await vi.advanceTimersByTimeAsync(2_000);
    for (let round = 0; round < 20; round++) {
      state.touch();
      await settle();
    }
    expect(state.plugin).toHaveBeenCalledOnce();
    expect(state.made()).toBe(1);
    await vi.advanceTimersByTimeAsync(2_999);
    expect(state.plugin).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    expect(state.plugin).toHaveBeenCalledTimes(2);
    state.close();
  });

  it('opens no session between retries or after giving up while a remote MCP sign-in renews', async () => {
    const state = harness(true);
    await settle();
    const until = Date.now() + 60 * 60 * 1000;
    while (Date.now() < until) {
      for (const mount of state.mounts) mount.fail();
      await settle();
      await vi.advanceTimersByTimeAsync(5_000);
    }
    expect(state.connection.mock.calls.length).toBeGreaterThan(500);
    expect(state.composio).toHaveBeenCalledTimes(9);
    expect(state.made()).toBe(9);
    state.regrant();
    await settle();
    expect(state.composio).toHaveBeenCalledTimes(10);
    state.mounts.at(-1)!.succeed();
    await settle();
    expect(state.refusal()).toBeUndefined();
    state.close();
  });

  it('mounts each retry on a new Composio session and makes no more than one per try', async () => {
    const state = harness();
    await settle();
    await giveUp(state);
    const urls = state.plugin.mock.calls.map((call) => call[1].url);
    expect(new Set(urls).size).toBe(9);
    expect(state.made()).toBe(9);
    expect(state.forgetSession).toHaveBeenCalledTimes(9);
    state.close();
  });

  it('keeps the session of a mount that started', async () => {
    const state = harness();
    await settle();
    state.mounts[0]!.succeed();
    await settle();
    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
    expect(state.forgetSession).not.toHaveBeenCalled();
    expect(state.made()).toBe(1);
    state.close();
  });

  it('does not mount twice while a mount is still starting', async () => {
    const state = harness();
    await settle();
    state.touch();
    await settle();
    expect(state.plugin).toHaveBeenCalledOnce();
    state.close();
  });

  it('ignores the late failure of a mount that was replaced', async () => {
    const state = harness();
    await settle();
    state.change('two');
    await settle();
    expect(state.plugin).toHaveBeenCalledTimes(2);
    state.mounts[0]!.fail();
    state.mounts[1]!.succeed();
    await settle();
    expect(state.refusal()).toBeUndefined();
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
    expect(state.plugin).toHaveBeenCalledTimes(2);
    expect(state.mounts[1]!.dispose).not.toHaveBeenCalled();
    state.close();
  });

  it('survives a mount that throws instead of failing later', async () => {
    const state = harness();
    state.throwNext(1);
    await settle();
    expect(state.plugin).toHaveBeenCalledOnce();
    expect(state.refusal()).toBeDefined();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(state.plugin).toHaveBeenCalledTimes(2);
    state.mounts[0]!.succeed();
    await settle();
    expect(state.refusal()).toBeUndefined();
    state.close();
  });

  it('never retries for a Session that ended', async () => {
    const before = harness();
    await settle();
    before.mounts[0]!.fail();
    await settle();
    before.close();
    const during = harness();
    await settle();
    during.close();
    during.mounts[0]!.fail();
    await settle();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000);
    expect(before.plugin).toHaveBeenCalledOnce();
    expect(during.plugin).toHaveBeenCalledOnce();
  });

  it('does not retry when the Session ends while a failed mount is disposed', async () => {
    const state = harness();
    await settle();
    const disposed = deferred();
    state.mounts[0]!.dispose.mockImplementationOnce(() => disposed.promise);
    state.mounts[0]!.fail();
    await settle();
    state.close();
    disposed.resolve();
    await settle();
    expect(vi.getTimerCount()).toBe(0);
    expect(state.plugin).toHaveBeenCalledOnce();
  });
});

describe('Composio MCP mount retry with the real MCP client', () => {
  it('registers the tools of a server that failed first', async () => {
    let failing = true;
    const methods: string[] = [];
    const server = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk) => (body += chunk));
      request.on('end', () => {
        if (request.method !== 'POST') return response.writeHead(405).end();
        const message = JSON.parse(body) as { id?: number; method: string };
        methods.push(failing ? `failed ${message.method}` : message.method);
        if (failing) return response.writeHead(503).end();
        if (message.id === undefined) return response.writeHead(202).end();
        const result =
          message.method === 'initialize'
            ? {
                protocolVersion: '2025-06-18',
                capabilities: { tools: {} },
                serverInfo: { name: 'fixture', version: '1' },
              }
            : message.method === 'tools/list'
              ? { tools: [{ name: 'COMPOSIO_SEARCH_TOOLS', inputSchema: { type: 'object' } }] }
              : undefined;
        response.writeHead(200, { 'content-type': 'application/json' }).end(
          JSON.stringify({
            jsonrpc: '2.0',
            id: message.id,
            ...(result === undefined
              ? { error: { code: -32601, message: 'Method not found' } }
              : { result }),
          }),
        );
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const waits: number[] = [];
    const real = globalThis.setTimeout;
    const timers = vi.spyOn(globalThis, 'setTimeout').mockImplementation(((
      run: () => void,
      ms?: number,
      ...rest: unknown[]
    ) => {
      if (ms !== 5_000 || !new Error().stack?.includes('features/connectors'))
        return real(run, ms, ...(rest as []));
      waits.push(ms);
      failing = false;
      return real(run, 0);
    }) as typeof setTimeout);
    const root = new Context();
    await root
      .plugin({
        apply(ctx: Context) {
          ctx.provide('systemPrompt', {
            tools: () => () => undefined,
            section: () => () => undefined,
            getSectionOrder: () => 0,
          });
        },
      })
      .await();
    await root.plugin(ToolRuntime, {}).await();
    const scope = createScope(root, agent);
    try {
      const state = connectors(() => `http://127.0.0.1:${port}/mcp`);
      const contribute = vi.fn<(setup: BotAgentSetup) => () => void>(() => () => undefined);
      await scope.ctx
        .inject(['tools'], (ctx) => {
          mountConnectors(
            ctx,
            { contributeBotAgentSetup: contribute, ownership: { resolve: vi.fn() } as never },
            state.service,
          );
          contribute.mock.calls[0]![0](ctx, agent, { botSlug: 'ada', rootRole: 'helper' } as never);
          return () => undefined;
        })
        .await();
      const names = () => root.tools.schemas(agent).map(({ name }) => name);
      await vi.waitFor(
        () => expect(names()).toContain('mcp__composio__COMPOSIO_SEARCH_TOOLS'),
        10_000,
      );
      expect(waits).toEqual([5_000]);
      expect(methods.filter((method) => method.startsWith('failed'))).not.toHaveLength(0);
    } finally {
      timers.mockRestore();
      await scope.dispose();
      await root.fiber.dispose();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  });
});

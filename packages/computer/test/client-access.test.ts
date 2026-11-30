// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mountEntry, mountHeader, type MountedView, type RpcCall } from './client-entry-fixture.js';
import { deferred } from './local-video-owner-fixture.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { createElement } = await import('react');
  const { shellPrimitives } = await import('../../client/test/primitive-mocks.js');
  const glyph = () => null;
  const dot = (props: { state?: string }) => createElement('span', { 'data-state': props.state });

  return {
    ...shellPrimitives(),
    Menu: glyph,
    StateDot: dot,
    Tooltip: ({ children }: { children: import('react').ReactNode }) => children,
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Computer entry Access Power control', () => {
  const botAccess = (computerAccess: boolean) => ({
    ok: true as const,
    value: { bots: [{ slug: 'ada', computerAccess }] },
  });

  const clickAction = (view: MountedView, label: string) =>
    act(async () => {
      const action = [...view.container.querySelectorAll('button')].find(
        (button) => button.textContent === label || button.getAttribute('aria-label') === label,
      );
      expect(action).toBeDefined();
      action?.click();
    });

  it.each([
    { ok: false as const, error: {} },
    { ok: true as const, value: { bots: [] } },
  ])('offers immediate retry and diagnostics after an unsuccessful read', async (failed) => {
    const read = deferred<Awaited<ReturnType<RpcCall>>>();
    const rpc = vi.fn<RpcCall>().mockResolvedValueOnce(failed).mockReturnValueOnce(read.promise);
    const view = mountHeader(rpc, 'ada');
    try {
      await view.render();
      await clickAction(view, '查看诊断信息');
      expect(view.container.querySelector('[role=dialog]')).not.toBeNull();
      await clickAction(view, '重试');
      expect(rpc).toHaveBeenCalledTimes(2);
      expect(view.container.querySelector('[role=status]')?.textContent).toBe(
        '正在读取电脑访问权限…',
      );
      await act(async () => read.resolve(botAccess(true)));
      expect(view.container.querySelector('button')?.getAttribute('aria-pressed')).toBe('true');
    } finally {
      await view.dispose();
    }
  });

  it('times out a stalled read and ignores an earlier response after a retry', async () => {
    vi.useFakeTimers();
    const old = deferred<Awaited<ReturnType<RpcCall>>>();
    const rpc = vi
      .fn<RpcCall>()
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce(botAccess(true));
    const view = mountHeader(rpc, 'ada');
    try {
      await view.render();
      await act(async () => vi.advanceTimersByTimeAsync(10_000));
      expect(view.container.querySelector('[role=status]')?.textContent).toBe('访问权限不可用');
      await clickAction(view, '重试');
      await act(async () => old.resolve(botAccess(false)));
      expect(view.container.querySelector('button')?.getAttribute('aria-pressed')).toBe('true');
    } finally {
      await view.dispose();
    }
  });

  it.each(['write', 'failure'] as const)(
    'keeps the last known access when a background read settles after %s',
    async (outcome) => {
      vi.useFakeTimers();
      const reload = deferred<Awaited<ReturnType<RpcCall>>>();
      const rpc = vi
        .fn<RpcCall>()
        .mockResolvedValueOnce(botAccess(outcome === 'failure'))
        .mockReturnValueOnce(reload.promise)
        .mockResolvedValueOnce({ ok: true, value: { bot: { computerAccess: true } } });
      const view = mountHeader(rpc, 'ada');
      try {
        await view.render();
        await view.hide();
        await act(async () => vi.advanceTimersByTimeAsync(5_001));
        await view.render();
        expect(rpc).toHaveBeenCalledTimes(2);
        if (outcome === 'write') {
          await act(async () => view.container.querySelector('button')?.click());
        }
        await act(async () =>
          reload.resolve(outcome === 'write' ? botAccess(false) : { ok: false, error: {} }),
        );
        expect(view.container.querySelector('button')?.getAttribute('aria-pressed')).toBe('true');
      } finally {
        await view.dispose();
      }
    },
  );

  it('shows loading until the Host returns the Bot Computer Access value', async () => {
    const pending = deferred<Awaited<ReturnType<RpcCall>>>();
    const rpcCall = vi.fn<RpcCall>(() => pending.promise);
    const view = mountHeader(rpcCall, 'ada');
    try {
      await view.render();
      expect(rpcCall).toHaveBeenCalledWith(
        '/api',
        'botharness/list',
        { args: {} },
        expect.any(AbortSignal),
      );
      expect(view.container.querySelector('[role=status]')?.textContent).toBe(
        '正在读取电脑访问权限…',
      );
      expect(view.container.querySelector('button')).toBeNull();

      await act(async () => {
        pending.resolve({ ok: true, value: { bots: [{ slug: 'ada', computerAccess: true }] } });
      });

      expect(view.container.querySelector('[role=status]')).toBeNull();
      expect(view.container.querySelector('button')?.getAttribute('aria-pressed')).toBe('true');
      expect(view.container.querySelector('button')?.disabled).toBe(false);
    } finally {
      await view.dispose();
    }
  });

  it('shows the Bot Computer Access and toggles it through the bridge', async () => {
    const calls: { endpoint: string; payload: unknown }[] = [];
    const rpcCall: RpcCall = async (_channel, endpoint, payload) => {
      calls.push({ endpoint, payload });
      if (endpoint === 'botharness/list') {
        return {
          ok: true,
          value: { bots: [{ slug: 'ada', displayName: 'Ada', computerAccess: false }] },
        };
      }
      if (endpoint === 'botharness/computerAccessSet') {
        return { ok: true, value: { bot: { slug: 'ada', computerAccess: true } } };
      }
      return { ok: false, error: { message: `unexpected ${endpoint}` } };
    };
    const view = mountHeader(rpcCall, 'ada');
    try {
      await view.render();
      const toggle = view.container.querySelector<HTMLButtonElement>('.bh-computer-access-power');
      expect(toggle).not.toBeNull();
      expect(toggle?.getAttribute('aria-pressed')).toBe('false');
      expect(view.expandableCalls).toContain(false);

      await act(async () => {
        toggle?.click();
      });

      expect(calls).toContainEqual({
        endpoint: 'botharness/computerAccessSet',
        payload: { args: { slug: 'ada', enabled: true } },
      });
      expect(toggle?.getAttribute('aria-pressed')).toBe('true');
      expect(view.expandableCalls.at(-1)).toBe(true);
      expect(view.expandCalls).toContain(true);
    } finally {
      await view.dispose();
    }
  });

  it('rolls the Power button back when the write rejects', async () => {
    const rpcCall: RpcCall = async (_channel, endpoint) => {
      if (endpoint === 'botharness/list') {
        return { ok: true, value: { bots: [{ slug: 'ada', computerAccess: true }] } };
      }
      throw new Error('bridge down');
    };
    const view = mountHeader(rpcCall, 'ada');
    try {
      await view.render();
      const toggle = view.container.querySelector<HTMLButtonElement>('.bh-computer-access-power');
      expect(toggle?.getAttribute('aria-pressed')).toBe('true');

      await act(async () => {
        toggle?.click();
      });

      expect(toggle?.getAttribute('aria-pressed')).toBe('true');
      expect(view.expandableCalls.at(-1)).toBe(true);
      expect(view.container.querySelector('[role=alert]')?.getAttribute('title')).toContain(
        '切换 Computer Access 失败',
      );
    } finally {
      await view.dispose();
    }
  });

  it('disables the Power button while the write is in flight', async () => {
    let release: ((result: { ok: true; value: unknown }) => void) | undefined;
    const rpcCall: RpcCall = (_channel, endpoint) => {
      if (endpoint === 'botharness/list') {
        return Promise.resolve({
          ok: true,
          value: { bots: [{ slug: 'ada', computerAccess: false }] },
        });
      }
      return new Promise<{ ok: true; value: unknown }>((resolve) => {
        release = resolve;
      });
    };
    const view = mountHeader(rpcCall, 'ada');
    try {
      await view.render();
      const toggle = view.container.querySelector<HTMLButtonElement>('.bh-computer-access-power');
      await act(async () => {
        toggle?.click();
      });
      expect(toggle?.disabled).toBe(true);
      expect(toggle?.getAttribute('aria-pressed')).toBe('false');
      expect(view.expandCalls).toEqual([]);
      await act(async () => {
        release?.({ ok: true, value: { bot: { slug: 'ada', computerAccess: true } } });
      });
      expect(toggle?.disabled).toBe(false);
      expect(toggle?.getAttribute('aria-pressed')).toBe('true');
    } finally {
      await view.dispose();
    }
  });

  it('explains when the sidebar entry has no PersonaBot slug', async () => {
    const rpcCall: RpcCall = async () => ({ ok: true, value: {} });
    const view = mountHeader(rpcCall, undefined);
    try {
      await view.render();
      expect(view.container.querySelector('button')).toBeNull();
      expect(view.container.querySelector('[role=status]')?.textContent).toBe('访问权限不可用');
    } finally {
      await view.dispose();
    }
  });

  it('shows an unavailable state when the Bot read fails', async () => {
    const view = mountHeader(async () => ({ ok: false, error: {} }), 'ada');
    try {
      await view.render();
      expect(view.container.querySelector('.bh-computer-access-power')).toBeNull();
      expect(view.container.querySelector('[role=status]')?.textContent).toBe('访问权限不可用');
    } finally {
      await view.dispose();
    }
  });

  it('keeps the Access Power control out of the body while guidance and the viewer render', async () => {
    const rpcCall: RpcCall = async (_channel, endpoint) => {
      if (endpoint === 'botharness/list') {
        return { ok: true, value: { bots: [{ slug: 'ada', computerAccess: true }] } };
      }
      return { ok: true, value: {} };
    };
    const guidance = mountEntry(rpcCall, 'ada', { probeAvailable: false });
    try {
      await guidance.render();
      expect(guidance.container.querySelector('.bh-computer-access-power')).toBeNull();
      expect(guidance.container.textContent).toContain('未检测到容器运行时');
    } finally {
      await guidance.dispose();
    }
    const running = mountEntry(rpcCall, 'ada', { state: 'running' });
    try {
      await running.render();
      expect(running.container.querySelector('.bh-computer-access-power')).toBeNull();
      expect(running.container.querySelector('iframe')).not.toBeNull();
    } finally {
      await running.dispose();
    }
  });
});

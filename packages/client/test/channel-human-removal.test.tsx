// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CHANNEL_REMOVAL_REFUSALS } from '@botharness/host-client/channel-human-removal';
import type { BridgeCall } from '../src/client/bridge.js';
import { BridgeCallError } from '../src/client/bridge.js';
import { channelRemovalErrorKey, RemoveHumanDialog } from '../src/client/channel-human-removal.js';
import { en, zh, zhTranslate as t } from '../src/client/locale.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
}));

let root: Root;
let host: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

it('has plain zh and en copy for every refusal, without naming who removed anyone', () => {
  for (const code of CHANNEL_REMOVAL_REFUSALS) {
    const key = channelRemovalErrorKey(new BridgeCallError(code, code));
    expect(key).toBe(`channelRemove.refused.${code}`);
    expect((zh as Record<string, string>)[key]).toBeTruthy();
    expect((en as Record<string, string>)[key]).toBeTruthy();
  }
  expect(channelRemovalErrorKey(new Error('offline'))).toBe('channelRemove.failed');
});

function button(text: string): HTMLButtonElement {
  const match = [...document.querySelectorAll('button')].find((node) => node.textContent === text);
  if (!match) throw new Error(`Missing ${text}`);
  return match;
}

it('names the person and their Bots, and retries with the same operation key', async () => {
  let fail = true;
  const call = vi.fn<BridgeCall>(async () =>
    fail
      ? { ok: false, error: { code: 'operation-key-conflict', message: 'x', details: {} } }
      : { ok: true, value: null },
  );
  const removed = vi.fn();
  await act(async () =>
    root.render(
      createElement(RemoveHumanDialog, {
        call,
        channelId: 'c1',
        human: { humanId: 'bo', name: 'Bo' },
        bots: [{ slug: 'scout', displayName: 'Scout' }],
        t,
        onClose: vi.fn(),
        onRemoved: removed,
      }),
    ),
  );
  expect(document.body.textContent).toContain(t('channelRemove.title', { name: 'Bo' }));
  expect(document.body.textContent).toContain('Scout');
  await act(async () => button(t('channelRemove.confirm')).click());
  expect(document.body.textContent).toContain(t('channelRemove.refused.operation-key-conflict'));
  expect(removed).not.toHaveBeenCalled();
  fail = false;
  await act(async () => button(t('channelRemove.confirm')).click());
  expect(removed).toHaveBeenCalledTimes(1);
  const keys = call.mock.calls.map(
    ([, payload]) => (payload as { operationKey: string }).operationKey,
  );
  expect(keys).toHaveLength(2);
  expect(keys[0]).toMatch(/^remove-/u);
  expect(keys[1]).toBe(keys[0]);
});

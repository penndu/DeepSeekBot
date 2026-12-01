// @vitest-environment jsdom
import { type BridgeCall } from '../src/client/bridge.js';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

const writes: Record<string, unknown>[] = [];
const call: BridgeCall = async (endpoint, payload) => {
  if (endpoint === 'hostPreferences')
    return {
      ok: true,
      value: { revision: 1, values: { autoAcceptGroupInvites: true, botHopLimit: 40 } },
    };
  if (endpoint === 'hostPreferencesSet') {
    writes.push(payload);
    return {
      ok: true,
      value: { revision: 2, values: { autoAcceptGroupInvites: false, botHopLimit: 40 } },
    };
  }
  return { ok: false, error: { code: 'unsupported', message: endpoint, details: {} } };
};

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
}));

import { zhTranslate as t } from '../src/client/locale.js';
import {
  HostAdvancedSettings,
  HostCollaborationSettings,
} from '../src/client/host-preferences-view.js';

afterEach(() => {
  document.body.replaceChildren();
});

it('writes Bot collaboration to the chosen Host', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(<HostCollaborationSettings call={call} t={t} />));
  await act(async () => undefined);
  const text = host.textContent ?? '';
  expect(text).toContain(t('messaging.section.bots'));
  expect(text).toContain(t('groupAutoAccept.row.title'));
  const toggle = host.querySelector<HTMLElement>(
    `[role="switch"][aria-label="${t('groupAutoAccept.row.title')}"]`,
  );
  expect(toggle?.getAttribute('aria-checked')).toBe('true');
  await act(async () => toggle?.click());
  expect(writes).toEqual([
    { input: { expectedRevision: 1, patch: { autoAcceptGroupInvites: false } } },
  ]);
  act(() => root.unmount());
});

it('writes developer mode and Session visibility to the chosen Host', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  writes.length = 0;
  await act(async () => root.render(<HostAdvancedSettings call={call} t={t} />));
  await act(async () => undefined);
  for (const key of [
    'developer.row.title',
    'botSessions.row.title',
    'approvalReviewSessions.row.title',
  ] as const) {
    const toggle = host.querySelector<HTMLElement>(`[role="switch"][aria-label="${t(key)}"]`);
    await act(async () => toggle?.click());
    await act(async () => undefined);
  }
  expect(writes.map((write) => Object.keys((write['input'] as { patch: object }).patch))).toEqual([
    ['developerMode'],
    ['showBotSessions'],
    ['showApprovalReviewSessions'],
  ]);
  act(() => root.unmount());
});

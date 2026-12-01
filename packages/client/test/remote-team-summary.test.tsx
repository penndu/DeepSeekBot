// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () =>
  (await import('./primitive-mocks.js')).shellPrimitives(),
);
import { fakeTeamMode } from '../../host-client/test/reader-fixtures.js';
import type { BridgeCall } from '../src/client/bridge.js';
import { zhTranslate as t } from '../src/client/locale.js';
import { RemoteTeamSummary } from '../src/client/remote-team-summary.js';

afterEach(() => document.body.replaceChildren());

it('shows the Owner the Team state of that Host and offers no local action', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  let fail = true;
  const call: BridgeCall = async (method) => {
    expect(method).toBe('teamMode');
    if (fail) throw new Error('offline');
    return { ok: true, value: { ...fakeTeamMode(), enabled: true } };
  };
  await act(async () => root.render(<RemoteTeamSummary call={call} t={t} />));
  expect(host.textContent).toContain(t('team.error.load'));
  fail = false;
  await act(async () => host.querySelector('button')?.click());
  expect(host.textContent).toContain(t('team.mode.on'));
  expect(host.querySelector('[data-team-row="owner-password"]')).not.toBeNull();
  expect(host.querySelector('button')).toBeNull();
  act(() => root.unmount());
});

// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fakeTeamMode } from '../../host-client/test/reader-fixtures.js';
import type { BridgeCall } from '../src/client/bridge.js';
import { zhTranslate } from '../src/client/locale.js';
import { ALL_PERMISSIONS } from '../../core/src/team-policy/permissions.js';
import { TeamSection } from '../src/client/team-settings.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
}));

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
});

async function show(kind: 'owner' | 'member', enabled = true) {
  const call = vi.fn<BridgeCall>(async (method) => {
    if (method === 'teamMode')
      return {
        ok: true,
        value: {
          ...fakeTeamMode({ kind, permissions: kind === 'member' ? [...ALL_PERMISSIONS] : [] }),
          enabled,
          ownerPasswordSet: true,
          memberUrls: ['https://a.test/team/'],
        },
      };
    return { ok: true, value: [] };
  });
  const open = vi.fn();
  await act(async () =>
    root.render(<TeamSection call={call} t={zhTranslate} openTeamWorkbench={open} />),
  );
  return { call, open };
}

const has = (selector: string) => host.querySelector(selector) !== null;
const MOVED = [
  '[data-team-row="address"]',
  '[data-team-row="insecure-http"]',
  '[data-team-row="roles"]',
  '[data-team-row="shared-spaces"]',
  '[data-team-row="usage-period"]',
  '[data-team-row="private-content"]',
  '[data-team-row="audit-verify"]',
  '[data-team-member]',
];

it.each(['owner', 'member'] as const)(
  'leaves %s a status summary and a way into the workbench',
  async (kind) => {
    const { call, open } = await show(kind);
    for (const selector of MOVED) expect(has(selector), selector).toBe(false);
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[data-team-open-workbench]')!.click(),
    );
    expect(open).toHaveBeenCalledOnce();
    expect(new Set(call.mock.calls.map(([method]) => method))).toEqual(new Set(['teamMode']));
  },
);

it('keeps the Owner password for the Owner', async () => {
  await show('owner');
  expect(has('[data-team-row="owner-password"]')).toBe(true);
});

it('keeps a member’s own password, sign-out and devices', async () => {
  await show('member');
  for (const key of ['team.account.password', 'team.account.signOut', 'team.devices.mine'] as const)
    expect(host.textContent).toContain(zhTranslate(key));
});

it('offers a member no workbench while Team mode is off', async () => {
  await show('member', false);
  expect(has('[data-team-open-workbench]')).toBe(false);
});

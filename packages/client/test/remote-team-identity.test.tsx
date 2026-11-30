// @vitest-environment jsdom
import type { HostClient } from '@botharness/host-client/client';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import type { BridgeCall } from '../src/client/bridge.js';
import { remoteHostSettings } from '../src/client/remote-host-actions.js';
import type { TeamModeView } from '../src/client/team-bridge.js';
import { setTeamModeSnapshot, useTeamMember } from '../src/client/team-state.js';

const memberView: TeamModeView = {
  enabled: true,
  ownerPasswordSet: true,
  insecureHttpAllowed: false,
  memberUrls: [],
  isolation: 'trial',
  viewer: {
    humanId: 'remote-member',
    kind: 'member',
    displayName: 'Remote member',
    mustChangePassword: false,
    owner: false,
    permissions: ['models.configure'],
    roleIds: [],
  },
};

it('keeps this page’s own identity when a remote Host reports the viewer as a member', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const Probe = () => createElement('p', {}, useTeamMember() ? 'member' : 'owner');
  await act(async () => root.render(createElement(Probe)));
  const client = {
    getSnapshot: () => ({ connection: { status: 'connected' } }),
    subscribe: () => () => undefined,
  } as unknown as HostClient;
  await act(async () => setTeamModeSnapshot(remoteHostSettings(client).call, memberView));
  expect(container.textContent).toBe('owner');
  const local = (async () => ({ ok: true, value: memberView })) as unknown as BridgeCall;
  await act(async () => setTeamModeSnapshot(local, memberView));
  expect(container.textContent).toBe('member');
  await act(async () => root.unmount());
  container.remove();
});

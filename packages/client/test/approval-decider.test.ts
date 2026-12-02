// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { approvalDeciderShown } from '@botharness/host-client/shared/approval-decider';
import type { BridgeActions } from '../src/client/actions.js';
import type { BridgeCall } from '../src/client/bridge.js';
import type { ApprovalCardView, ChannelHumanMember } from '../src/client/store.js';

const { ApprovalDecider, ChannelApprovalDecider } = await import('../src/client/approval-mask.js');
const { refreshTeamMode } = await import('../src/client/team-state.js');
const { fakeTeamMode } = await import('../../host-client/test/reader-fixtures.js');
const { en } = await import('../src/client/locale.js');

const t = ((key: string, params?: Record<string, unknown>) =>
  Object.entries(params ?? {}).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
    (en as Record<string, string>)[key] ?? key,
  )) as Parameters<typeof ApprovalDecider>[0]['t'];

const owner: ChannelHumanMember = { humanId: 'owner', displayName: 'Ada' };
const member: ChannelHumanMember = { humanId: 'member', displayName: 'Lin', avatarVersion: 'v2' };

const decided = (humanId: string, displayName?: string): ApprovalCardView => ({
  masked: false,
  kind: 'tool-approval',
  botSlug: 'tob',
  state: 'allowed-once',
  requestedAt: '2026-11-30T00:00:00.000Z',
  opaque: false,
  decidedBy: { humanId, ...(displayName === undefined ? {} : { displayName }) },
});

const mounted: (() => void)[] = [];
afterEach(() => {
  for (const unmount of mounted.splice(0)) unmount();
});

async function render(element: ReturnType<typeof createElement>): Promise<HTMLElement> {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(element));
  mounted.push(() => {
    act(() => root.unmount());
    host.remove();
  });
  return host;
}

describe('who decided an approval', () => {
  it('stays hidden while Team mode is off', () => {
    expect(
      approvalDeciderShown({ teamMode: false, deciderId: 'owner', humanMembers: [owner, member] }),
    ).toBe(false);
  });

  it('stays hidden when the only Human in the Channel decided', () => {
    expect(
      approvalDeciderShown({ teamMode: true, deciderId: 'owner', humanMembers: [owner] }),
    ).toBe(false);
    expect(approvalDeciderShown({ teamMode: true, deciderId: 'owner', humanMembers: [] })).toBe(
      false,
    );
  });

  it('shows when several Humans could have decided', () => {
    expect(
      approvalDeciderShown({ teamMode: true, deciderId: 'member', humanMembers: [owner, member] }),
    ).toBe(true);
  });

  it('shows when someone outside a one-Human Channel decided', () => {
    expect(
      approvalDeciderShown({ teamMode: true, deciderId: 'owner', humanMembers: [member] }),
    ).toBe(true);
  });

  it('renders the avatar, the name and the action in Team mode', async () => {
    const host = await render(
      createElement(ApprovalDecider, {
        approval: decided('member', 'Lin'),
        teamMode: true,
        humanMembers: [owner, member],
        avatars: undefined,
        t,
      }),
    );
    const row = host.querySelector('[data-approval-decider="member"]');
    expect(row).not.toBeNull();
    expect(row?.querySelector('[data-approval-decider-avatar]')).not.toBeNull();
    expect(row?.textContent).toContain('Lin');
    expect(row?.textContent).toContain(en['approval.decided']);
  });

  it('renders nothing in a one-Human DM', async () => {
    const host = await render(
      createElement(ApprovalDecider, {
        approval: decided('owner', 'Ada'),
        teamMode: true,
        humanMembers: [owner],
        avatars: undefined,
        t,
      }),
    );
    expect(host.querySelector('[data-approval-decider]')).toBeNull();
  });

  const teamCall = (enabled: boolean) =>
    vi.fn<BridgeCall>(async () => ({ ok: true, value: { ...fakeTeamMode(), enabled } }));
  const channelDecider = (approval: ApprovalCardView, call: BridgeCall) =>
    createElement(ChannelApprovalDecider, {
      approval,
      actions: { teamCall: call } as unknown as BridgeActions,
      humanMembers: [owner, member],
      t,
    });

  it('names the decider in a Team Channel and nobody once Team mode is off', async () => {
    const on = teamCall(true);
    await refreshTeamMode(on);
    const shown = await render(channelDecider(decided('member', 'Lin'), on));
    expect(shown.textContent).toContain('Lin');
    const off = teamCall(false);
    await refreshTeamMode(off);
    const hidden = await render(channelDecider(decided('member', 'Lin'), off));
    expect(hidden.querySelector('[data-approval-decider]')).toBeNull();
  });

  it.each([
    ['a waiting card', { ...decided('member'), state: 'pending', decidedBy: undefined }],
    ['a masked card', { ...decided('member'), masked: true, decidedBy: undefined }],
  ])('reads no Team state for %s', async (_name, approval) => {
    const call = teamCall(true);
    const host = await render(channelDecider(approval as unknown as ApprovalCardView, call));
    expect(host.textContent).toBe('');
    expect(call).not.toHaveBeenCalled();
  });
});

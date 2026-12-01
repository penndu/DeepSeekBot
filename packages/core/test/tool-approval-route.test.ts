import { join } from 'node:path';
import { SessionId } from '@deepseek-ai/dsh-session';
import { ToolCallId } from '@deepseek-ai/dsh-llm';
import { expect, it, vi } from 'vitest';
import { createChannelStore } from '../src/channels/store.js';
import { OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { approvalRoute } from '../src/workspaces/tool-approval-route.js';
import type { ToolApprovalOrigin } from '../src/workspaces/tool-approval-types.js';
import { createTempRoot } from './helpers.js';

const query = { sessionId: SessionId('session'), callId: ToolCallId('call') };
const turn = (channelId: string): ToolApprovalOrigin => ({ kind: 'turn', channelId });

function fixture() {
  const channels = createChannelStore({
    rootDir: join(createTempRoot('tool-approval-route-'), 'channels'),
  });
  return {
    channels,
    ada: channels.getOrCreateDm(owner, 'ada', 'Ada')!,
    bea: channels.getOrCreateDm(owner, 'bea', 'Bea')!,
    joined: channels.createGroup(owner, { name: 'Joined', members: ['ada'] }),
    other: channels.createGroup(owner, { name: 'Other', members: ['bea'] }),
  };
}

it('prefers a direct origin, then the tracked origin, then the turn', () => {
  const { channels, ada, joined } = fixture();
  const lookup = vi.fn(() => turn(ada.id));
  const direct: ToolApprovalOrigin = { kind: 'direct', channelId: ada.id };
  const tracked = { botSlug: 'ada', role: 'orchestrator' as const };
  const route = (origin?: ToolApprovalOrigin, stored?: ToolApprovalOrigin) =>
    approvalRoute(
      channels,
      { ...tracked, ...(stored && { origin: stored }) },
      origin,
      lookup,
      query,
    );
  expect(route(direct, turn(joined.id))).toMatchObject({ origin: direct, channel: { id: ada.id } });
  expect(route(undefined, turn(joined.id))).toMatchObject({ channel: { id: joined.id } });
  expect(lookup).not.toHaveBeenCalled();
  expect(route()).toMatchObject({ origin: turn(ada.id), channel: { id: ada.id } });
  expect(lookup).toHaveBeenCalledExactlyOnceWith(query);
});

it.each(['other', 'bea', 'missing'] as const)(
  'refuses an origin in a Channel the Bot does not hold: %s',
  (place) => {
    const { channels, ...places } = fixture();
    const channelId = place === 'missing' ? 'missing' : places[place].id;
    const route = approvalRoute(
      channels,
      { botSlug: 'ada', role: 'orchestrator' },
      undefined,
      () => turn(channelId),
      query,
    );
    expect(route).toBeUndefined();
  },
);

it('refuses an Orchestrator call without an origin and sends an Assignment call to the Bot DM', () => {
  const { channels, ada } = fixture();
  const lookup = vi.fn(() => undefined);
  const route = (role: 'orchestrator' | 'assignment', find?: () => undefined) =>
    approvalRoute(channels, { botSlug: 'ada', role }, undefined, find, query);
  expect(route('orchestrator', lookup)).toBeUndefined();
  expect(route('orchestrator')).toMatchObject({ channel: { id: ada.id } });
  expect(route('assignment', lookup)).toEqual({ origin: undefined, channel: ada });
  expect(lookup).toHaveBeenCalledOnce();
});

it('keeps the origin and delivers an access request to the Host Owner DM', () => {
  const { channels, ada, joined } = fixture();
  const route = approvalRoute(
    channels,
    { botSlug: 'ada', role: 'orchestrator' },
    undefined,
    () => turn(joined.id),
    { ...query, connectorOwner: owner },
  );
  expect(route).toMatchObject({ origin: turn(joined.id), channel: { id: ada.id } });
});

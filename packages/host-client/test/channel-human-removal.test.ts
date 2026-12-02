import { describe, expect, it, vi } from 'vitest';

import {
  CHANNEL_REMOVAL_REFUSALS,
  channelRemovalRefusal,
  readRemovableHumans,
  removeChannelHuman,
} from '../src/channel-human-removal';
import { fakeTeamMode } from './reader-fixtures';

function host({
  viewer = { kind: 'member', humanId: 'ann' } as { kind: 'owner' | 'member'; humanId: string },
  role = 'owner',
  visibility = 'private',
  enabled = true,
  refuse = new Map<string, string>(),
} = {}) {
  const call = vi.fn(async (method: string, args: Record<string, unknown> = {}) => {
    if (method === 'teamMode') return { ...fakeTeamMode(viewer), enabled };
    if (method === 'channelGet')
      return {
        channel: { id: 'c1', type: 'group', name: 'Plans', members: [] },
        role,
        visibility: { kind: visibility },
      };
    if (method === 'channelHumanRemovalPreview') {
      const code = refuse.get(String(args['humanId']));
      if (code !== undefined) throw Object.assign(new Error(code), { code });
      return { humanId: args['humanId'], bots: [{ slug: 'b1', displayName: 'Scout' }] };
    }
    throw new Error(`unexpected ${method}`);
  });
  return { call };
}

const previews = (fake: ReturnType<typeof host>) =>
  fake.call.mock.calls
    .filter(([method]) => method === 'channelHumanRemovalPreview')
    .map(([, args]) => args?.['humanId']);

describe('who a viewer may remove from a Channel', () => {
  it('offers the Channel owner everyone the Host would remove, never themselves', async () => {
    const fake = host({ refuse: new Map([['cy', 'owner-protected']]) });
    const removable = await readRemovableHumans(fake, 'c1', ['ann', 'bo', 'cy']);
    expect([...removable.keys()]).toEqual(['bo']);
    expect(removable.get('bo')).toEqual([{ slug: 'b1', displayName: 'Scout' }]);
    expect(previews(fake)).toEqual(['bo', 'cy']);
  });

  it.each([
    ['an ordinary member', { role: 'member' }],
    ['a public Channel', { visibility: 'public' }],
    ['a role Channel', { visibility: 'roles' }],
    ['Team mode off', { enabled: false }],
  ])('offers nobody to %s and asks no previews', async (_name, options) => {
    const fake = host(options);
    expect((await readRemovableHumans(fake, 'c1', ['ann', 'bo'])).size).toBe(0);
    expect(previews(fake)).toEqual([]);
  });

  it('lets a Host Owner who joined the Channel remove people, but not one who did not join', async () => {
    const viewer = { kind: 'owner' as const, humanId: 'ann' };
    const joined = host({ viewer, role: 'member' });
    expect([...(await readRemovableHumans(joined, 'c1', ['ann', 'bo'])).keys()]).toEqual(['bo']);
    const outside = host({ viewer, role: 'member' });
    expect((await readRemovableHumans(outside, 'c1', ['bo', 'cy'])).size).toBe(0);
  });

  it('sends the operation key and names every refusal code', async () => {
    const call = vi.fn(async () => null);
    await removeChannelHuman({ call }, 'c1', 'bo', 'remove-0000000000');
    expect(call).toHaveBeenCalledWith('channelHumanRemove', {
      channelId: 'c1',
      humanId: 'bo',
      operationKey: 'remove-0000000000',
    });
    for (const code of CHANNEL_REMOVAL_REFUSALS)
      expect(channelRemovalRefusal(Object.assign(new Error(code), { code }))).toBe(code);
    expect(channelRemovalRefusal(new Error('offline'))).toBeUndefined();
  });
});

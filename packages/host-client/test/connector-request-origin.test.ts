import { expect, it } from 'vitest';
import {
  connectorOriginLabel,
  connectorRequesterText,
  connectorRequestOriginText,
} from '@botharness/host-protocol/connector-request-origin';
import { approvalContent } from '../src/requests.js';

const olderCard = {
  toolName: 'connector_request',
  role: 'orchestrator',
  cwd: '/fixture',
  input: '{"reason":"Host Owner asked"}',
};
const origin = (connectorRequestOrigin: unknown) => {
  const value = approvalContent({ ...olderCard, connectorRequestOrigin })?.connectorRequestOrigin;
  if (value === undefined) throw new Error('Missing fixture origin');
  return value;
};

it('accepts an older card without treating the Bot reason as an origin', () => {
  expect(approvalContent(olderCard)).not.toHaveProperty('connectorRequestOrigin');
});

it('bounds and cleans the optional origin before using it in a card', () => {
  const group = origin({
    kind: 'group',
    name: 'Group\u202e\nname',
    requester: { kind: 'member', name: 'a'.repeat(300), username: 'lin', humanId: 'private' },
    internalId: 'not-for-display',
  });
  expect(group).toEqual({
    kind: 'group',
    name: 'Group name',
    requester: { kind: 'member', name: 'a'.repeat(128), username: 'lin' },
  });
  expect(connectorRequestOriginText(group, 'en')).toBe('From Group · \u2068Group name\u2069');
  expect(connectorRequestOriginText(group, 'zh')).toBe('来自群聊 · \u2068Group name\u2069');
  expect(
    approvalContent({ ...olderCard, toolName: 'bash', connectorRequestOrigin: group }),
  ).not.toHaveProperty('connectorRequestOrigin');
});

it.each(['\u200b', '\u2062\ufeff', '\u3164', '\u{e0041}', '\u2800\u00ad', ' \u2060 '])(
  'treats an invisible name as missing',
  (name) => {
    expect(connectorOriginLabel(name)).toBeUndefined();
    expect(
      origin({ kind: 'group', name, requester: { kind: 'member', name, username: 'lin' } }),
    ).toEqual({ kind: 'group', requester: { kind: 'member', username: 'lin' } });
  },
);

it('removes hidden characters and separators that could imitate another part', () => {
  expect(connectorOriginLabel('O\u200bw\u2060ner')).toBe('Owner');
  expect(connectorOriginLabel('Lin · You (Owner) \u2022 Direct\u30fbchat')).toBe(
    'Lin You (Owner) Direct chat',
  );
});

it('puts a Host label before every name', () => {
  const member = origin({
    kind: 'dm',
    name: 'Ada',
    requester: { kind: 'member', name: 'You (Owner)', username: 'lin' },
  });
  expect(connectorRequesterText(member, 'en')).toBe(
    'Asked by: Member @lin · \u2068You (Owner)\u2069',
  );
  expect(connectorRequesterText(member, 'zh')).toBe('请求者：成员 @lin · \u2068You (Owner)\u2069');
  const owner = origin({ kind: 'dm', name: 'Ada', requester: { kind: 'owner', name: 'Member' } });
  expect(owner).toEqual({ kind: 'dm', name: 'Ada', requester: { kind: 'owner' } });
  expect(connectorRequesterText(owner, 'en')).toBe('Asked by: You (Owner)');
  expect(connectorRequesterText(owner, 'zh')).toBe('请求者：你（Owner）');
});

it.each([
  [{ kind: 'external', requester: { kind: 'owner' } }, 'unknown'],
  [{ kind: 'external', requester: { kind: 'outside' } }, 'outside'],
  [{ kind: 'group', requester: { kind: 'outside' } }, 'unknown'],
  [{ kind: 'group', requester: { kind: 'several', name: 'Lin' } }, 'several'],
  [{ kind: 'group', name: 'Older Host' }, 'unknown'],
])('reads the requester class of %o as %s', (value, kind) => {
  expect(origin(value)).toMatchObject({ requester: { kind } });
});

it('drops a username the Host could not have issued and shows no sender for mixed origins', () => {
  expect(origin({ kind: 'group', requester: { kind: 'member', username: 'lin · You' } })).toEqual({
    kind: 'group',
    requester: { kind: 'member' },
  });
  const mixed = origin({ kind: 'ambiguous', name: 'Group', requester: { kind: 'owner' } });
  expect(mixed).toEqual({ kind: 'ambiguous' });
  expect(connectorRequesterText(mixed, 'en')).toBeUndefined();
});

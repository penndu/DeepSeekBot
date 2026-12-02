import { connectorRequestAccess } from '../src/shared/connector-request';
import { expect, it } from 'vitest';
import {
  connectorCaveatText,
  connectorOriginLabel,
  connectorRequestOriginText,
  connectorSenderText,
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
    sender: { kind: 'member', name: 'a'.repeat(300), username: 'lin', humanId: 'private' },
    internalId: 'not-for-display',
  });
  expect(group).toEqual({
    kind: 'group',
    name: 'Group name',
    sender: { kind: 'member', name: 'a'.repeat(128), username: 'lin' },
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
      origin({ kind: 'group', name, sender: { kind: 'member', name, username: 'lin' } }),
    ).toEqual({ kind: 'group', sender: { kind: 'member', username: 'lin' } });
  },
);

it('removes hidden characters and separators that could imitate another part', () => {
  expect(connectorOriginLabel('O\u200bw\u2060ner')).toBe('Owner');
  expect(connectorOriginLabel('Lin · You (Owner) \u2022 Direct\u30fbchat')).toBe(
    'Lin You (Owner) Direct chat',
  );
  for (const separator of '\u00b7\ua78f\u25e6\u2981\u16eb\u2502\u2503\uff5c|')
    expect(connectorOriginLabel(`Lin ${separator} You (Owner)`)).toBe('Lin You (Owner)');
});

it('puts a Host label before every name', () => {
  const member = origin({
    kind: 'dm',
    name: 'Ada',
    sender: { kind: 'member', name: 'You (Owner)', username: 'lin' },
  });
  expect(connectorSenderText(member, 'en')).toBe(
    'Latest message from: Member @lin · \u2068You (Owner)\u2069',
  );
  expect(connectorSenderText(member, 'zh')).toBe(
    '最新消息来自：成员 @lin · \u2068You (Owner)\u2069',
  );
  const owner = origin({ kind: 'dm', name: 'Ada', sender: { kind: 'owner', name: 'Member' } });
  expect(owner).toEqual({ kind: 'dm', name: 'Ada', sender: { kind: 'owner' } });
  expect(connectorSenderText(owner, 'en')).toBe('Latest message from: You (Owner)');
  expect(connectorSenderText(owner, 'zh')).toBe('最新消息来自：你（Owner）');
});

it.each([
  [{ kind: 'external', sender: { kind: 'owner' } }, 'unknown'],
  [{ kind: 'external', sender: { kind: 'outside' } }, 'outside'],
  [{ kind: 'group', sender: { kind: 'outside' } }, 'outside'],
  [{ kind: 'group', sender: { kind: 'several', name: 'Lin' } }, 'several'],
  [{ kind: 'group', sender: 'Lin' }, 'unknown'],
  [{ kind: 'group', sender: { kind: 'newer-class' } }, 'unknown'],
  [{ kind: 'external', sender: { kind: 'bot' } }, 'bot'],
])('reads the sender class of %o as %s', (value, kind) => {
  expect(origin(value)).toMatchObject({ sender: { kind } });
});

it('drops a username the Host could not have issued and shows no sender for mixed origins', () => {
  expect(origin({ kind: 'group', sender: { kind: 'member', username: 'lin · You' } })).toEqual({
    kind: 'group',
    sender: { kind: 'member' },
  });
  const mixed = origin({ kind: 'ambiguous', name: 'Group', sender: { kind: 'owner' } });
  expect(mixed).toEqual({ kind: 'ambiguous' });
  expect(connectorSenderText(mixed, 'en')).toBeUndefined();
});

it.each(['group', 'dm', 'external', 'ambiguous', 'unknown'] as const)(
  'never names one sender as the source of a %s request from several people',
  (kind) => {
    const several = origin({ kind, sender: { kind: 'several', username: 'lin' } });
    expect(several).toEqual({ kind, sender: { kind: 'several' } });
    expect(connectorSenderText(several, 'en')).toBe('Messages from: Several people');
    expect(connectorSenderText(several, 'zh')).toBe('消息来自：多人');
  },
);

it('adds no sender line when the Host recorded none', () => {
  const older = origin({ kind: 'group', name: 'Finance' });
  expect(older).toEqual({ kind: 'group', name: 'Finance' });
  expect(connectorSenderText(older, 'en')).toBeUndefined();
});

it('keeps one caveat for every conversation', () => {
  expect(connectorCaveatText('en')).toBe('The Bot may be acting on earlier messages from others.');
  expect(connectorCaveatText('zh')).toBe('Bot 也可能是在处理其他人更早的消息。');
});

it('never reads a remote MCP app as read only', () => {
  const request = { service: 'ledgerly', name: 'Ledgerly', access: 'read' as const, reason: '' };
  const account = { accountId: 'm', label: 'Books', holder: 'shared' as const };
  for (const found of [{ provider: 'mcp' }, { provider: 'mcp', access: 'read' as const }])
    expect(connectorRequestAccess(request, found)).toBeUndefined();
  expect(connectorRequestAccess(request, { provider: 'mcp', access: 'write' })).toBe('write');
  expect(connectorRequestAccess(request, { provider: 'composio' })).toBe('read');
  expect(connectorRequestAccess({ ...request, account })).toBe('read');
  const remote = { ...request, service: 'mcp_ledgerly' };
  expect(connectorRequestAccess(remote)).toBeUndefined();
  expect(connectorRequestAccess({ ...remote, account })).toBeUndefined();
  expect(connectorRequestAccess({ ...remote, access: 'write', account })).toBe('write');
});

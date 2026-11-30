import { expect, it } from 'vitest';
import { connectorRequestOriginText } from '@botharness/host-protocol/connector-request-origin';
import { approvalContent } from '../src/requests.js';

const olderCard = {
  toolName: 'connector_request',
  role: 'orchestrator',
  cwd: '/fixture',
  input: '{"reason":"Host Owner asked"}',
};

it('accepts an older card without treating the Bot reason as an origin', () => {
  expect(approvalContent(olderCard)).not.toHaveProperty('connectorRequestOrigin');
});

it('bounds and cleans the optional origin before using it in a card', () => {
  const origin = approvalContent({
    ...olderCard,
    connectorRequestOrigin: {
      kind: 'group',
      name: 'Group\u202e name',
      human: 'a'.repeat(300),
      internalId: 'not-for-display',
    },
  })?.connectorRequestOrigin;
  expect(origin).toEqual({ kind: 'group', name: 'Group name', human: 'a'.repeat(128) });
  if (origin === undefined) throw new Error('Missing fixture origin');
  expect(connectorRequestOriginText(origin, 'en')).toContain('From Group');
  expect(connectorRequestOriginText(origin, 'zh')).toContain('来自群聊');
  expect(
    approvalContent({ ...olderCard, toolName: 'bash', connectorRequestOrigin: origin }),
  ).not.toHaveProperty('connectorRequestOrigin');
});

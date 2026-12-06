import { Peer } from '@deepseek-ai/dsh-client-connection';
import { afterEach, describe, expect, it } from 'vitest';
import { OWNER_HUMAN_CONTEXT as owner } from '../src/humans/context.js';
import { actors, cleanup } from './team-mode-fixtures.js';

afterEach(cleanup);

describe('Relay list pages over the remote gateway', () => {
  it('accepts the chat list page and preview arguments from a member device', async () => {
    const f = await actors();
    f.registry.create({ slug: 'ownerbot', displayName: 'Sender Marker' });
    for (const name of ['First plans', 'Second plans']) {
      const group = f.channels.createGroup(owner, { name, members: ['ownerbot'] });
      f.team.channelAccess.addMember(owner, group.id, f.human.humanId);
      await f.channels.appendMessage(owner, group.id, {
        id: `m-${group.id}`,
        at: '2026-12-06T00:00:00Z',
        author: { kind: 'bot', slug: 'ownerbot' },
        body: `${'long body '.repeat(40)}end`,
      });
    }

    const first = (await f.invoke('channels', { preview: true, limit: 1 })) as {
      channels: { latestMessage?: { body: string } }[];
      nextCursor?: string;
    };
    expect(first.channels).toHaveLength(1);
    expect(first.channels[0]?.latestMessage?.body.endsWith('…')).toBe(true);
    expect(first.nextCursor).toEqual(expect.any(String));
    const second = (await f.invoke('channels', {
      preview: true,
      limit: 1,
      cursor: first.nextCursor,
    })) as { channels: unknown[]; nextCursor?: string };
    expect(second.channels).toHaveLength(1);
    expect(second.nextCursor).toBeUndefined();

    await expect(
      f.invoke('channelListChanges', { sinceSeq: 0, preview: true }),
    ).resolves.toMatchObject({ cursor: { seq: expect.any(Number) } });
  });

  it('passes the transcript window arguments through to the Host', async () => {
    const f = await actors();
    f.registry.create({ slug: 'ownerbot', displayName: 'Sender Marker' });
    f.ownership.claim({
      sessionId: 's-page',
      botSlug: 'ownerbot',
      rootRole: 'orchestrator',
      at: '2026-12-06T00:00:00.000Z',
    });
    const peer = new Peer(f.ctx, { principal: { kind: 'owner' } });
    const transcript = (window: Record<string, unknown>) =>
      f.gateway.invoke({
        namespace: 'botharness',
        method: 'sessionTranscript',
        args: { slug: 'ownerbot', sessionId: 's-page', ...window },
        peer,
      });
    await expect(transcript({ limit: 0 })).rejects.toThrow(/limit must be an integer/);
    await expect(transcript({ before: 0, limit: 5, maxBytes: 8192 })).rejects.not.toMatchObject({
      code: 'gateway/arguments-invalid',
    });
  });
});

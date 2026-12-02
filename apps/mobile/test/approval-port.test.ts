import { describe, expect, it, vi } from 'vitest';

import type { HostClient } from '@botharness/host-client/client';
import { approvalCardPort } from '../src/ui/chat/approval-port';

const ref = { channelId: 'dm-qa', messageId: 'card', botSlug: 'qa' };

function host(answer: (method: string, args?: Record<string, unknown>) => unknown) {
  const call = vi.fn(async (method: string, args?: Record<string, unknown>) =>
    answer(method, args),
  );
  return { client: { call } as unknown as HostClient, call };
}

describe('approval card port', () => {
  it('lists chat platform accounts and connects one through the Host', async () => {
    const { client, call } = host((_method, args) =>
      args?.['selection'] === undefined
        ? {
            kind: 'accounts',
            platform: 'discord',
            reuseUnavailable: false,
            choices: [{ id: 'a', identity: 'a', name: 'QA a', state: 'available' }],
          }
        : { kind: 'accepted' },
    );
    const after = vi.fn();
    const port = approvalCardPort(client, ref, { after });
    await expect(port.imConnect!.accounts()).resolves.toMatchObject({
      kind: 'accounts',
      choices: [{ id: 'a' }],
    });
    expect(after).not.toHaveBeenCalled();
    await expect(port.imConnect!.use('a', true)).resolves.toBe('accepted');
    expect(call).toHaveBeenLastCalledWith('imConnectAccount', {
      channelId: 'dm-qa',
      messageId: 'card',
      selection: { id: 'a', confirmMove: true },
    });
    expect(after).toHaveBeenCalledOnce();
  });

  it('checks the connection before every Host step', async () => {
    const { client, call } = host(() => ({ kind: 'accepted' }));
    const port = approvalCardPort(client, ref, {
      before: () => {
        throw new Error('activity-source-unavailable');
      },
    });
    await expect(port.imConnect!.accounts()).rejects.toThrow('activity-source-unavailable');
    await expect(port.imConnect!.use('a')).rejects.toThrow('activity-source-unavailable');
    expect(call).not.toHaveBeenCalled();
  });
});

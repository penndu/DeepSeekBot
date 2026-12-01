import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  closeLiveCliHosts,
  invokeLiveCli as invoke,
  liveCliHost as host,
} from './support/live-cli-host.js';

afterEach(async () => {
  vi.restoreAllMocks();
  await closeLiveCliHosts();
});

describe('live CLI send receipts', () => {
  it('waits for a triage reply to the same handled receipt', async () => {
    const receipt = {
      channelId: 'dm-ada',
      messageId: 'human-55555555-5555-4555-8555-555555555555',
    };
    let statusReads = 0;
    const live = await host((method, args) => {
      if (method === 'channelSendStatus') {
        expect(args).toMatchObject(receipt);
        statusReads += 1;
        return {
          ok: true,
          value:
            statusReads === 1
              ? { state: 'handled', triagePending: true, replies: [] }
              : { state: 'handled', replies: [{ body: 'Reply from triage' }] },
        };
      }
      return { ok: true, value: { message: { id: receipt.messageId } } };
    });

    const result = await invoke(
      ['send', 'ada', '--body', 'Needs a triage reply', '--message-id', receipt.messageId],
      live.url,
    );

    expect(result.json).toMatchObject({ receipt, replies: [{ body: 'Reply from triage' }] });
    expect(result.code).toBe(0);
    expect(statusReads).toBe(2);
  });

  it.each([
    ['handled', 'reply-not-produced'],
    ['needs-repair', 'send-needs-repair'],
  ])('returns the coded refusal immediately for %s without a reply', async (state, code) => {
    const live = await host((method) => ({
      ok: true,
      value: method === 'channelSendStatus' ? { state, replies: [] } : {},
    }));

    const result = await invoke(['send', 'ada', '--body', 'No reply'], live.url);

    expect(result.code).toBe(1);
    expect(result.json).toMatchObject({ error: { code }, receipt: { channelId: 'dm-ada' } });
    expect(live.calls.filter((call) => call.method === 'channelSendStatus')).toHaveLength(1);
  });

  it('uses the original status arguments when an older Host rejects the triage option', async () => {
    const live = await host((method, args) => {
      if (method !== 'channelSendStatus') return { ok: true, value: {} };
      if (args['waitForReply'] === true)
        return {
          ok: false,
          error: { code: 'gateway/arguments-invalid', message: 'unexpected "waitForReply"' },
        };
      return { ok: true, value: { state: 'handled', replies: [{ body: 'Legacy reply' }] } };
    });

    const result = await invoke(['send', 'ada', '--body', 'Hello'], live.url);

    expect(result.code).toBe(0);
    expect(result.json.replies).toEqual([{ body: 'Legacy reply' }]);
    expect(live.calls.filter((call) => call.method === 'channelSend')).toHaveLength(1);
    expect(
      live.calls.filter((call) => call.method === 'channelSendStatus').map((call) => call.args),
    ).toEqual([{ ...result.json.receipt, waitForReply: true }, result.json.receipt]);
  });

  it('retains the receipt when triage reaches the deadline and never retries the send', async () => {
    const started = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(started);
    const live = await host((method) => {
      if (method === 'channelSendStatus') clock.mockReturnValue(started + 60_001);
      return {
        ok: true,
        value:
          method === 'get'
            ? { bot: { displayName: 'Ada' } }
            : method === 'channelSend'
              ? {}
              : { state: 'handled', triagePending: true, replies: [] },
      };
    });
    const result = await invoke(
      [
        'send',
        'ada',
        '--body',
        'slow',
        '--message-id',
        'human-22222222-2222-4222-8222-222222222222',
        '--timeout',
        '60',
      ],
      live.url,
    );
    expect(result.code).toBe(1);
    expect(result.json.error.code).toBe('reply-timeout');
    expect(result.json.receipt.messageId).toBe('human-22222222-2222-4222-8222-222222222222');
    expect(live.calls.filter((call) => call.method === 'channelSend')).toHaveLength(1);
    expect(live.calls.filter((call) => call.method === 'channelSendStatus')).toHaveLength(1);
  });
});

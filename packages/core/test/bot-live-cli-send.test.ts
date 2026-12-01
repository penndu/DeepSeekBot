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

  it.each(['running', 'triage pending', 'older Host'])(
    'retains the receipt on timeout and never retries the mutating RPC (%s)',
    async (scenario) => {
      const started = Date.now();
      const clock = vi.spyOn(Date, 'now').mockReturnValue(started);
      const receipt = {
        channelId: 'dm-ada',
        messageId: 'human-22222222-2222-4222-8222-222222222222',
      };
      let acceptedReads = 0;
      const live = await host((method, args) => {
        if (method !== 'channelSendStatus') return { ok: true, value: {} };
        if (scenario === 'older Host' && args['waitForReply'] === true)
          return {
            ok: false,
            error: { code: 'gateway/arguments-invalid', message: 'unexpected "waitForReply"' },
          };
        if (++acceptedReads === 2) clock.mockReturnValue(started + 60_001);
        return {
          ok: true,
          value:
            scenario === 'triage pending'
              ? { state: 'handled', triagePending: true, replies: [] }
              : { state: 'running', replies: [] },
        };
      });
      const result = await invoke(
        ['send', 'ada', '--body', 'slow', '--message-id', receipt.messageId, '--timeout', '60'],
        live.url,
      );
      expect(result.code).toBe(1);
      expect(result.json).toMatchObject({ error: { code: 'reply-timeout' }, receipt });
      expect(live.calls.filter((call) => call.method === 'channelSend')).toHaveLength(1);
      const withTriage = { ...receipt, waitForReply: true };
      expect(
        live.calls.filter((call) => call.method === 'channelSendStatus').map((call) => call.args),
      ).toEqual(
        scenario === 'older Host' ? [withTriage, receipt, receipt] : [withTriage, withTriage],
      );
    },
  );
});

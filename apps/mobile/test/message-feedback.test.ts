import { describe, expect, it } from 'vitest';
import { createHostClient } from '@botharness/host-client/client';
import { createMessageFeedback, FEEDBACK_DOWNLOAD_CHUNK } from '../src/host/message-feedback';
import type { HostCarrier } from '@botharness/host-protocol/carrier';

describe('phone feedback through the authenticated Host client', () => {
  it('previews selected evidence and retries the same frozen submission', async () => {
    const requests: Array<{ url: string; body: unknown; credential: string | undefined }> = [];
    let submits = 0;
    const carrier: HostCarrier = {
      openSocket: () => ({ send() {}, close() {} }),
      async request(url, init) {
        requests.push({
          url,
          body: JSON.parse(String(init.body)),
          credential: init.headers?.authorization,
        });
        if (url.endsWith('/preview'))
          return {
            status: 200,
            text: async () =>
              JSON.stringify({
                token: 'preview-token',
                canSubmit: true,
                bytes: 12,
                files: [{ path: 'manifest.json', content: '{}' }],
                summary: { channels: [], sessions: [], admissions: 0, omissions: [] },
              }),
          };
        submits++;
        return {
          status: submits === 1 ? 503 : 200,
          text: async () =>
            JSON.stringify(
              submits === 1
                ? { error: { code: 'upload-failed' } }
                : { reportId: 'report-1', expiresAt: '2026-11-25' },
            ),
        };
      },
    };
    const client = createHostClient({
      routes: ['https://example.ts.net'],
      credential: 'phone.secret',
      carrier,
    });
    const feedback = createMessageFeedback(client);
    const preview = await feedback.preview({ channelId: 'chat', messageId: 'anchor' });
    expect(preview.files[0]?.path).toBe('manifest.json');
    const report = {
      token: preview.token,
      feedback: { rating: 'bad' as const, tags: ['slow'], comment: 'Synthetic' },
    };
    await expect(feedback.submit(report)).rejects.toThrow('upload-failed');
    expect(await feedback.submit(report)).toEqual({
      reportId: 'report-1',
    });
    expect(requests[0]?.url).toBe(
      'https://example.ts.net/botharness-device/api/botharness/message-feedback/preview',
    );
    expect(requests.every((r) => r.credential === 'Device phone.secret')).toBe(true);
    expect(requests[1]?.body).toEqual(requests[2]?.body);
    client.stop();
  });
});

it('downloads evidence bytes through the same authenticated gateway', async () => {
  const bytes = new Uint8Array([80, 75, 3, 4]);
  const client = createHostClient({
    routes: ['https://example.ts.net'],
    credential: 'phone.secret',
    carrier: {
      openSocket: () => ({ send() {}, close() {} }),
      async request(url, init) {
        expect(url).toContain('/botharness-device/api/botharness/message-feedback/download');
        expect(init.headers?.authorization).toBe('Device phone.secret');
        return {
          status: 200,
          text: async () => {
            throw new Error('binary must not decode as text');
          },
          bytes: async () => bytes,
        };
      },
    },
  });
  expect(await createMessageFeedback(client).download('preview-token')).toEqual(bytes);
  client.stop();
});

function zipHost(
  archive: Uint8Array,
  chunks: boolean,
): { client: ReturnType<typeof createHostClient>; bodies: Array<Record<string, unknown>> } {
  const bodies: Array<Record<string, unknown>> = [];
  const client = createHostClient({
    routes: ['https://example.ts.net'],
    credential: 'phone.secret',
    carrier: {
      openSocket: () => ({ send() {}, close() {} }),
      async request(_url, init) {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        bodies.push(body);
        if (body['offset'] !== undefined && !chunks)
          return {
            status: 400,
            text: async () => JSON.stringify({ error: { code: 'invalid-input' } }),
          };
        const offset = Number(body['offset'] ?? 0);
        const end = body['length'] === undefined ? archive.length : offset + Number(body['length']);
        return {
          status: 200,
          text: async () => '',
          bytes: async () => archive.slice(offset, end),
        };
      },
    },
  });
  return { client, bodies };
}

it('reads a ZIP above one relay answer in chunks under the 600 KiB cap (#6260)', async () => {
  const archive = new Uint8Array(4 * 1024 * 1024 + 17);
  for (let index = 0; index < archive.length; index += 1) archive[index] = index % 251;
  const { client, bodies } = zipHost(archive, true);
  const read = await createMessageFeedback(client).download('preview-token', archive.length);
  expect(Buffer.from(read).equals(Buffer.from(archive))).toBe(true);
  expect(bodies).toHaveLength(Math.ceil(archive.length / FEEDBACK_DOWNLOAD_CHUNK));
  expect(bodies.every((body) => Number(body['length']) <= FEEDBACK_DOWNLOAD_CHUNK)).toBe(true);
  expect(FEEDBACK_DOWNLOAD_CHUNK).toBeLessThan(600 * 1024);
  client.stop();
});

it('falls back to one whole read from a Host without chunks', async () => {
  const archive = new Uint8Array(FEEDBACK_DOWNLOAD_CHUNK + 5).fill(7);
  const { client, bodies } = zipHost(archive, false);
  const read = await createMessageFeedback(client).download('preview-token', archive.length);
  expect(Buffer.from(read).equals(Buffer.from(archive))).toBe(true);
  expect(bodies.map((body) => Object.keys(body))).toEqual([
    ['token', 'offset', 'length'],
    ['token'],
  ]);
  client.stop();
});

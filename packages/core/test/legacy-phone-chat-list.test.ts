import { describe, expect, it } from 'vitest';
import {
  CHANNEL_LIST_PREVIEW_CHARS,
  channelListPreviewMessage,
  channelPreviewMessage,
} from '../src/channels/channel-notice.js';
import { previewListRequestBody } from '../src/devices/client-compat.js';
import { endpointFixture } from './connect-encrypted-fixtures.js';
import { channelRows } from './relay-list-fixtures.js';

const CHANNELS = '/botharness-device/api/botharness/channels';
const CHANGES = '/botharness-device/api/botharness/channelListChanges';

const rpc = (method: string, args?: Record<string, unknown>) =>
  JSON.stringify({
    type: 'client-request',
    rpcId: 'rpc-1',
    method,
    payload: args === undefined ? {} : { args },
  });

const argsOf = (body: string | Buffer) =>
  (JSON.parse(String(body)) as { payload: { args?: Record<string, unknown> } }).payload.args;

describe('phones older than 1.8.1 get the preview chat list', () => {
  it.each([
    ['1.8.0', CHANNELS, rpc('botharness/channels', {}), { preview: true }],
    ['1.7.1', CHANNELS, rpc('botharness/channels'), { preview: true }],
    [
      '1.8.0',
      CHANGES,
      rpc('botharness/channelListChanges', { sinceSeq: 3, epoch: 'e' }),
      { sinceSeq: 3, epoch: 'e', preview: true },
    ],
  ])('%s %s adds preview', (version, path, body, args) => {
    expect(argsOf(previewListRequestBody(path, Buffer.from(body), version))).toEqual(args);
  });

  it.each([
    ['1.8.1', CHANNELS, rpc('botharness/channels', {})],
    ['1.9.0', CHANNELS, rpc('botharness/channels', {})],
    [undefined, CHANNELS, rpc('botharness/channels', {})],
    ['0.0.0', CHANNELS, rpc('botharness/channels', {})],
    ['1.8.0', CHANNELS, rpc('botharness/channels', { preview: false })],
    ['1.8.0', '/botharness-device/api/botharness/channelGet', rpc('botharness/channelGet', {})],
    ['1.8.0', CHANNELS, 'not json'],
  ])('%s %s keeps the request as sent', (version, path, body) => {
    const bytes = Buffer.from(body);
    expect(previewListRequestBody(path, bytes, version)).toBe(bytes);
  });

  it('rewrites the request on the encrypted gateway only for an older phone', async () => {
    const f = await endpointFixture();
    try {
      const peer = await f.connect();
      expect(await peer.next()).toMatchObject({ type: 'admitted' });
      const request = (id: string, appVersion?: string) => ({
        type: 'request',
        id,
        method: 'POST',
        path: CHANNELS,
        body: rpc('botharness/channels', {}),
        contentType: 'application/json',
        ...(appVersion === undefined ? {} : { appVersion }),
      });
      for (const [id, version] of [
        ['old', '1.8.0'],
        ['new', '1.8.1'],
        ['web', undefined],
      ] as const) {
        peer.send(request(id, version));
        expect(await peer.next()).toMatchObject({ type: 'response', id, status: 200 });
      }
      expect(f.effects.map(argsOf)).toEqual([{ preview: true }, {}, {}]);
    } finally {
      await f.close();
    }
  });

  it('keeps every Channel and every latest-message field a 1.8.0 phone reads', () => {
    const rows = channelRows(500);
    const listed = rows.map(({ message, ...row }) => ({
      ...row,
      latestMessage: channelListPreviewMessage(message),
    }));
    const full = rows.map(({ message, ...row }) => ({
      ...row,
      latestMessage: channelPreviewMessage(message),
    }));
    const shown = (message: { id: string; at: string; author?: unknown; body: string }) => ({
      id: message.id,
      at: message.at,
      author: message.author,
      preview: message.body
        .replace(/\s+/gu, ' ')
        .trim()
        .slice(0, CHANNEL_LIST_PREVIEW_CHARS - 1),
    });
    expect(listed.map((row) => row.id)).toEqual(full.map((row) => row.id));
    expect(listed.map((row) => shown(row.latestMessage))).toEqual(
      full.map((row) => shown(row.latestMessage)),
    );
    expect(Buffer.byteLength(JSON.stringify({ channels: listed }))).toBeLessThanOrEqual(400 * 1024);
    expect(Buffer.byteLength(JSON.stringify({ channels: full }))).toBeGreaterThan(2 * 1024 * 1024);
  });
});

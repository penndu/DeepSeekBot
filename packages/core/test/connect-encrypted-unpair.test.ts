import { expect, it, vi } from 'vitest';
import { endpointFixture, endpointRequest } from './connect-encrypted-fixtures.js';

const origin = 'https://relay.example.com';
const unpairRequest = {
  type: 'request',
  id: 'unpair',
  method: 'POST',
  path: '/botharness-device/unpair',
  body: '{}',
};

async function unpairFixture() {
  const departures: (Promise<void> | undefined)[] = [];
  const f = await endpointFixture({
    onRevoked: (_deviceId, departed) => departures.push(departed),
  });
  const connect = async () => {
    const peer = await f.connect();
    expect(await peer.next()).toMatchObject({ type: 'admitted' });
    return peer;
  };
  return { f, departures, connect };
}

it('answers an unpair on its own channel and ends every other one', async () => {
  const { f, departures, connect } = await unpairFixture();
  try {
    const peer = await connect();
    const other = await connect();
    const tokens = f.pairing.relayTokens(origin);
    expect(tokens).toHaveLength(1);
    other.send({ ...endpointRequest('unpair'), body: 'hold-other' });
    peer.send({ ...endpointRequest('held'), body: 'hold-own' });
    await vi.waitFor(() => expect(f.effects).toHaveLength(2));
    peer.send(unpairRequest);
    const reply = await peer.next();
    expect(reply).toMatchObject({ type: 'response', id: 'unpair', status: 200 });
    expect(JSON.parse(Buffer.from(String(reply.body), 'base64').toString())).toEqual({
      revoked: true,
    });
    await other.closed;
    expect(departures).toEqual([expect.any(Promise)]);
    expect(f.pairing.relayTokens(origin)).toEqual(tokens);
    peer.socket.close();
    await departures[0];
    expect(f.pairing.relayTokens(origin)).toEqual([]);
    const reconnect = await f.connect();
    expect(await reconnect.next()).toMatchObject({ type: 'refused', code: 'device-revoked' });
  } finally {
    await f.close();
  }
});

it('serves and answers nothing after the unpair reply', async () => {
  const { f, departures, connect } = await unpairFixture();
  try {
    const peer = await connect();
    const after: unknown[] = [];
    peer.send({ ...endpointRequest('started'), body: 'part-own' });
    await vi.waitFor(() => expect(f.effects).toEqual(['part-own']));
    await new Promise((resolve) => setTimeout(resolve, 100));
    let left = false;
    peer.send({ ...unpairRequest, path: `${unpairRequest.path}?source=settings` });
    peer.send({ type: 'ping', credit: 2 });
    peer.send(endpointRequest('after'));
    expect(await peer.next()).toMatchObject({ type: 'response', id: 'unpair' });
    void departures[0]!.then(() => (left = true));
    peer.socket.send('not a frame');
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(left).toBe(false);
    void peer.next().then((value) => after.push(value));
    const started = Date.now();
    await peer.closed;
    expect(Date.now() - started).toBeLessThan(4000);
    expect(after).toEqual([]);
    expect(left).toBe(true);
    expect(f.effects).toEqual(['part-own']);
  } finally {
    await f.close();
  }
});

it.each(['before', 'during'] as const)(
  'closes every channel at once when the owner revokes %s an unpair',
  async (moment) => {
    const { f, departures, connect } = await unpairFixture();
    try {
      const peer = await connect();
      if (moment === 'during') {
        peer.send(unpairRequest);
        expect(await peer.next()).toMatchObject({ type: 'response', status: 200 });
      }
      f.pairing.revoke(f.deviceId);
      expect(f.pairing.relayTokens(origin)).toEqual([]);
      expect(departures.at(-1)).toBeUndefined();
      await peer.closed;
    } finally {
      await f.close();
    }
  },
);

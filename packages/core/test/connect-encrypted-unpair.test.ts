import { expect, it } from 'vitest';
import { endpointFixture, endpointRequest } from './connect-encrypted-fixtures.js';

const unpairRequest = {
  type: 'request',
  id: 'unpair',
  method: 'POST',
  path: '/botharness-device/unpair',
  body: '{}',
};

it('answers an unpair before the channel ends, then serves the device nothing more', async () => {
  const departures: (Promise<void> | undefined)[] = [];
  const f = await endpointFixture({
    onRevoked: (_deviceId, departed) => departures.push(departed),
  });
  try {
    const peer = await f.connect();
    const other = await f.connect();
    expect(await peer.next()).toMatchObject({ type: 'admitted' });
    expect(await other.next()).toMatchObject({ type: 'admitted' });
    peer.send(unpairRequest);
    const reply = await peer.next();
    expect(reply).toMatchObject({ type: 'response', id: 'unpair', status: 200 });
    expect(JSON.parse(Buffer.from(String(reply.body), 'base64').toString())).toEqual({
      revoked: true,
    });
    await other.closed;
    expect(departures).toEqual([expect.any(Promise)]);
    let departed = false;
    void departures[0]!.then(() => (departed = true));
    peer.send(endpointRequest('after'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(f.effects).toEqual([]);
    expect(departed).toBe(false);
    peer.socket.close();
    await departures[0];
    const reconnect = await f.connect();
    expect(await reconnect.next()).toMatchObject({ type: 'refused', code: 'device-revoked' });
  } finally {
    await f.close();
  }
});

it('ends an unpaired channel the phone leaves open', async () => {
  const departures: (Promise<void> | undefined)[] = [];
  const f = await endpointFixture({
    onRevoked: (_deviceId, departed) => departures.push(departed),
  });
  try {
    const peer = await f.connect();
    expect(await peer.next()).toMatchObject({ type: 'admitted' });
    peer.send(unpairRequest);
    expect(await peer.next()).toMatchObject({ type: 'response', status: 200 });
    await peer.closed;
    await departures[0];
  } finally {
    await f.close();
  }
});

it('closes every channel at once when the owner revokes the device', async () => {
  const departures: (Promise<void> | undefined)[] = [];
  const f = await endpointFixture({
    onRevoked: (_deviceId, departed) => departures.push(departed),
  });
  try {
    const peer = await f.connect();
    expect(await peer.next()).toMatchObject({ type: 'admitted' });
    f.pairing.revoke(f.deviceId);
    expect(departures).toEqual([undefined]);
    await peer.closed;
  } finally {
    await f.close();
  }
});

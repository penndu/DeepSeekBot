import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  parseSavedHost,
  parseSavedHosts,
  serializeSavedHost,
  serializeSavedHosts,
  withHost,
  type SavedHost,
} from '../src/hosts';
import { learnedRoutes } from '../src/learned-routes';

const origin = 'https://relay.example.com';
const second = 'https://relay2.example.com';
const lan = 'http://192.168.1.2:32451';
const tailnet = 'https://home.example.ts.net';
const host = {
  hostId: 'host',
  hostName: 'Home',
  deviceId: 'A'.repeat(22),
  credential: `${'A'.repeat(22)}.${'B'.repeat(43)}`,
  routes: [origin, second],
  encryption: {
    protocol: 'connect-noise-xk-v1',
    hostKey: 'ab'.repeat(32),
    deviceKey: 'cd'.repeat(32),
    privateRelay: { origin, token: 'ef'.repeat(32), additionalOrigins: [second] },
  },
} satisfies SavedHost;

describe('saved Host routes', () => {
  it('retains the pairing and valid routes while repairing legacy routes, order and pin', () => {
    expect(
      parseSavedHost({
        ...host,
        routes: [origin, null, lan, 'https://wrong.example.com', lan, second],
        routeOrder: [second, false, 'https://wrong.example.com', lan, second],
        routePreference: 'https://wrong.example.com',
      }),
    ).toEqual({ ...host, routes: [lan, origin, second], routeOrder: [second, lan] });
  });

  it('retains the selected pairing when all routes are invalid', () => {
    expect(
      parseSavedHosts(
        JSON.stringify({
          current: host.hostId,
          hosts: [{ ...host, routes: [null, 'https://unapproved.example.com'], routeOrder: [lan] }],
        }),
      ),
    ).toEqual({ current: host.hostId, hosts: [{ ...host, routes: [], routeOrder: [] }] });
  });

  it('keeps the legacy wire fields private-only when a LAN route is pinned', () => {
    const single = {
      ...host,
      encryption: {
        ...host.encryption,
        privateRelay: { origin, token: host.encryption.privateRelay.token },
      },
      routes: [lan, origin],
      routePreference: lan,
    };
    const stored = serializeSavedHost(single);
    expect(stored).not.toHaveProperty('routePreference');
    expect(stored).toMatchObject({
      routes: [origin],
      lan: { routes: [lan], routePreference: lan },
    });
    expect(parseSavedHost(stored)).toEqual(single);
  });

  it.each([
    { credential: '' },
    { credential: 'a\r\nb' },
    { credential: 'custody.invalid' },
    { credential: `member.${'a'.repeat(43)}` },
    { member: { humanId: 'human', fingerprint: 'invalid' } },
    { encryption: null },
    { encryption: { ...host.encryption, hostKey: 'invalid' } },
    { encryption: { ...host.encryption, deviceKey: 'invalid' } },
    { encryption: { ...host.encryption, required: false } },
    { encryption: { ...host.encryption, privateRelay: { origin, token: 'invalid' } } },
    {
      encryption: {
        ...host.encryption,
        privateRelay: { ...host.encryption.privateRelay, protocol: 'unsupported' },
      },
    },
    { routes: null },
  ])('fails closed on an invalid pairing structure %#', (invalid) => {
    expect(parseSavedHost({ ...host, ...invalid })).toBeUndefined();
  });

  it('refuses to serialize an invalid credential', () => {
    expect(() => serializeSavedHost({ ...host, credential: '' })).toThrow('saved-host-invalid');
  });

  it('produces readable and stable storage after pairing, route learning and route preference writes', () => {
    const candidates = fc.array(
      fc.oneof(fc.constantFrom(origin, second, lan, tailnet), fc.string()),
      { maxLength: 30 },
    );
    fc.assert(
      fc.property(fc.boolean(), candidates, candidates, (privatePairing, routes, order) => {
        const paired: SavedHost = {
          ...host,
          routes,
          encryption: privatePairing
            ? host.encryption
            : {
                hostKey: host.encryption.hostKey,
                deviceKey: host.encryption.deviceKey,
                protocol: host.encryption.protocol,
              },
        };
        const learned = learnedRoutes(paired, {
          host: { id: host.hostId },
          connect: { encryption: { publicKey: host.encryption.hostKey } },
          routes: { routes: order.map((url) => ({ url, ready: true })) },
        });
        const next = withHost(
          { hosts: [{ ...paired, routeOrder: order, routePreference: order[0] ?? '' }] },
          { ...paired, routes: learned },
        );
        const wire = JSON.stringify(serializeSavedHosts(next));
        const read = parseSavedHosts(wire);
        expect(read.hosts).toHaveLength(1);
        const [restored] = read.hosts;
        expect(restored).toMatchObject({
          credential: paired.credential,
          encryption: paired.encryption,
        });
        expect(restored?.routeOrder?.every((route) => restored.routes.includes(route))).toBe(true);
        expect(serializeSavedHosts(read)).toEqual(JSON.parse(wire));
      }),
    );
  });
});

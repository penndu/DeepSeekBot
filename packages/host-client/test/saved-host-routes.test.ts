import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import {
  parseSavedHost,
  parseSavedHosts,
  serializeSavedHost,
  withHost,
  type SavedHost,
} from '../src/hosts';
import { learnedRoutes } from '../src/learned-routes';
import { parseSavedHost as parseMain } from './fixtures/saved-host-main';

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
    { credential: `member.${'a'.repeat(43)}` },
    { member: { humanId: 'human', fingerprint: 'invalid' } },
    { encryption: { ...host.encryption, required: true, hostKey: 'invalid' } },
    { encryption: { ...host.encryption, required: true, deviceKey: 'invalid' } },
    { encryption: { ...host.encryption, privateRelay: { origin, token: 'invalid' } } },
    { routes: null },
  ])('fails closed on an invalid pairing structure %#', (invalid) => {
    expect(parseSavedHost({ ...host, ...invalid })).toBeUndefined();
  });

  it('preserves and reports an unserializable private record without blocking other saves', () => {
    const invalid = {
      ...host,
      encryption: { ...host.encryption, privateRelay: { origin, token: 'invalid' } },
      futureField: { value: 1 },
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const stored = [invalid, host].map(serializeSavedHost);
      expect(stored[0]).toBe(invalid);
      expect(parseSavedHost(stored[1])).toEqual(host);
      expect(warn).toHaveBeenCalledExactlyOnceWith('saved-host-private-record-preserved');
    } finally {
      warn.mockRestore();
    }
  });

  it.each([
    {},
    { hostId: '', deviceId: '', credential: '' },
    { credential: 'custody.legacy' },
    { encryption: { ...host.encryption, deviceKey: 'unknown-private-key' } },
    { encryption: { ...host.encryption, required: false, loopback: 'future-mode' } },
    {
      encryption: {
        ...host.encryption,
        privateRelay: { ...host.encryption.privateRelay, protocol: 'future-protocol' },
      },
    },
    { routes: [second, origin] },
    { routes: [second] },
  ])(
    'accepts private routes main accepts with the same origins and trust metadata %#',
    (fields) => {
      const input = { ...host, ...fields };
      expect(parseMain(input)).toBeDefined();
      expect(parseSavedHost(input)).toStrictEqual(parseMain(input));
    },
  );

  it('preserves extension metadata while writing a mixed private pairing', () => {
    const input = {
      ...host,
      routes: [lan, origin, second],
      lan: { futureLanMetadata: true },
      futureField: { enabled: true },
      encryption: {
        ...host.encryption,
        futureKey: 'future',
        privateRelay: { ...host.encryption.privateRelay, futureAdmission: 'future' },
      },
    };
    expect(serializeSavedHost(input)).toMatchObject({
      routes: [origin, second],
      lan: { routes: [lan], futureLanMetadata: true },
      futureField: input.futureField,
      encryption: input.encryption,
    });
  });

  it('produces readable and stable storage after pairing, route learning and route preference writes', () => {
    const candidates = fc.array(
      fc.oneof(fc.constantFrom(origin, second, lan, tailnet), fc.string()),
      { maxLength: 30 },
    );
    fc.assert(
      fc.property(candidates, candidates, (routes, order) => {
        const paired: SavedHost = { ...host, routes };
        const learned = learnedRoutes(paired, {
          host: { id: host.hostId },
          connect: { encryption: { publicKey: host.encryption.hostKey } },
          routes: { routes: order.map((url) => ({ url, ready: true })) },
        });
        const next = withHost(
          { hosts: [{ ...paired, routeOrder: order, routePreference: order[0] ?? '' }] },
          { ...paired, routes: learned },
        );
        const wire = JSON.stringify({ ...next, hosts: next.hosts.map(serializeSavedHost) });
        const read = parseSavedHosts(wire);
        expect(read.hosts).toHaveLength(1);
        const [restored] = read.hosts;
        expect(restored).toMatchObject({
          credential: paired.credential,
          encryption: paired.encryption,
        });
        expect(restored?.routeOrder?.every((route) => restored.routes.includes(route))).toBe(true);
        expect({ ...read, hosts: read.hosts.map(serializeSavedHost) }).toEqual(JSON.parse(wire));
      }),
    );
  });
});

import fc from 'fast-check';
import { expect, it } from 'vitest';
import { parseSavedHost, serializeSavedHost, withHost, type SavedHost } from '../src/hosts';
import { learnedRoutes, moveRoute } from '../src/learned-routes';
import {
  parseSavedHost as parseMain,
  serializeSavedHost as serializeMain,
} from './fixtures/saved-host-main';

const lan = 'http://192.168.1.2:32451';
const tailnet = 'https://studio.example.ts.net';
const connect = 'https://haaaaaaaaaaaa.deepseekbot.dev';
const custom = 'https://studio.example.com';
const loopback = 'http://127.0.0.1:32451';
const encryption = {
  protocol: 'connect-noise-xk-v1',
  hostKey: 'ab'.repeat(32),
  deviceKey: 'cd'.repeat(32),
} as const;
const legacy = {
  hostId: 'host',
  hostName: 'Studio',
  deviceId: 'device',
  credential: 'device.secret',
  routes: [tailnet],
} satisfies SavedHost;
const lanPairing = { ...legacy, encryption, routes: [lan, tailnet] };
const connectPairing = { ...legacy, encryption, routes: [connect], connectHost: 'haaaaaaaaaaaa' };
const member = {
  humanId: 'human',
  username: 'member',
  displayName: 'Member',
  fingerprint: 'a'.repeat(64),
  mustChangePassword: false,
};

const writers: Record<string, SavedHost> = {
  'legacy pairing': legacy,
  'legacy LAN pairing': { ...legacy, routes: [lan] },
  'secure pairing / device file': lanPairing,
  'account enrollment / Connect follow': connectPairing,
  'pre-existing custom HTTPS': { ...legacy, routes: [custom] },
  'password-enrolled owner': {
    ...legacy,
    routes: [custom],
    encryption: { ...encryption, required: true },
  },
  'member sign-in': {
    ...legacy,
    routes: [custom],
    member,
    credential: `member.${'a'.repeat(43)}`,
    encryption,
  },
  'browser and Desktop custody': {
    ...connectPairing,
    credential: `custody.${'a'.repeat(43)}`,
  },
  'relationship enrollment / SSH device file': {
    ...legacy,
    routes: [loopback],
    relationshipId: 'a'.repeat(32),
    encryption: { ...encryption, loopback: 'encrypted' },
  },
  'route learning / reconnect': {
    ...lanPairing,
    routes: learnedRoutes(lanPairing, {
      host: { id: lanPairing.hostId },
      connect: { encryption: { publicKey: encryption.hostKey } },
      routes: [{ ready: true, url: connect }],
    }),
  },
  'route pin / move': {
    ...lanPairing,
    routePreference: tailnet,
    routeOrder: moveRoute(lanPairing.routes, 1, -1),
  },
  'mobile push and account cleanup': withHost(
    { hosts: [legacy], pendingAccountRemoval: [{ ...connectPairing, hostId: 'other' }] },
    legacy,
  ).hosts[0]!,
  'import with many addresses': {
    ...legacy,
    routes: Array.from({ length: 20 }, (_, index) => `https://host${index}.example.ts.net`),
  },
};

it.each(Object.entries(writers))('keeps the main codec for %s', (_writer, value) => {
  const row = { ...value, futureMetadata: { generation: 2 } };
  const wire = serializeSavedHost(row);
  expect(wire).toStrictEqual(serializeMain(row));
  expect(parseSavedHost(JSON.parse(JSON.stringify(wire)))).toStrictEqual(
    parseMain(JSON.parse(JSON.stringify(wire))),
  );
});

it('matches main at 86cbb4728 for non-private rows with unknown fields and legacy values', () => {
  const route = fc.oneof(fc.constantFrom(lan, tailnet, connect, custom, loopback), fc.string());
  const records = fc.record({
    hostId: fc.oneof(fc.string(), fc.integer()),
    deviceId: fc.oneof(fc.string(), fc.integer()),
    credential: fc.oneof(fc.string(), fc.constantFrom('member.legacy', 'custody.future')),
    member: fc.option(fc.constant(member), { nil: undefined }),
    routes: fc.array(fc.oneof(route, fc.integer()), { maxLength: 24 }),
    routePreference: fc.oneof(route, fc.boolean(), fc.constant(undefined)),
    routeOrder: fc.array(fc.oneof(route, fc.boolean()), { maxLength: 16 }),
    encryption: fc.oneof(
      fc.constantFrom(undefined, null, encryption, { protocol: 'future', publicKey: 'future' }),
      fc.record({
        protocol: fc.constant(encryption.protocol),
        hostKey: fc.constantFrom(encryption.hostKey, 'old-key'),
        deviceKey: fc.constant(encryption.deviceKey),
        required: fc.constantFrom(true, false, undefined),
        loopback: fc.constantFrom('encrypted', 'future', undefined),
      }),
    ),
    encryptedLoopbackRoutes: fc.option(fc.array(route), { nil: undefined }),
    futureMetadata: fc.jsonValue(),
  });
  fc.assert(
    fc.property(records, fc.array(route, { maxLength: 24 }), (fields, routes) => {
      const input = { ...legacy, ...fields };
      expect(parseSavedHost(input)).toStrictEqual(parseMain(input));
      const row = { ...lanPairing, routes, futureMetadata: fields.futureMetadata };
      expect(serializeSavedHost(row)).toStrictEqual(serializeMain(row));
    }),
    { seed: 6002, numRuns: 500 },
  );
});

import type { createConnectHealth, ConnectHealthStatus } from './connect-health.js';
import type { DirectPeers } from './direct.js';
import type { createDirectIceSettings } from './direct-ice.js';
import { parseDirectIceConfig } from '@botharness/host-protocol/direct-ice';
import type {
  PrivateConnection,
  PrivateRelayAdmission,
  PrivateRelayStatus,
} from './private-relay.js';
import type { PrivateTunnel, PrivateTunnelStatus } from './private-tunnel.js';
import {
  privateRouteId,
  type PrivateRouteInput,
  type PrivateRouteStatus,
} from './private-tunnel-owner.js';
import type { EncryptionIdentity } from './noise-identity.js';
import type { LanBotControl, LanBotSnapshot } from './bot-lan-control.js';
import { hostId } from './bot-network-wire.js';
import { encode } from 'uqr';
import type { DeviceLan, LanStatus } from './lan.js';

import type { AccountStatus, ConnectAccount } from './connect-account.js';
import type { ConnectStatus, DeviceConnect } from './connect.js';
import type { DevicePairing, HostIdentity, PairedDevice } from './pairing.js';
import {
  phoneRoute,
  type PhoneRoute,
  type PublishRouteResult,
  type RouteStatus,
} from './routes.js';

export const DEVICES_PATH = '/api/botharness/devices';
export const DEVICES_SERVE_PATH = '/api/botharness/devices/serve';
export const PAIRING_LINK_SCHEME = 'deepseekbot';

const headers = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

export interface PairingPayload {
  member?: true;
  v: 1 | 2;
  encryption?: EncryptionIdentity & {
    loopback?: 'encrypted';
    privateRelay?: PrivateRelayAdmission;
  };
  host: HostIdentity;
  offer: string;
  routes: string[];
  expiresAt: string;
}

export interface DevicesSnapshot {
  privateRelay?: PrivateRelayStatus;
  privateTunnel?: PrivateTunnelStatus;
  privateRoutes?: PrivateRouteStatus[];
  direct?: { open: number; devices: string[] };
  lanBots?: LanBotSnapshot;
  lan?: LanStatus;
  host: HostIdentity;
  devices: PairedDevice[];
  pendingKeys?: ReturnType<DevicePairing['pendingKeys']>;
  routes: RouteStatus;
  connect: ConnectStatus & {
    account?: AccountStatus;
    health?: ConnectHealthStatus;
    encryption?: EncryptionIdentity & { state: 'negotiating' | 'encrypted' | 'disconnected' };
  };
}

export interface PairingOfferView {
  link: string;
  qr: { size: number; path: string };
  expiresAt: string;
  receipt: string;
  routes: string[];
  reachable: boolean;
}

export function pairingLink(payload: PairingPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${PAIRING_LINK_SCHEME}://pair?p=${encoded}`;
}

export function qrPath(text: string): { size: number; path: string } {
  const { size, data } = encode(text, { ecc: 'M', border: 0 });
  let path = '';
  data.forEach((row, y) => {
    let x = 0;
    while (x < size) {
      if (!row[x]) {
        x += 1;
        continue;
      }
      let end = x;
      while (end < size && row[end]) end += 1;
      path += `M${String(x)} ${String(y)}h${String(end - x)}v1h-${String(end - x)}z`;
      x = end;
    }
  });
  return { size, path };
}

export function offeredRoutes(status: RouteStatus, clientOrigin: string | undefined): PhoneRoute[] {
  const privateRoutes = status.routes.filter((route) => route.ready && route.kind === 'private');
  if (privateRoutes.length) return privateRoutes;
  const routes = status.routes.filter((route) => route.ready && route.kind === 'lan');
  routes.push(...status.routes.filter((route) => route.ready && route.kind === 'tailscale'));
  const own = clientOrigin === undefined ? undefined : phoneRoute(clientOrigin);
  if (own?.kind === 'tailscale' && !routes.some((route) => route.url === own.url)) routes.push(own);
  routes.push(...status.routes.filter((route) => route.ready && route.kind === 'connect'));
  routes.push(...status.routes.filter((route) => route.kind === 'loopback'));
  return routes;
}

function json(value: unknown, status = 200): Response {
  return Response.json(value, { status, headers });
}

async function body(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > 4096) return {};
  try {
    const value = JSON.parse(text) as unknown;
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function createDevicesHttp(options: {
  privateConnection?: PrivateConnection;
  privateTunnel?: PrivateTunnel;
  direct?: Pick<DirectPeers, 'status'>;
  directIce?: ReturnType<typeof createDirectIceSettings>;
  pairing: DevicePairing;
  encryption?: () => Promise<
    EncryptionIdentity & { state: 'negotiating' | 'encrypted' | 'disconnected' }
  >;
  routes: () => Promise<RouteStatus>;
  publish?: () => Promise<PublishRouteResult>;
  unpublish?: () => Promise<PublishRouteResult>;
  connect?: DeviceConnect;
  connectHealth?: Pick<ReturnType<typeof createConnectHealth>, 'status' | 'check'>;
  account?: Pick<
    ConnectAccount,
    'status' | 'signIn' | 'signOut' | 'connectedHosts' | 'revokeConnectedHost'
  >;
  lan?: DeviceLan;
  lanBots?: LanBotControl;
}): (request: Request) => Promise<Response> {
  const { pairing, connect, account } = options;
  return async (request) => {
    const path = new URL(request.url).pathname;
    if (path === DEVICES_PATH + '/private-peer') {
      if (!options.directIce) return json({ code: 'not-ready' }, 409);
      if (request.method === 'GET') return json(options.directIce.get());
      if (request.method === 'POST') {
        const input = await body(request);
        if (input['confirm'] !== true) return json({ code: 'confirm-required' }, 400);
        const config = parseDirectIceConfig(input['config']);
        if (!config) return json({ code: 'private-peer-config-invalid' }, 400);
        try {
          options.directIce.set(config);
        } catch {
          return json({ code: 'private-peer-save-failed' }, 500);
        }
        return json(config);
      }
    }
    if (path === `${DEVICES_PATH}/connect-health` && request.method === 'POST') {
      if (!options.connectHealth) return json({ code: 'not-ready' }, 409);
      return json({ health: await options.connectHealth.check() });
    }

    if (path === DEVICES_PATH + '/private' && request.method === 'POST') {
      const input = await body(request);
      if (input['action'] === 'admission-v3') {
        if (!options.privateConnection) return json({ code: 'not-ready' }, 409);
        if (input['confirm'] === false) {
          const result = options.privateConnection.migrationPreview();
          return json(result, result.ok ? 200 : 409);
        }
        if (input['confirm'] !== true || typeof input['revision'] !== 'string')
          return json({ code: 'confirm-required' }, 400);
        const result = await options.privateConnection.migrate(input['revision']);
        return json(result, result.ok ? 200 : 409);
      }
      if (input['confirm'] !== true) return json({ code: 'confirm-required' }, 400);
      const code = input['code'];
      const origin = input['origin'];
      const bootstrap = input['bootstrap'];
      const claim:
        | { kind: 'code'; code: string }
        | { kind: 'legacy'; origin: string; bootstrap: string }
        | undefined =
        typeof code === 'string' && origin === undefined && bootstrap === undefined
          ? { kind: 'code', code }
          : code === undefined && typeof origin === 'string' && typeof bootstrap === 'string'
            ? { kind: 'legacy', origin, bootstrap }
            : undefined;
      if (!claim) return json({ code: 'private-relay-input-invalid' }, 400);
      if (!options.privateConnection) return json({ code: 'not-ready' }, 409);
      if (options.privateTunnel?.statuses().length)
        return json({ code: 'private-route-in-use' }, 409);
      const result =
        claim.kind === 'code'
          ? await options.privateConnection.claimCode(claim.code)
          : await options.privateConnection.claim(claim.origin, claim.bootstrap);
      return json(result, result.ok ? 200 : 409);
    }
    if (path === DEVICES_PATH + '/private-tunnel' && request.method === 'POST') {
      const input = await body(request);
      if (input['confirm'] !== true) return json({ code: 'confirm-required' }, 400);
      if (!options.privateTunnel) return json({ code: 'not-ready' }, 409);
      const routeId = input['routeId'];
      if (
        routeId !== undefined &&
        routeId !== 'quick' &&
        routeId !== 'custom' &&
        routeId !== 'direct'
      )
        return json({ code: 'private-route-not-found' }, 400);
      const action = input['action'];
      const expectedRevision = input['expectedRevision'];
      if (
        expectedRevision !== undefined &&
        (action !== 'stop' ||
          typeof expectedRevision !== 'string' ||
          !expectedRevision.length ||
          expectedRevision.length > 200)
      )
        return json({ code: 'private-tunnel-input-invalid' }, 400);
      if (action === 'address-sign-in') {
        if (routeId === undefined) return json({ code: 'private-route-id-required' }, 400);
        if (typeof input['enabled'] !== 'boolean')
          return json({ code: 'private-tunnel-input-invalid' }, 400);
        const result = await options.privateTunnel.setAddressSignIn(routeId, input['enabled']);
        return json(result, result.ok ? 200 : 409);
      }
      if (action === 'start' || action === 'stop' || action === 'remove') {
        if (routeId === undefined) return json({ code: 'private-route-id-required' }, 400);
        if (action === 'start' && (options.privateConnection?.status().state ?? 'off') !== 'off')
          return json({ code: 'private-route-in-use' }, 409);
        const result =
          action === 'stop'
            ? await options.privateTunnel.stop(
                routeId,
                typeof expectedRevision === 'string' ? expectedRevision : undefined,
              )
            : await options.privateTunnel[action](routeId);
        return json(result, result.ok ? 200 : 409);
      }
      if (input['action'] === 'disable') {
        if (routeId === 'direct') return json({ code: 'private-tunnel-input-invalid' }, 400);
        const result = await options.privateTunnel.disable();
        return json(result, result.ok ? 200 : 409);
      }
      if (
        (action !== 'enable' && action !== 'add' && action !== 'replace') ||
        (input['mode'] !== 'quick' &&
          input['mode'] !== 'named' &&
          input['mode'] !== 'ingress' &&
          input['mode'] !== 'direct')
      )
        return json({ code: 'private-tunnel-input-invalid' }, 400);
      const configuration: PrivateRouteInput = {
        mode: input['mode'],
        ...(typeof input['hostname'] === 'string' ? { hostname: input['hostname'] } : {}),
        ...(typeof input['token'] === 'string' ? { token: input['token'] } : {}),
        ...(typeof input['origin'] === 'string' ? { origin: input['origin'] } : {}),
        ...(input['lan'] === true ? { lan: true } : {}),
        inUse: (options.privateConnection?.status().state ?? 'off') !== 'off',
      };
      if (action === 'replace' && routeId === undefined)
        return json({ code: 'private-route-id-required' }, 400);
      if (routeId !== undefined && routeId !== privateRouteId(configuration.mode))
        return json({ code: 'private-route-not-found' }, 400);
      const result =
        action === 'replace' && routeId !== undefined
          ? await options.privateTunnel.replace(routeId, configuration)
          : await options.privateTunnel[action === 'add' ? 'add' : 'enable'](configuration);
      return json(result, result.ok ? 200 : 409);
    }
    if (path === `${DEVICES_PATH}/account-hosts` && request.method === 'GET') {
      if (account === undefined) return json({ code: 'signed-out' }, 409);
      const result = await account.connectedHosts();
      return result.ok
        ? json({ hosts: result.hosts })
        : json({ code: result.code }, result.code === 'relay-unavailable' ? 503 : 409);
    }
    if (path === `${DEVICES_PATH}/account-hosts/revoke` && request.method === 'POST') {
      const input = await body(request);
      if (input['confirm'] !== true) return json({ code: 'confirm-required' }, 400);
      if (typeof input['hostId'] !== 'string') return json({ code: 'invalid-host-id' }, 400);
      if (account === undefined) return json({ code: 'signed-out' }, 409);
      const result = await account.revokeConnectedHost(input['hostId']);
      return result.ok
        ? json(result)
        : json({ code: result.code }, result.code === 'relay-unavailable' ? 503 : 409);
    }
    if (request.method === 'GET' && path === `${DEVICES_PATH}/requests`)
      return json({ pendingKeys: pairing.pendingKeys() });
    if (request.method === 'GET' && path === DEVICES_PATH) {
      const snapshot: DevicesSnapshot = {
        ...(options.privateConnection ? { privateRelay: options.privateConnection.status() } : {}),
        ...(options.privateTunnel
          ? {
              privateTunnel: options.privateTunnel.status(),
              privateRoutes: options.privateTunnel.statuses(),
            }
          : {}),
        ...(options.direct
          ? {
              direct: {
                open: options.direct.status().open,
                devices: options.direct.status().devices,
              },
            }
          : {}),
        ...(options.lan ? { lan: options.lan.status() } : {}),
        ...(options.lanBots ? { lanBots: await options.lanBots.snapshot() } : {}),
        host: pairing.host(),
        devices: pairing.list(),
        pendingKeys: pairing.pendingKeys(),
        routes: await options.routes(),
        connect: {
          ...(connect?.status() ?? { state: 'off' }),
          ...(options.connectHealth ? { health: options.connectHealth.status() } : {}),
          ...(options.encryption === undefined ? {} : { encryption: await options.encryption() }),
          ...(account === undefined ? {} : { account: account.status() }),
        },
      };
      return json(snapshot);
    }
    if (request.method === 'POST' && path === `${DEVICES_PATH}/offer`) {
      const input = await body(request);
      const origin = typeof input['origin'] === 'string' ? input['origin'] : undefined;
      let routes = offeredRoutes(await options.routes(), origin).map((route) => route.url);
      const privateStatus = options.privateConnection?.status();
      if (privateStatus && privateStatus.state !== 'off' && privateStatus.state !== 'connected')
        return json({ code: privateStatus.issue ?? 'private-relay-connecting' }, 409);
      const tunnelStatus = options.privateTunnel?.status();
      const admissions = options.privateTunnel?.admissions() ?? [];
      const requested = input['routeId'];
      if (
        requested !== undefined &&
        requested !== 'quick' &&
        requested !== 'custom' &&
        requested !== 'direct'
      )
        return json({ code: 'private-route-not-found' }, 400);
      const selected =
        requested === undefined
          ? admissions[0]
          : admissions.find((route) => route.id === requested);
      if (
        (requested !== undefined && !selected) ||
        (!selected &&
          tunnelStatus &&
          tunnelStatus.state !== 'off' &&
          tunnelStatus.state !== 'connected')
      )
        return json({ code: 'private-tunnel-unreachable', issue: tunnelStatus?.issue }, 409);
      const encryption = await options.encryption?.();
      const { offer, commit } = pairing.reserveOffer({
        relayOrigin: selected ? '' : (privateStatus?.origin ?? ''),
      });
      const privateRelay = selected
        ? {
            origin: selected.origin,
            token: selected.token,
            ...(requested === undefined && admissions.length > 1
              ? {
                  additionalOrigins: admissions
                    .filter((route) => route.id !== selected.id)
                    .slice(0, 1)
                    .map((route) => route.origin),
                }
              : {}),
          }
        : await options.privateConnection?.pairingAdmission(offer.expiresAt);
      if (!selected && privateStatus?.state === 'connected') {
        const current = options.privateConnection?.status();
        if (
          !privateRelay ||
          current?.state !== 'connected' ||
          current.admissionMode !== privateStatus.admissionMode
        )
          return json({ code: 'private-relay-unreachable' }, 409);
      }
      if (privateRelay) routes = [privateRelay.origin];
      const link = pairingLink({
        v: 1,
        ...(encryption
          ? { encryption: { ...encryption, ...(privateRelay ? { privateRelay } : {}) } }
          : {}),
        host: pairing.host(),
        offer: offer.offer,
        routes,
        expiresAt: offer.expiresAt,
      });
      if (!commit()) return json({ code: 'private-relay-unreachable' }, 409);
      const view: PairingOfferView = {
        link,
        qr: qrPath(link),
        expiresAt: offer.expiresAt,
        receipt: offer.receipt,
        routes: privateRelay
          ? [privateRelay.origin, ...(privateRelay.additionalOrigins ?? [])]
          : routes,
        reachable: routes.some((route) => {
          const kind = phoneRoute(route)?.kind;
          return !!privateRelay || kind === 'lan' || kind === 'tailscale' || kind === 'connect';
        }),
      };
      return json(view);
    }
    if (request.method === 'POST' && path === `${DEVICES_PATH}/offer-status`) {
      const input = await body(request);
      if (typeof input['receipt'] !== 'string' || input['receipt'] === '')
        return json({ code: 'receipt-required' }, 400);
      return json(pairing.offerStatus(input['receipt']));
    }
    if (request.method === 'POST' && path === `${DEVICES_PATH}/approve-key`) {
      const input = await body(request);
      if (
        input['confirm'] !== true ||
        typeof input['receipt'] !== 'string' ||
        typeof input['publicKey'] !== 'string'
      )
        return json({ code: 'key-confirmation-required' }, 400);
      const approved = pairing.approveKey(input['receipt'], input['publicKey']);
      return json({ approved }, approved ? 200 : 409);
    }
    if (request.method === 'POST' && path === `${DEVICES_PATH}/revoke`) {
      const input = await body(request);
      if (typeof input['deviceId'] !== 'string') return json({ code: 'device-unknown' }, 400);
      const target = pairing.list().find((device) => device.id === input['deviceId']);
      if (target === undefined) return json({ code: 'device-unknown' }, 404);
      if (target.revokedAt !== undefined)
        return json({ code: 'device-already-revoked', device: target }, 409);
      const result = pairing.revoke(target.id);
      const relayAdmission = await options.privateConnection?.revokedAdmission();
      return json({
        ...result,
        device: { id: target.id, name: target.name },
        ...(relayAdmission === undefined ? {} : { relayAdmission }),
      });
    }
    if (request.method === 'POST' && path === DEVICES_SERVE_PATH && options.publish) {
      const input = await body(request);
      if (
        input['action'] !== undefined &&
        input['action'] !== 'enable' &&
        input['action'] !== 'disable'
      )
        return json({ code: 'action-invalid' }, 400);
      if (input['confirm'] !== true)
        return json(
          { code: 'confirm-required', error: 'Pass confirm:true to run tailscale serve.' },
          400,
        );
      if (input['action'] === 'disable' && options.unpublish === undefined)
        return json({ code: 'unpublish-unavailable' }, 503);
      const result =
        input['action'] === 'disable' ? await options.unpublish!() : await options.publish();
      if (result.ok)
        return json({
          published: input['action'] !== 'disable',
          changed: result.changed,
          routes: result.status,
        });
      return json(
        {
          code: result.code,
          error: result.message,
          ...(result.enableUrl === undefined ? {} : { enableUrl: result.enableUrl }),
          routes: result.status,
        },
        409,
      );
    }
    if (path === `${DEVICES_PATH}/lan-bots` && options.lanBots) {
      if (request.method === 'GET') return json(await options.lanBots.snapshot());
      if (request.method !== 'POST') return json({ code: 'method-not-allowed' }, 405);
      const input = await body(request);
      if (input['confirm'] !== true) return json({ code: 'confirm-required' }, 400);
      const host = hostId.safeParse(input['hostId']);
      if (!host.success) return json({ code: 'network-host-invalid' }, 400);
      try {
        if (input['action'] === 'revoke') return json(await options.lanBots.revoke(host.data));
        if (
          input['action'] !== 'admit' ||
          typeof input['publicKey'] !== 'string' ||
          !/^[a-f0-9]{64}$/u.test(input['publicKey'])
        )
          return json({ code: 'network-admission-invalid' }, 400);
        return json(
          await options.lanBots.admit({ hostId: host.data, publicKey: input['publicKey'] }),
        );
      } catch (error) {
        const code =
          error instanceof Error &&
          [
            'network-candidate-unavailable',
            'network-identity-changed',
            'network-admission-limit',
          ].includes(error.message)
            ? error.message
            : 'network-admission-unavailable';
        return json({ code }, 409);
      }
    }
    if (request.method === 'POST' && path === `${DEVICES_PATH}/lan` && options.lan) {
      const input = await body(request);
      if (input['action'] !== 'enable' && input['action'] !== 'disable')
        return json({ code: 'lan-action-invalid' }, 400);
      if (input['action'] === 'enable' && input['confirm'] !== true)
        return json({ code: 'confirm-required' }, 400);
      if (
        input['allowNewPort'] !== undefined &&
        (input['action'] !== 'enable' || typeof input['allowNewPort'] !== 'boolean')
      )
        return json({ code: 'lan-action-invalid' }, 400);
      const result =
        input['action'] === 'enable'
          ? await options.lan.enable({ allowNewPort: input['allowNewPort'] === true })
          : await options.lan.disable();
      if (result.ok) return json(result.status);
      if (result.code === 'lan-port-in-use')
        return json(
          {
            code: result.code,
            error:
              'The saved LAN port is in use. Free it and retry, or pass --allow-new-port with --confirm. Phones will need a route update if the port changes.',
          },
          409,
        );
      return json({ code: result.code }, 503);
    }
    if (request.method === 'POST' && path === `${DEVICES_PATH}/connect` && connect !== undefined) {
      const input = await body(request);
      if (
        account !== undefined &&
        (input['action'] === 'sign-in' || input['action'] === 'sign-out')
      ) {
        const signed =
          input['action'] === 'sign-in' ? await account.signIn() : await account.signOut();
        if (signed.ok) return json(signed.status);
        return json({ code: signed.code }, 503);
      }
      const owner = account?.status();
      if (
        input['action'] === 'disable' &&
        owner !== undefined &&
        owner.state !== 'signed-out' &&
        !(owner.state === 'error' && owner.recovery !== 'automatic')
      )
        return json(
          {
            code: 'connect-signed-in',
            error:
              'This Host is signed in to Connect, so its account keeps the tunnel running. Run deepseekbot connect-sign-out to stop it.',
          },
          409,
        );
      const result =
        input['action'] === 'enable'
          ? await connect.enable({
              hostname: typeof input['hostname'] === 'string' ? input['hostname'] : '',
              token: typeof input['token'] === 'string' ? input['token'] : '',
            })
          : input['action'] === 'disable'
            ? await connect.disable()
            : ({ ok: false, code: 'connect-action-invalid' } as const);
      if (result.ok) return json(result.status);
      return json({ code: result.code }, result.code === 'credential-unavailable' ? 503 : 400);
    }
    return json({ code: 'not-found' }, 404);
  };
}

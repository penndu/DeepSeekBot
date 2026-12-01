import { createMemberDevices, memberRoutes as eligibleMemberRoutes } from '../team/devices.js';
import { createConnectHealth } from '../../devices/connect-health.js';
import { deviceOwnsRequest } from '../../devices/device-audience.js';
import type { TeamService } from '../../team/service.js';
import { createDirectPeers } from '../../devices/direct.js';
import { createDirectIceSettings, directIceForRoute } from '../../devices/direct-ice.js';
import { createHostRelationships } from '../../devices/relationships.js';
import { createRelationshipControl } from '../../devices/relationship-control.js';
import { createRelationshipHttp, RELATIONSHIPS_PATH } from '../../devices/relationship-http.js';
import { createPrivateConnection } from '../../devices/private-relay.js';
import { createPrivateTunnel } from '../../devices/private-tunnel.js';
import { profileDirectEdge } from '../../devices/private-direct.js';
import { createConnectBotBridge } from '../../devices/bot-connect-bridge.js';
import { createLanBotBridge } from '../../devices/bot-lan-bridge.js';
import { createLanBotDiscovery } from '../../devices/bot-lan-discovery.js';
import { createLanBotMembership } from '../../devices/bot-lan-membership.js';
import { createLanBotControl } from '../../devices/bot-lan-control.js';
import { createActivityDelivery, type ActivityDelivery } from '../../live-activity/delivery.js';
import type { ChannelSendStatus } from '../../channels/store.js';
import { createNoiseIdentity } from '../../devices/noise-identity.js';
import {
  createEncryptedGateway,
  type CallChannelDiagnostic,
} from '../../devices/encrypted-gateway.js';
import { CONNECT_CHANNEL_PATH } from '@botharness/host-protocol/noise/channel';
import type { Context } from '@deepseek-ai/cordis';
import { credentialKey, type CredentialProvider } from '@deepseek-ai/dsh-credentials';
import { createDeviceLan } from '../../devices/lan.js';
import { hostname, platform } from 'node:os';
import { createTailnetBotBridge } from '../../devices/bot-tailnet-bridge.js';
import { createBotNetworkRoutes } from '../../devices/bot-network-routes.js';
import {
  receiveNetworkBotDm,
  BotNetworkDeliveryError,
  type BotNetworkPort,
} from '../../runtime/bot-network.js';
import type { PersonaBotRegistry } from '../../bots/registry.js';
import type { ChannelStore } from '../../channels/store.js';
import { join } from 'node:path';
import type { ComputerService } from '../../../../computer/src/service.js';
import type { LocalVideoOwner } from '../../../../computer/src/local-video-contract.js';
import { localVideoCommand } from '../../../../computer/src/local-video-http.js';
import type { VoiceCallResult } from '../../voice/call-contract.js';
import type { VoiceCalls } from '../../voice/calls.js';

import { attachOperationalModule, type OperationalDatabaseOwner } from '../../database/owner.js';
import { openLogDatabase, type LogDatabase } from '../../logs/log-db.js';
import { createConnectAccount } from './connect-account.js';
import type { ConnectAccount } from './connect-account-types.js';
import { cloudflaredCacheRoot } from '../../devices/cloudflared.js';
import { createDeviceConnect } from '../../devices/connect.js';
import { createDevicesHttp, DEVICES_PATH, DEVICES_SERVE_PATH } from '../../devices/http.js';
import { createDevicePairing, type DevicePairingEvent } from '../../devices/pairing.js';
import { createManagedPhoneRoute, parseManagedPhoneRoute } from '../../devices/routes.js';
import { mountDeviceGateway } from './mount-gateway.js';
import {
  mountDevicePush,
  PUSH_SETTLE_MS,
  SETTLE_MAX_WAIT_MS,
  type DevicePushOptions,
} from '../../devices/mount-push.js';
import { mountRemoteCustodyRoutes } from '../../devices/mount-remote-custody.js';
import { isDeviceRouteConnection, isDeviceRouteWebServer } from '../../devices/mount-types.js';
import type { PushDelivery } from '../../push/delivery.js';
import type { TelemetryService } from '../../telemetry/service.js';
import { coalesce } from '../../kernel/coalesce.js';

export type { DevicePushOptions } from '../../devices/mount-push.js';

const CONNECT_OUTCOMES: Readonly<Record<string, 'success' | 'denied' | 'expired'>> = {
  'signed-in': 'success',
  'sign-in-failed': 'denied',
  'sign-in-expired': 'expired',
};

export function recordConnectTelemetry(
  telemetry: Pick<TelemetryService, 'capture'> | undefined,
  phase: string,
): void {
  if (phase === 'sign-in-started') telemetry?.capture('connect:sign_in_start');
  const outcome = CONNECT_OUTCOMES[phase];
  if (outcome !== undefined) telemetry?.capture('connect:sign_in_complete', { outcome });
}

function detail(event: DevicePairingEvent): string {
  const parts = [`phase=${event.phase}`];
  if ('deviceId' in event && event.deviceId !== undefined) parts.push(`device=${event.deviceId}`);
  if ('code' in event) parts.push(`code=${event.code}`);
  if ('closedStreams' in event) parts.push(`closedStreams=${String(event.closedStreams)}`);
  return parts.join(' ');
}

export function mountDevicePairing(
  ctx: Context,
  options: {
    team?: TeamService;
    database: OperationalDatabaseOwner;
    dshHome: string;
    push?: DevicePushOptions;
    requestStatus?: (channelId: string, messageId: string) => ChannelSendStatus | undefined;
    credentials?: () => CredentialProvider | undefined;
    packageAnchors?: readonly string[];
    onAccount?: (account: ConnectAccount | undefined) => void;
    onDevicesChanged?: () => void;
    onAccountChanged?: () => void;
    telemetry?: Pick<TelemetryService, 'capture'>;
    calls?: () => VoiceCalls | undefined;
    botNetwork?: {
      registry: PersonaBotRegistry;
      channels: ChannelStore;
      admitBotDmMessage(channelId: string, messageId: string): void;
      withdrawNetworkMembership(hostId: string): Promise<void>;
      available(port: BotNetworkPort | undefined): void;
    };
  },
): void {
  if (options.database.mode !== 'ready') return undefined;
  let logs: LogDatabase | undefined;
  try {
    logs = openLogDatabase({ dir: join(options.dshHome, 'botharness') });
  } catch {
    logs = undefined;
  }
  ctx.effect(() => () => logs?.close(), 'botharness: device pairing logs');
  const write = (
    plugin: string,
    kind: string,
    message: string,
    level: 'info' | 'warn' = 'info',
  ): void => {
    ctx.logger[level](message);
    try {
      logs?.write({ plugin, owner: 'profile-shared', kind, detail: message });
    } catch {}
  };
  let push: PushDelivery | undefined;
  let activity: ActivityDelivery | undefined;
  let privateAdmissionChanged: ((invalidateInvites?: boolean) => void) | undefined;
  const videoOwner = (): LocalVideoOwner | undefined =>
    (ctx.get('botharnessComputer') as ComputerService | undefined)?.localVideo;
  const voiceCall = async (
    caller: { deviceId: string },
    command: unknown,
    signal: AbortSignal,
  ): Promise<VoiceCallResult> =>
    options.calls?.() === undefined
      ? { ok: false, code: 'not-ready', error: 'Calls are not ready on this Host.' }
      : options.calls()!.handle(caller, command, signal);
  const pairing = createDevicePairing({
    database: attachOperationalModule(options.database, 'device-pairing'),
    hostName: hostname().replace(/\.local$/u, ''),
    ...(options.team
      ? {
          members: {
            redeem: (humanId: string, name: string, publicKey?: string) =>
              options.team!.createDeviceGrant(humanId, name, publicKey),
            admit: (authorization: string | undefined, publicKey?: string) => {
              const peer = options.team!.admitDevice(authorization, publicKey);
              return peer?.principal.kind === 'botharness-member'
                ? options.team!.device(peer.principal.grantId)
                : undefined;
            },
            refusal: (authorization: string | undefined) =>
              options.team!.deviceRefusal(authorization),
            check: (deviceId: string) => options.team!.device(deviceId),
            attach: (deviceId: string, close: () => void) =>
              options.team!.attachDeviceStream(deviceId, close),
          },
        }
      : {}),
    ...(options.team ? { ownerHumanId: () => options.team!.ownerContext().humanId } : {}),
    record: (event) => write('device-pairing', event.phase, `device-pairing ${detail(event)}`),
    ...(options.onDevicesChanged ? { onChange: options.onDevicesChanged } : {}),
    onRelayCapabilityChanged: () => privateAdmissionChanged?.(),
    onRevoked: (deviceId, departed) => {
      const withdrawAdmission = () => privateAdmissionChanged?.(true);
      if (departed === undefined) withdrawAdmission();
      else void departed.then(withdrawAdmission);
      push?.unregister(deviceId);
      const activityStarted = Date.now();
      void activity
        ?.revoke(deviceId)
        .catch(() =>
          write(
            'live-activity',
            'revoke-failed',
            `live-activity phase=revoke-failed initiator=host code=delivery-error durationMs=${Date.now() - activityStarted}`,
          ),
        );

      void options
        .calls?.()
        ?.revoke(deviceId)
        .catch(() => write('voice', 'call-revoke-failed', 'voice-call phase=revoke-failed'));
      void videoOwner()
        ?.revoke(deviceId)
        .catch(() =>
          write('computer', 'video-revoke-failed', 'computer-video phase=revoke-failed'),
        );
    },
    onPaired: (device) => {
      privateAdmissionChanged?.();
      void push
        ?.announcePaired(device)
        .catch((error: unknown) =>
          ctx.logger.warn(`push phase=announce-failed error=${String(error)}`),
        );
    },
  });
  ctx.effect(
    () => options.team?.bindPairing(pairing) ?? (() => {}),
    'botharness: member device revocation',
  );
  ctx.effect(() => pairing.stopOfferExpiry, 'botharness: pairing offer expiry');
  const identity = createNoiseIdentity(options.credentials ?? (() => undefined));
  ctx.effect(() => () => identity.close(), 'botharness: Host encryption identity');
  let memberRoutes: () => Promise<string[]> = async () => [];
  let addressRoutes: () => string[] = () => [];
  const memberDevices = options.team
    ? createMemberDevices({
        team: options.team,
        pairing,
        encryption: identity.publicIdentity,
        routes: () => memberRoutes(),
        addressRoutes: () => addressRoutes(),
      })
    : undefined;
  if (options.team && memberDevices)
    ctx.effect(() => options.team!.bindDevices(memberDevices), 'botharness: member invitations');
  const botNetworks = createBotNetworkRoutes({
    withdrawn: async (hostId) => options.botNetwork?.withdrawNetworkMembership(hostId),
  });
  const localBotDirectory = () => {
    const owners = options.botNetwork;
    if (owners === undefined) return [];
    const host = pairing.host();
    return owners.registry
      .list()
      .filter((bot) => bot.paused !== true)
      .map((bot) => ({
        hostId: host.id,
        botSlug: bot.slug,
        displayName: bot.displayName.slice(0, 128),
        ...(bot.description === undefined ? {} : { description: bot.description.slice(0, 1000) }),
        device: { model: null, platform: platform() },
        capabilities: [
          ...(bot.computerAccess === true && ctx.get('botharnessComputer') !== undefined
            ? ['computer']
            : []),
          ...(bot.browserAccess === true && ctx.get('botharnessBrowserTools') !== undefined
            ? ['browser']
            : []),
        ],
      }));
  };
  if (options.botNetwork !== undefined) {
    const owners = options.botNetwork;
    ctx.effect(() => {
      owners.available(botNetworks);
      return () => owners.available(undefined);
    }, 'botharness: Bot network capability');
    ctx.effect(() => {
      const host = pairing.host();
      const bridge = createTailnetBotBridge({
        hostId: host.id,
        key: identity.key,
        knownKey: (id) => owners.channels.remoteHostKey?.(id),
        trustKey: (id, key, membership) => {
          if (!owners.channels.trustRemoteHostKey)
            throw new Error('network-key-storage-unavailable');
          owners.channels.trustRemoteHostKey(id, key, membership);
        },
        knownMemberships: () =>
          owners.channels.list().flatMap((channel) =>
            channel.remoteBot?.membership === undefined
              ? []
              : [
                  {
                    hostId: channel.remoteBot.hostId,
                    membership: channel.remoteBot.membership,
                  },
                ],
          ),
        withdrawn: (hostId) => botNetworks.observeWithdrawal(hostId),
        unbound: (hostId) => owners.withdrawNetworkMembership(hostId),
        directory: localBotDirectory,
        receive: (sender, message) => receiveNetworkBotDm(owners, sender, message),
        record: (event) =>
          write(
            'bot-network',
            event.phase,
            JSON.stringify({ module: 'bot-network', initiator: 'host', ...event }),
            event.phase === 'withdrawal-refused' ? 'warn' : 'info',
          ),
      });
      const detach = botNetworks.attach({ ...bridge, membership: bridge.probeMembership });
      let starting: Promise<void> | undefined;
      const start = () => {
        const started = Date.now();
        starting ??= bridge
          .start()
          .catch(() => {
            write(
              'bot-network',
              'start-refused',
              JSON.stringify({
                module: 'bot-network',
                initiator: 'host',
                phase: 'start-refused',
                code: 'tailnet-unavailable',
                durationMs: Date.now() - started,
              }),
            );
          })
          .finally(() => {
            starting = undefined;
          });
        return starting;
      };
      const retryListener = setInterval(() => {
        void start();
      }, 30_000);
      retryListener.unref();
      void start();
      return () => {
        clearInterval(retryListener);
        detach();
        return bridge.close();
      };
    }, 'botharness: online Bot collaboration bridge');
  }
  if (options.push !== undefined)
    mountDevicePush(ctx, options, options.push, pairing, write, (delivery) => {
      push = delivery;
    });

  ctx.inject(['connection', 'webServer'], (webCtx) => {
    const connection: unknown = webCtx.get('connection');
    const webServer: unknown = webCtx.get('webServer');
    if (!isDeviceRouteConnection(connection) || !isDeviceRouteWebServer(webServer)) return;
    const relationships = createHostRelationships({
      database: attachOperationalModule(options.database, 'host-relationships'),
      pairing,
      record: (event) => write('host-relationships', event.phase, JSON.stringify(event)),
    });
    const relationshipControl = createRelationshipControl({
      relationships,
      account: () => account,
      pairing,
      identity,
      credentials: options.credentials ?? (() => undefined),
      managedPrivateAdmissions: () => privateTunnel.admissions(),
      privateAdmission: (id, publicKey) => privateConnection.relationshipAdmission(id, publicKey),
      privatePairingAdmission: (expiresAt) =>
        privateTunnel.admissions().length === 0
          ? privateConnection.pairingAdmission(expiresAt, true)
          : Promise.resolve(undefined),
      record: (event) => write('host-relationships', event.phase, JSON.stringify(event)),
      routes: async () =>
        (await routes({ includeManaged: false })).routes
          .filter((route) => route.ready && route.kind !== 'loopback')
          .map((route) => route.url),
    });
    webCtx.effect(() => {
      relationshipControl.start();
      void relationshipControl
        .cleanupAcknowledgedAdmissions()
        .catch(() =>
          write(
            'host-relationships',
            'route-admission-cleanup-failed',
            'relationship-route-secret-unavailable',
          ),
        );
      return () => relationshipControl.close();
    }, 'botharness: Host relationship control and acknowledged route cleanup');
    const lanKey = credentialKey('botharness-core', 'device-lan');
    let lanDiscovery: ReturnType<typeof createLanBotDiscovery> | undefined;
    let lanBridge: ReturnType<typeof createLanBotBridge> | undefined;
    const lanMembership = createLanBotMembership({
      database: attachOperationalModule(options.database, 'bot-lan'),
      candidate: (id) => lanDiscovery?.candidates().find((candidate) => candidate.hostId === id),
      knownKey: (id) => options.botNetwork?.channels.remoteHostKey?.(id),
    });
    if (options.botNetwork)
      webCtx.effect(
        () =>
          botNetworks.attach({
            contacts: () => lanBridge?.contacts() ?? [],
            refresh: async () => {
              await lanBridge?.refresh();
            },
            availability: (host, bot) => lanBridge?.availability(host, bot) ?? 'unavailable',
            membership: async (host) => {
              if (lanBridge) return lanBridge.membership(host);
              const record = lanMembership.get(host);
              return record && record.revokedAt !== null ? 'withdrawn' : 'unavailable';
            },
            send: async (host, message) => {
              if (!lanBridge) throw new BotNetworkDeliveryError('unable-to-deliver');
              await lanBridge.send(host, message);
            },
          }),
        'botharness: LAN Bot network capability',
      );
    const lan = createDeviceLan({
      read: async () => {
        const credentials = options.credentials?.();
        if (!credentials) throw new Error('lan-storage-unavailable');
        const record = await credentials.readRecord(lanKey);
        if (record?.kind !== 'grant') return undefined;
        if (!record.payload || typeof record.payload !== 'object' || !('port' in record.payload))
          return undefined;
        const port = record.payload.port;
        return typeof port === 'number' ? port : undefined;
      },
      write: async (port) => {
        const credentials = options.credentials?.();
        if (!credentials) throw new Error('lan-storage-unavailable');
        if (port === undefined) await credentials.deleteRecord(lanKey);
        else
          await credentials.modifyRecord(lanKey, async () => ({
            kind: 'grant',
            payload: { port },
          }));
      },
      gateway: () =>
        createEncryptedGateway({
          pairing,
          ...(memberDevices ? { memberDevices } : {}),
          relationship: relationshipControl.receive,
          key: identity.key,
          port: () => webServer.port,
          route: 'lan',
          computerUnlock: () =>
            (ctx.get('botharnessComputer') as ComputerService | undefined)?.unlock,
          localVideo: ({ deviceId, command, signal }) =>
            localVideoCommand(videoOwner(), { deviceId }, command, signal),
          voiceCall: ({ deviceId, command, signal }) => voiceCall({ deviceId }, command, signal),
          ...(process.env.BOTHARNESS_CALL_DIAGNOSTICS === '1'
            ? {
                callDiagnostic: (event: CallChannelDiagnostic) =>
                  write('voice', event.phase, JSON.stringify({ module: 'call-channel', ...event })),
              }
            : {}),
          log: (phase) => write('device-lan', phase, `device-lan phase=${phase}`),
        }),
      ...(options.botNetwork === undefined
        ? {}
        : {
            collaboration: () => {
              const owners = options.botNetwork!;
              const host = pairing.host();
              const record = (event: { phase: string; durationMs: number; code?: string }) =>
                write(
                  'bot-network',
                  event.phase,
                  JSON.stringify({ module: 'bot-network', initiator: 'host', ...event }),
                );
              const discovery = createLanBotDiscovery({
                identity: async () => ({
                  hostId: host.id,
                  name: host.name.slice(0, 128),
                  publicKey: (await identity.publicIdentity()).publicKey,
                }),
                record,
              });
              lanDiscovery = discovery;
              const bridge = createLanBotBridge({
                hostId: host.id,
                key: identity.key,
                peers: discovery.candidates,
                admission: lanMembership,
                knownKey: (id) => owners.channels.remoteHostKey?.(id),
                trustKey: (id, key, membership) => {
                  if (!owners.channels.trustRemoteHostKey)
                    throw new Error('network-key-storage-unavailable');
                  owners.channels.trustRemoteHostKey(id, key, membership);
                },
                knownMemberships: () =>
                  owners.channels.list().flatMap((channel) =>
                    channel.remoteBot?.membership
                      ? [
                          {
                            hostId: channel.remoteBot.hostId,
                            membership: channel.remoteBot.membership,
                          },
                        ]
                      : [],
                  ),
                withdrawn: (id) => botNetworks.observeWithdrawal(id),
                unbound: (id) => owners.withdrawNetworkMembership(id),
                directory: localBotDirectory,
                receive: (sender, message) => receiveNetworkBotDm(owners, sender, message),
                record,
              });
              lanBridge = bridge;
              let sweep: ReturnType<typeof setInterval> | undefined;
              let pending = false;
              let closed = false;
              const refresh = () => {
                if (closed || pending) return;
                pending = true;
                void bridge
                  .refresh(true)
                  .catch(() => record({ phase: 'lan-refresh-failed', durationMs: 0 }))
                  .finally(() => {
                    pending = false;
                  });
              };
              return {
                handle: bridge.handle,
                async start(port: number) {
                  await discovery.start(port);
                  if (closed) return;
                  refresh();
                  sweep = setInterval(refresh, 10_000);
                  sweep.unref();
                },
                close() {
                  if (closed) return;
                  closed = true;
                  clearInterval(sweep);
                  bridge.close();
                  discovery.close();
                  if (lanDiscovery === discovery) lanDiscovery = undefined;
                  if (lanBridge === bridge) lanBridge = undefined;
                },
              };
            },
          }),
      log: (event) =>
        write('device-lan', event.phase, JSON.stringify({ module: 'device-lan', ...event })),
    });
    const lanBots =
      options.botNetwork === undefined
        ? undefined
        : createLanBotControl({
            membership: lanMembership,
            candidates: () => lanDiscovery?.candidates() ?? [],
            state: () => lanDiscovery?.status() ?? 'off',
            identity: async () => ({
              hostId: pairing.host().id,
              name: pairing.host().name,
              publicKey: (await identity.publicIdentity()).publicKey,
            }),
            changed: async (host) => {
              await lanBridge?.refresh();
              await botNetworks.observeWithdrawal(host);
            },
          });
    webCtx.effect(() => {
      void lan.start();
      return () => {
        void lan.close();
      };
    }, 'botharness: encrypted LAN entry');
    let channels = { negotiating: 0, encrypted: 0 };
    const encryption = async () => ({
      ...(await identity.publicIdentity()),
      state:
        channels.encrypted > 0
          ? ('encrypted' as const)
          : channels.negotiating > 0
            ? ('negotiating' as const)
            : ('disconnected' as const),
    });
    const directPeers = createDirectPeers({
      port: () => webServer.port,
      log: (phase, info) =>
        write('device-direct', phase, `device-direct phase=${phase}${info ? ` ${info}` : ''}`),
    });
    const directIce = createDirectIceSettings(join(options.dshHome, 'botharness'), () =>
      write('device-direct', 'settings-read-failed', 'device-direct phase=settings-read-failed'),
    );
    webCtx.effect(() => () => directPeers.close(), 'botharness: direct device peers');
    const encrypted = createEncryptedGateway({
      pairing,
      ...(memberDevices ? { memberDevices } : {}),
      relationship: relationshipControl.receive,
      key: identity.key,
      port: () => webServer.port,
      direct: (input) => directPeers.answer(input),
      directIce: (route) => directIceForRoute(route, directIce.get()),
      changed: (state) => {
        channels = state;
      },
      verifyEnrollment: (body, signature) => account.verifyOffer(body, signature),
      log: (phase) => write('device-encryption', phase, `device-encryption phase=${phase}`),
      ...(process.env.BOTHARNESS_CALL_DIAGNOSTICS === '1'
        ? {
            callDiagnostic: (event: CallChannelDiagnostic) =>
              write('voice', event.phase, JSON.stringify({ module: 'call-channel', ...event })),
          }
        : {}),
    });
    webCtx.effect(
      () => () => {
        encrypted.close();
      },
      'botharness: encrypted device channels',
    );
    webCtx.effect(
      () =>
        webServer.registerUpgrade({
          path: CONNECT_CHANNEL_PATH,
          auth: 'anonymous',
          handler: (request, socket, head) => {
            void encrypted.upgrade(request, socket, head);
          },
        }),
      'botharness: encrypted transport',
    );
    let connectHealth: ReturnType<typeof createConnectHealth> | undefined;
    const connect = createDeviceConnect({
      credentials: options.credentials ?? (() => undefined),
      port: () => webServer.port,
      cloudflaredCache: cloudflaredCacheRoot(options.dshHome),
      ...(options.packageAnchors === undefined ? {} : { packageAnchors: options.packageAnchors }),
      record: (phase, info) => {
        write('device-connect', phase, `device-connect phase=${phase}${info ? ` ${info}` : ''}`);
        if (phase === 'connected') void connectHealth?.check();
        else if (phase === 'disabled' || phase === 'cloudflared-exited')
          connectHealth?.invalidate();
      },
    });
    const account = createConnectAccount({
      credentials: options.credentials ?? (() => undefined),
      connect,
      ...(options.onAccountChanged ? { onAccountChanged: options.onAccountChanged } : {}),
      onReady: () => {
        if (connect.status().state === 'connected') void connectHealth?.check();
      },
      record: (phase, info) => {
        write('device-connect', phase, `device-connect phase=${phase}${info ? ` ${info}` : ''}`);
        recordConnectTelemetry(options.telemetry, phase);
        if (phase === 'signed-out' || phase === 'session-revoked' || phase === 'session-expired')
          connectHealth?.invalidate();
      },
    });
    connectHealth = createConnectHealth({
      connect,
      account,
      identity: async () => ({
        hostId: pairing.host().id,
        publicKey: (await identity.publicIdentity()).publicKey,
      }),
      record: (phase, detail) =>
        write('connect-health', phase, `connect-health phase=${phase} ${detail}`),
    });
    const health = connectHealth;
    webCtx.effect(() => () => health.close(), 'botharness: Connect self-check');
    let connectBots: ReturnType<typeof createConnectBotBridge> | undefined;
    if (options.botNetwork !== undefined) {
      const owners = options.botNetwork;
      connectBots = createConnectBotBridge({
        hostId: pairing.host().id,
        key: identity.key,
        account: account.botNetwork,
        directory: localBotDirectory,
        receive: (sender, message) => receiveNetworkBotDm(owners, sender, message),
        knownKey: (id) => owners.channels.remoteHostKey?.(id),
        trustKey: (id, key, membership) => {
          if (!owners.channels.trustRemoteHostKey)
            throw new Error('network-key-storage-unavailable');
          owners.channels.trustRemoteHostKey(id, key, membership);
        },
        knownMemberships: () =>
          owners.channels.list().flatMap((channel) =>
            channel.remoteBot?.membership === undefined
              ? []
              : [
                  {
                    hostId: channel.remoteBot.hostId,
                    membership: channel.remoteBot.membership,
                  },
                ],
          ),
        withdrawn: (hostId) => botNetworks.observeWithdrawal(hostId),
        unbound: (hostId) => owners.withdrawNetworkMembership(hostId),
        record: (event) =>
          write(
            'bot-network',
            event.phase,
            JSON.stringify({ module: 'bot-network', initiator: 'host', ...event }),
          ),
      });
      const bridge = connectBots;
      webCtx.effect(() => {
        const detach = botNetworks.attach(bridge);
        const refresh = () => {
          const started = Date.now();
          void bridge.refresh(true).catch(() =>
            write(
              'bot-network',
              'connect-refresh-refused',
              JSON.stringify({
                module: 'bot-network',
                initiator: 'host',
                phase: 'connect-refresh-refused',
                code: 'connect-unavailable',
                durationMs: Date.now() - started,
              }),
            ),
          );
        };
        const timer = setInterval(refresh, 60_000);
        timer.unref();
        return () => {
          clearInterval(timer);
          detach();
          bridge.close();
        };
      }, 'botharness: Connect Bot network');
    }
    if (options.requestStatus) {
      activity = createActivityDelivery({
        database: attachOperationalModule(options.database, 'live-activity'),
        provider: account.activity,
        request: (channelId, messageId, deviceId) => {
          const request = options.requestStatus?.(channelId, messageId);
          if (!request || !deviceId) return undefined;
          const allowed = deviceOwnsRequest(
            attachOperationalModule(options.database, 'live-activity'),
            deviceId,
            request.sourceEventId,
          );
          return allowed ? request : undefined;
        },
        deviceActive: (deviceId) =>
          pairing.list().some((device) => device.id === deviceId && device.revokedAt === undefined),
        record: (phase, detail) =>
          write(
            'live-activity',
            phase,
            `live-activity phase=${phase} initiator=${detail.initiator} code=${detail.code} durationMs=${detail.durationMs}`,
          ),
      });
      const delivery = activity;
      webCtx.effect(() => {
        const reconcile = () => {
          const started = Date.now();
          void delivery
            .reconcile()
            .catch(() =>
              write(
                'live-activity',
                'reconcile-failed',
                `live-activity phase=reconcile-failed initiator=host code=delivery-error durationMs=${Date.now() - started}`,
              ),
            );
        };
        const settle = coalesce(reconcile, {
          delayMs: PUSH_SETTLE_MS,
          maxWaitMs: SETTLE_MAX_WAIT_MS,
        });
        const off = options.database.subscribe(({ module, topics }) => {
          if (module === 'live-activity' || module === 'telemetry') return;
          if (topics.length > 0 && topics.every((topic) => topic === 'usage')) return;
          settle.schedule();
        });
        const sweep = setInterval(reconcile, 60_000);
        return () => {
          off();
          settle.cancel();
          clearInterval(sweep);
          delivery.dispose();
          activity = undefined;
        };
      }, 'botharness: Live Activity delivery');
    }
    webCtx.effect(() => {
      void connect
        .start()
        .then(() => account.start())
        .then(() => connectBots?.refresh(true))
        .catch(() => {
          write(
            'bot-network',
            'connect-start-refused',
            JSON.stringify({
              module: 'bot-network',
              initiator: 'host',
              phase: 'connect-start-refused',
              code: 'connect-unavailable',
            }),
          );
        });
      options.onAccount?.(account);
      return () => {
        options.onAccount?.(undefined);
        void account.close().then(() => connect.close());
      };
    }, 'botharness: device connect tunnel');
    const publishKey = credentialKey('botharness-core', 'device-tailscale');
    const publishing = createManagedPhoneRoute({
      port: webServer.port,
      tls: webServer.getOrigin?.().startsWith('https:') ?? false,
      read: async () => {
        const credentials = options.credentials?.();
        if (!credentials) throw new Error('publishing-storage-unavailable');
        const record = await credentials.readRecord(publishKey);
        return record?.kind === 'grant' ? parseManagedPhoneRoute(record.payload) : undefined;
      },
      write: async (state) => {
        const credentials = options.credentials?.();
        if (!credentials) throw new Error('publishing-storage-unavailable');
        await credentials.modifyRecord(publishKey, async () => ({ kind: 'grant', payload: state }));
      },
      log: (event) =>
        write(
          'device-tailscale',
          event.phase,
          JSON.stringify({ module: 'device-tailscale', ...event }),
        ),
    });
    const publishingReady = publishing.start();
    webCtx.effect(() => () => publishing.close(), 'botharness: managed Tailscale publishing');
    const privateConnection = createPrivateConnection({
      credentials: options.credentials ?? (() => undefined),
      port: () => webServer.port,
      log: (phase) => write('private-relay', phase, 'private-relay phase=' + phase),
      deviceTokens: pairing.relayTokens,
      relayBlockers: pairing.relayBlockers,
      clearRelayOffers: pairing.clearRelayOffers,
      pauseRelayOffers: pairing.pauseRelayOffers,
      ...(options.onDevicesChanged ? { changed: options.onDevicesChanged } : {}),
      relationships: () =>
        relationships
          .list()
          .filter((relationship) => relationship.state !== 'disconnected')
          .map((relationship) => ({ id: relationship.id, publicKey: relationship.peer.publicKey })),
      key: identity.key,
    });
    webCtx.effect(() => {
      privateAdmissionChanged = (invalidateInvites) => {
        if (invalidateInvites) void privateConnection.invalidateInvites();
        else void privateConnection.syncAdmissions();
      };
      const unsubscribe = options.database.subscribe(({ topics }) => {
        if (topics.includes('member-purged')) void privateConnection.invalidateInvites();
        else if (topics.includes('host-relationships')) void privateConnection.syncAdmissions();
      });
      void privateConnection
        .restore()
        .catch(() =>
          write('private-relay', 'restore-failed', 'private-relay phase=restore-failed'),
        );
      return () => {
        privateAdmissionChanged = undefined;
        unsubscribe();
        privateConnection.close();
      };
    }, 'botharness: private relay');
    const privateTunnel = createPrivateTunnel({
      credentials: options.credentials ?? (() => undefined),
      port: () => webServer.port,
      passwordSignInAvailable: () => memberDevices?.passwordSignInAvailable() ?? false,
      cloudflaredCache: cloudflaredCacheRoot(options.dshHome),
      startDirectEdge: profileDirectEdge(options.dshHome, options.packageAnchors),
      ...(options.packageAnchors === undefined ? {} : { packageAnchors: options.packageAnchors }),
      record: (phase, info) =>
        write('private-tunnel', phase, `private-tunnel phase=${phase}${info ? ` ${info}` : ''}`),
    });
    webCtx.effect(() => {
      void privateTunnel
        .restore()
        .catch(() =>
          write('private-tunnel', 'restore-failed', 'private-tunnel phase=restore-failed'),
        );
      return () => void privateTunnel.close();
    }, 'botharness: private tunnel');
    const routes = async ({ includeManaged = true } = {}) => {
      await publishingReady;
      const status = await publishing.status();
      const privateRoutes = includeManaged ? privateTunnel.admissions() : [];
      const relayRoute = privateConnection.admission();
      const admissions = privateRoutes.length ? privateRoutes : relayRoute ? [relayRoute] : [];
      if (admissions.length)
        return {
          ...status,
          routes: admissions.map((route) => ({
            url: route.origin,
            kind: 'private' as const,
            ready: true,
          })),
        };
      status.routes.unshift(...lan.routes());
      const tunnel = connect.route();
      if (tunnel === undefined) return status;
      const loopback = status.routes.filter((route) => route.kind === 'loopback');
      const others = status.routes.filter((route) => route.kind !== 'loopback');
      return { ...status, routes: [...others, tunnel, ...loopback] };
    };
    addressRoutes = () => privateTunnel.addressSignInOrigins();
    memberRoutes = async () => {
      await publishingReady;
      const status = await publishing.status();
      const tunnel = connect.route();
      if (tunnel) status.routes.push(tunnel);
      return eligibleMemberRoutes(
        webServer.getOrigin?.() ?? `http://127.0.0.1:${webServer.port}`,
        status,
      );
    };
    webCtx.effect(
      () =>
        connection.fetch.register({
          path: RELATIONSHIPS_PATH,
          methods: ['GET', 'POST'],
          requestBody: 'buffered',
          fetch: createRelationshipHttp(relationshipControl),
        }),
      'botharness: local Host relationship management',
    );
    mountRemoteCustodyRoutes(webCtx, connection, options);
    const http = createDevicesHttp({
      privateConnection,
      privateTunnel,
      direct: directPeers,
      directIce,
      pairing,
      encryption,
      routes,
      connect,
      account,
      connectHealth: health,
      lan,
      ...(lanBots ? { lanBots } : {}),
      publish: async () => {
        await publishingReady;
        return publishing.enable();
      },
      unpublish: async () => {
        await publishingReady;
        return publishing.disable();
      },
    });
    for (const [path, methods] of [
      [DEVICES_PATH, ['GET']],
      [`${DEVICES_PATH}/requests`, ['GET']],
      [`${DEVICES_PATH}/offer`, ['POST']],
      [`${DEVICES_PATH}/offer-status`, ['POST']],
      [`${DEVICES_PATH}/approve-key`, ['POST']],
      [`${DEVICES_PATH}/revoke`, ['POST']],
      [`${DEVICES_PATH}/connect`, ['POST']],
      [`${DEVICES_PATH}/connect-health`, ['POST']],
      [`${DEVICES_PATH}/private`, ['POST']],
      [`${DEVICES_PATH}/private-tunnel`, ['POST']],
      [`${DEVICES_PATH}/private-peer`, ['GET', 'POST']],
      [`${DEVICES_PATH}/account-hosts`, ['GET']],
      [`${DEVICES_PATH}/account-hosts/revoke`, ['POST']],
      [`${DEVICES_PATH}/lan`, ['POST']],
      [`${DEVICES_PATH}/lan-bots`, ['GET', 'POST']],
    ] as const)
      webCtx.effect(
        () =>
          connection.fetch.register({
            path,
            methods,
            requestBody: 'buffered',
            fetch: http,
          }),
        `botharness: paired devices ${path}`,
      );
    webCtx.effect(
      () =>
        connection.fetch.register({
          path: DEVICES_SERVE_PATH,
          methods: ['POST'],
          requestBody: 'buffered',
          fetch: http,
        }),
      'botharness: publish phone route',
    );

    mountDeviceGateway(ctx, webCtx, {
      connection,
      webServer,
      teamService: options.team,
      memberDevices,
      pairing,
      write,
      videoOwner,
      voiceCall,
      delivery: () => ({ push, activity }),
      account,
      connectBots,
      encryption,
    });
  });
}

import { RTCPeerConnection, type RTCDataChannel } from 'werift';
import { WebSocket } from 'ws';
import { CONNECT_CHANNEL_PATH } from '@botharness/host-protocol/noise/channel';
import type { DeviceIceRouteBinding } from './route-context.js';

export const DIRECT_PATH = '/direct';
export const DIRECT_LABEL = 'botharness-direct-v1';
const FRAME_LIMIT = 70_000;
const QUEUE_LIMIT = 2 * 1024 * 1024;
const OFFER_LIMIT = 16_384;

export function decodeDirectOffer(body: string, encoding: unknown): string | undefined {
  const bytes = Buffer.from(body, encoding === 'base64' ? 'base64' : 'utf8');
  if (bytes.length > 20_000) return;
  try {
    const value: unknown = JSON.parse(bytes.toString('utf8'));
    if (value && typeof value === 'object' && 'offer' in value && typeof value.offer === 'string')
      return value.offer;
  } catch {}
}

export type DirectResult =
  | { ok: true; answer: string }
  | { ok: false; code: 'direct-invalid' | 'direct-busy' | 'direct-failed' };

type BridgeCloseCause = 'bridge-error' | 'bridge-closed' | 'frame-invalid' | 'queue-limit';
type DirectClose =
  | { cause: 'replaced'; replacing: number }
  | {
      cause:
        | BridgeCloseCause
        | 'open-timeout'
        | 'peer-failed'
        | 'peer-closed'
        | 'data-channel-closed'
        | 'signalling-aborted'
        | 'signalling-failed'
        | 'route-stopped'
        | 'host-dispose';
    };

export interface DirectPeers {
  answer(input: {
    deviceId: string;
    offer: unknown;
    iceServers: readonly string[];
    signal?: AbortSignal;
    route?: DeviceIceRouteBinding;
  }): Promise<DirectResult>;
  status(): { peers: number; open: number; devices: string[] };
  close(): void;
}

export function createDirectPeers(options: {
  port(): number;
  maxPeers?: number;
  openTimeoutMs?: number;
  gatherTimeoutMs?: number;
  log?: (phase: string, detail?: string) => void;
}): DirectPeers {
  const maxPeers = options.maxPeers ?? 8;
  const openTimeout = options.openTimeoutMs ?? 20_000;
  const gatherTimeout = options.gatherTimeoutMs ?? 3_000;
  const log = options.log ?? (() => {});
  const peers = new Map<string, { open: boolean; close(reason: DirectClose): void }>();
  let ordinal = 0;
  let closed = false;

  const bridge = (
    channel: RTCDataChannel,
    finish: (cause: BridgeCloseCause) => void,
    route: DeviceIceRouteBinding | undefined,
  ) => {
    const local = new WebSocket(`ws://127.0.0.1:${options.port()}${CONNECT_CHANNEL_PATH}`, {
      headers: route?.headers,
      maxPayload: FRAME_LIMIT,
      handshakeTimeout: 10_000,
      followRedirects: false,
    });
    const queued: string[] = [];
    let bytes = 0;
    local.on('open', () => {
      for (const text of queued) local.send(text);
      queued.length = 0;
      bytes = 0;
    });
    local.on('message', (data, binary) => {
      if (binary || data.toString().length > FRAME_LIMIT || channel.readyState !== 'open') {
        finish('frame-invalid');
        return;
      }
      channel.send(data.toString());
    });
    local.on('error', () => finish('bridge-error'));
    local.on('close', () => finish('bridge-closed'));
    channel.onMessage.subscribe((data) => {
      if (typeof data !== 'string' || data.length > FRAME_LIMIT) {
        finish('frame-invalid');
        return;
      }
      if (local.readyState === WebSocket.OPEN) {
        if (local.bufferedAmount > QUEUE_LIMIT) finish('queue-limit');
        else local.send(data);
      } else if (local.readyState === WebSocket.CONNECTING) {
        bytes += data.length;
        if (bytes > QUEUE_LIMIT) finish('queue-limit');
        else queued.push(data);
      } else finish('bridge-closed');
    });
    return () => local.terminate();
  };

  return {
    async answer({ deviceId, offer, iceServers, signal, route }) {
      if (closed || signal?.aborted || route?.signal.aborted)
        return { ok: false, code: 'direct-failed' };
      if (
        typeof offer !== 'string' ||
        offer.length === 0 ||
        offer.length > OFFER_LIMIT ||
        !offer.startsWith('v=0')
      )
        return { ok: false, code: 'direct-invalid' };
      const peer = ++ordinal;
      peers.get(deviceId)?.close({ cause: 'replaced', replacing: peer });
      if (peers.size >= maxPeers) return { ok: false, code: 'direct-busy' };
      const pc = new RTCPeerConnection({
        iceServers: iceServers.map((urls) => ({ urls })),
      });
      let unbridge: (() => void) | undefined;
      let done = false;
      let answered = false;
      const started = performance.now();
      const elapsed = () => Math.round(performance.now() - started);
      const entry = {
        open: false,
        close: (reason: DirectClose) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          route?.signal.removeEventListener('abort', routeStopped);
          unbridge?.();
          if (peers.get(deviceId) === entry) peers.delete(deviceId);
          void pc.close().catch(() => {});
          const prior = entry.open ? 'open' : answered ? 'answered' : 'offered';
          const cause = reason.cause;
          const initiator =
            cause.startsWith('peer-') || cause === 'data-channel-closed'
              ? 'peer'
              : cause.startsWith('bridge-') || cause === 'frame-invalid' || cause === 'queue-limit'
                ? 'bridge'
                : cause.startsWith('signalling-')
                  ? 'signalling'
                  : 'host';
          const replacement = 'replacing' in reason ? ` replacing=${reason.replacing}` : '';
          log(
            'closed',
            `peer=${peer} cause=${cause} initiator=${initiator} prior=${prior} elapsedMs=${elapsed()}${replacement}`,
          );
        },
      };
      const routeStopped = () => entry.close({ cause: 'route-stopped' });
      peers.set(deviceId, entry);
      const timer = setTimeout(() => {
        if (!entry.open) entry.close({ cause: 'open-timeout' });
      }, openTimeout);
      timer.unref?.();
      route?.signal.addEventListener('abort', routeStopped, { once: true });
      pc.onDataChannel.subscribe((channel) => {
        if (channel.label !== DIRECT_LABEL || entry.open || done) {
          channel.close();
          return;
        }
        const start = () => {
          if (entry.open || done) return;
          entry.open = true;
          clearTimeout(timer);
          unbridge = bridge(channel, (cause) => entry.close({ cause }), route);
          log('open', `peer=${peer} elapsedMs=${elapsed()}`);
        };
        channel.stateChanged.subscribe((state) => {
          if (state === 'open') start();
          if (state === 'closed') entry.close({ cause: 'data-channel-closed' });
        });
        if (channel.readyState === 'open') start();
      });
      pc.connectionStateChange.subscribe((state) => {
        if (state === 'failed') entry.close({ cause: 'peer-failed' });
        if (state === 'closed') entry.close({ cause: 'peer-closed' });
      });
      try {
        await pc.setRemoteDescription({ type: 'offer', sdp: offer });
        if (iceServers.length === 0)
          for (const transport of pc.iceTransports) delete transport.connection.stunServer;
        await pc.setLocalDescription(await pc.createAnswer());
        if (pc.iceGatheringState !== 'complete')
          await pc.iceGatheringStateChange
            .watch((state) => state === 'complete', gatherTimeout)
            .catch(() => undefined);
        if (signal?.aborted || done) {
          entry.close({ cause: 'signalling-aborted' });
          return { ok: false, code: 'direct-failed' };
        }
        const answer = pc.localDescription?.sdp;
        if (!answer) {
          entry.close({ cause: 'signalling-failed' });
          return { ok: false, code: 'direct-failed' };
        }
        answered = true;
        log('answered', `peer=${peer} elapsedMs=${elapsed()}`);
        return { ok: true, answer };
      } catch {
        entry.close({ cause: 'signalling-failed' });
        return { ok: false, code: 'direct-invalid' };
      }
    },
    status: () => {
      const open = [...peers.entries()].filter(([, peer]) => peer.open).map(([id]) => id);
      return { peers: peers.size, open: open.length, devices: open };
    },
    close() {
      closed = true;
      for (const peer of [...peers.values()]) peer.close({ cause: 'host-dispose' });
    },
  };
}

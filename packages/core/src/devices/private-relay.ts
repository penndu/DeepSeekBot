import { createHash, randomBytes } from 'node:crypto';
import { credentialKey, type CredentialProvider } from '@deepseek-ai/dsh-credentials';
import { WebSocket } from 'ws';
import { CONNECT_CHANNEL_PATH } from '@botharness/host-protocol/noise/channel';
import { createDeviceIceRouteRun } from './route-context.js';
import { isConnectZoneHost } from './routes.js';
import type { PrivateAdmission } from '@botharness/host-protocol/host-encryption';
import { PRIVATE_RELAY_V3, relationshipRelayToken } from '@botharness/host-protocol/private-relay';

export type PrivateRelayAdmission = PrivateAdmission;
type OwnedRelayAdmission = PrivateRelayAdmission & { additionalOrigins?: never };
interface Configuration {
  origin: string;
  ownerToken: string;
  phoneToken: string;
}
export interface PrivateRelayStatus {
  state: 'off' | 'connecting' | 'connected' | 'error';
  origin?: string;
  issue?: string;
  admissionMode?: 'shared' | 'per-device';
}
type RelayDevice = { id: string; name: string };
const CONTROL_LIMIT = 2 * 1024 * 1024;
const CONTROL_HIGH_WATER = 512 * 1024;
const CONTROL_LOW_WATER = 128 * 1024;
export function privateRelayOrigin(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== '/' ||
      url.hostname === 'localhost' ||
      url.hostname === '[::1]' ||
      url.hostname.startsWith('127.') ||
      url.hostname.endsWith('.ts.net') ||
      isConnectZoneHost(url.hostname) ||
      /^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+$/u.test(url.hostname)
    )
      return;
    return url.origin;
  } catch {
    return;
  }
}
const secret = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
const protocolHeader = 'x-botharness-relay-protocol';
const hashToken = (value: string) => createHash('sha256').update(value).digest('hex');

type ControlIssue =
  | 'private-relay-unreachable'
  | 'private-relay-upgrade-refused'
  | 'private-relay-busy'
  | 'private-relay-owner-refused';

function isMissingClaim(status: number, body: unknown): boolean {
  return (
    status === 404 &&
    !!body &&
    typeof body === 'object' &&
    'code' in body &&
    body.code === 'not-found'
  );
}

async function controlRefusal(config: Configuration, signal: AbortSignal): Promise<ControlIssue> {
  try {
    const response = await fetch(`${config.origin}/status`, {
      headers: { Authorization: `Bearer ${config.ownerToken}` },
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(2000)]),
    });
    const body: unknown = await response.json();
    if (body && typeof body === 'object') {
      if (response.ok && 'connected' in body && body.connected === true)
        return 'private-relay-busy';
      if (isMissingClaim(response.status, body)) return 'private-relay-owner-refused';
    }
  } catch {}
  return 'private-relay-upgrade-refused';
}

type PrivateRelayClaimResult =
  | { ok: true; status: PrivateRelayStatus }
  | { ok: false; code: string; host?: string; error?: string };

function parseConnectCode(input: string) {
  if (input.length > 512) return;
  const match = /^tobs-relay-v1:([^\s#]+)#([a-z0-9][a-z0-9-]{0,31})\.([a-f0-9]{64})$/u.exec(
    input.trim(),
  );
  const [, origin, host, token] = match ?? [];
  if (!origin || !host || !token || privateRelayOrigin(origin) !== origin) return;
  return { origin, host, credential: `${host}.${token}` };
}

export function createPrivateConnection(options: {
  credentials():
    | Pick<CredentialProvider, 'readRecord' | 'modifyRecord' | 'deleteRecord'>
    | undefined;
  port(): number;
  log(phase: string): void;
  deviceTokens?(origin: string): string[];
  relayBlockers(origin: string): RelayDevice[];
  clearRelayOffers?(origin: string): void;
  pauseRelayOffers?(origin: string): () => void;
  changed?(): void;
  relationships?(): ReadonlyArray<{ id: string; publicKey: string }>;
  key?(): Promise<Uint8Array>;
}) {
  const key = credentialKey('botharness-core', 'private-relay');
  let config: Configuration | undefined;
  let status: PrivateRelayStatus = { state: 'off' };
  let control: WebSocket | undefined;
  let routeRun: ReturnType<typeof createDeviceIceRouteRun> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  let busy = false;
  let supportsV3 = false;
  let probe: AbortController | undefined;
  let protocol: typeof PRIVATE_RELAY_V3 | undefined;
  let scopedKey: Uint8Array | undefined;
  let sync: (() => Promise<boolean>) | undefined;
  let resumeRelayOffers: (() => void) | undefined;
  const invites = new Map<string, number>();
  const pendingInvites = new Map<string, number>();
  const peers = new Map<string, { socket: WebSocket; queued: string[]; bytes: number }>();
  const stop = () => {
    clearTimeout(retry);
    retry = undefined;
    probe?.abort();
    probe = undefined;
    const socket = control;
    control = undefined;
    routeRun?.close();
    routeRun = undefined;
    protocol = undefined;
    sync = undefined;
    scopedKey?.fill(0);
    scopedKey = undefined;
    socket?.terminate();
    for (const peer of peers.values()) peer.socket.terminate();
    peers.clear();
  };
  const updateStatus = (state: PrivateRelayStatus['state'], issue?: string) => {
    status = { ...status, state, ...(issue === undefined ? {} : { issue }) };
    if (issue === undefined) delete status.issue;
    options.changed?.();
  };
  const affected = (origin: string) => {
    const affectedDevices = options.relayBlockers(origin);
    const revision = hashToken(JSON.stringify([origin, affectedDevices]));
    return { affectedDevices, revision };
  };
  const preview = () => {
    const origin = config?.origin;
    if (!origin || !supportsV3 || status.state !== 'connected' || status.admissionMode !== 'shared')
      return;
    return affected(origin);
  };
  const migrationUnavailable = () => {
    if (status.state === 'connected') {
      if (status.admissionMode === 'per-device')
        return {
          ok: true as const,
          code: 'private-relay-already-per-device',
          status: { ...status },
          message: 'This relay already uses per-device admission. No migration is needed.',
        };
      if (!supportsV3)
        return {
          ok: false as const,
          code: 'private-relay-v3-unsupported',
          error: 'This relay does not support per-device admission. Upgrade it to v3 first.',
        };
    }
    return { ok: false as const, code: 'private-relay-migration-unavailable' };
  };
  const finishCutover = (origin: string, managed: boolean) => {
    if (managed) options.clearRelayOffers?.(origin);
    resumeRelayOffers?.();
    resumeRelayOffers = undefined;
  };
  const disconnected = (issue: ControlIssue) => {
    const changed = status.issue !== issue;
    updateStatus('error', issue);
    if (changed) options.log(issue);
    if (!closed) {
      retry = setTimeout(() => void start(), 5000);
      retry.unref();
    }
  };
  const refreshAdmissions = () => {
    if (sync) return sync();
    if (retry === undefined && preview()?.affectedDevices.length === 0) {
      retry = setTimeout(() => void start(), 1000);
      retry.unref();
    }
  };
  async function start(
    approveMigration?: (listing: ReturnType<typeof affected>) => boolean,
  ): Promise<boolean> {
    if (!config || closed) return false;
    stop();
    const current = config;
    status = { ...status, origin: current.origin };
    if (status.state !== 'error' || approveMigration) updateStatus('connecting');
    const attempt = new AbortController();
    probe = attempt;
    const mayMigrate = () => {
      const listing = affected(current.origin);
      return approveMigration ? approveMigration(listing) : listing.affectedDevices.length === 0;
    };
    let alreadyManaged: boolean;
    let requestV3: boolean;
    let socket: WebSocket;
    try {
      const response = await fetch(`${current.origin}/status`, {
        redirect: 'error',
        headers: { Authorization: `Bearer ${current.ownerToken}` },
        signal: AbortSignal.any([attempt.signal, AbortSignal.timeout(10_000)]),
      });
      const value: unknown = await response.json().catch(() => undefined);
      if (probe !== attempt) return false;
      if (!response.ok) {
        disconnected(
          isMissingClaim(response.status, value)
            ? 'private-relay-owner-refused'
            : 'private-relay-upgrade-refused',
        );
        return false;
      }
      if (!value || typeof value !== 'object') {
        disconnected('private-relay-upgrade-refused');
        return false;
      }
      const mode = 'admissionMode' in value ? value.admissionMode : undefined;
      supportsV3 = mode === 'shared' || mode === 'per-device';
      alreadyManaged = mode === 'per-device';
      status.admissionMode = alreadyManaged ? 'per-device' : 'shared';
      if (resumeRelayOffers) finishCutover(current.origin, alreadyManaged);
      requestV3 = alreadyManaged || (supportsV3 && mayMigrate());
      socket = new WebSocket(`${current.origin.replace(/^http/u, 'ws')}/host`, {
        headers: {
          Authorization: `Bearer ${current.ownerToken}`,
          ...(requestV3 ? { [protocolHeader]: PRIVATE_RELAY_V3 } : {}),
        },
        handshakeTimeout: 10_000,
        maxPayload: 140_000,
        followRedirects: false,
      });
    } catch {
      if (probe === attempt) disconnected('private-relay-unreachable');
      return false;
    } finally {
      if (probe === attempt) probe = undefined;
    }
    control = socket;
    const run = createDeviceIceRouteRun('relay');
    routeRun = run;
    let settle!: (connected: boolean) => void;
    const ready = new Promise<boolean>((resolve) => {
      settle = resolve;
    });
    let negotiated = false;
    let latest: { encoded: string; acknowledged: Promise<boolean> } | undefined;
    const peerHashes = new Map<string, string>();
    const pending = new Map<string, (ok: boolean) => void>();
    const send = (value: unknown) => {
      const text = JSON.stringify(value);
      if (
        socket.readyState !== WebSocket.OPEN ||
        socket.bufferedAmount + Buffer.byteLength(text) > CONTROL_LIMIT
      ) {
        socket.terminate();
        return;
      }
      socket.send(text);
    };
    const paused = new Set<WebSocket>();
    let draining: ReturnType<typeof setInterval> | undefined;
    const drained = () => {
      if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount > CONTROL_LOW_WATER) return;
      clearInterval(draining);
      draining = undefined;
      for (const local of paused) local.resume();
      paused.clear();
    };
    const forward = (id: string, local: WebSocket, data: string) => {
      if (
        socket.readyState === WebSocket.OPEN &&
        socket.bufferedAmount + Buffer.byteLength(data) > CONTROL_LIMIT
      ) {
        local.terminate();
        return;
      }
      send({ type: 'data', id, data });
      if (socket.bufferedAmount <= CONTROL_HIGH_WATER) return;
      local.pause();
      paused.add(local);
      draining ??= setInterval(drained, 10);
      draining.unref?.();
    };
    const connected = () => {
      status.admissionMode = negotiated ? 'per-device' : 'shared';
      updateStatus('connected');
      options.log('private-relay-connected');
      settle(true);
      if (!requestV3) void refreshAdmissions();
    };
    socket.on('upgrade', (response) => {
      negotiated = requestV3 && response.headers[protocolHeader] === PRIVATE_RELAY_V3;
    });
    socket.on('open', () => {
      if (control !== socket) return;
      if (!negotiated) {
        if (alreadyManaged) return socket.terminate();
        connected();
        return;
      }
      protocol = PRIVATE_RELAY_V3;
      void (async () => {
        const key = await options.key?.();
        if (control !== socket) {
          key?.fill(0);
          return;
        }
        scopedKey = key;
        if (!alreadyManaged && !mayMigrate()) return socket.terminate();
        const synchronize = () => {
          const now = Date.now();
          for (const [token, expiry] of invites) {
            if (expiry <= now) invites.delete(token);
          }
          const peerEntries: { hash: string; peer: true }[] = [];
          if (key) {
            for (const relationship of options.relationships?.() ?? []) {
              try {
                const cacheKey = relationship.id + ':' + relationship.publicKey;
                let hash = peerHashes.get(cacheKey);
                if (!hash) {
                  hash = hashToken(
                    relationshipRelayToken(
                      current.origin,
                      relationship.id,
                      key,
                      relationship.publicKey,
                    ),
                  );
                  peerHashes.set(cacheKey, hash);
                }
                peerEntries.push({ hash, peer: true });
              } catch {
                options.log('relationship-admission-key-invalid');
              }
            }
          }
          const entries = [
            ...Array.from(new Set(options.deviceTokens?.(current.origin)), (token) => ({
              hash: hashToken(token),
            })),
            ...peerEntries,
            ...Array.from(invites, ([token, expiresAt]) => ({ hash: hashToken(token), expiresAt })),
            ...Array.from(pendingInvites, ([token, expiresAt]) => ({
              hash: hashToken(token),
              expiresAt,
            })),
          ].sort((a, b) => a.hash.localeCompare(b.hash));
          const encoded = JSON.stringify(entries);
          if (latest?.encoded === encoded) return latest.acknowledged;
          const id = randomBytes(16).toString('hex');
          const acknowledged = new Promise<boolean>((resolve) => {
            const timer = setTimeout(() => socket.terminate(), 4000);
            timer.unref();
            pending.set(id, (ok) => {
              clearTimeout(timer);
              resolve(ok);
            });
          });
          latest = { encoded, acknowledged };
          send({ type: 'admissions', id, entries });
          return acknowledged;
        };
        sync = () => {
          try {
            return synchronize();
          } catch {
            socket.terminate();
            return Promise.resolve(false);
          }
        };
        if (!alreadyManaged) resumeRelayOffers = options.pauseRelayOffers?.(current.origin);
        const initial = sync();
        if (!(await initial) || control !== socket) return;
        if (!alreadyManaged) finishCutover(current.origin, true);
        for (let snapshot = initial; latest && latest.acknowledged !== snapshot;) {
          snapshot = latest.acknowledged;
          if (!(await snapshot) || control !== socket) return;
        }
        connected();
      })().catch(() => socket.terminate());
    });
    let upgradeStatus: number | undefined;
    socket.on('unexpected-response', (_request, response) => {
      upgradeStatus = response.statusCode;
      socket.terminate();
    });
    socket.on('error', () => socket.terminate());
    socket.on('close', () => {
      clearInterval(draining);
      draining = undefined;
      paused.clear();
      settle(false);
      for (const done of pending.values()) done(false);
      pending.clear();
      if (control !== socket) return;
      stop();
      if (upgradeStatus === 401 || upgradeStatus === 403 || upgradeStatus === 404) {
        const attempt = new AbortController();
        probe = attempt;
        void controlRefusal(current, attempt.signal).then((issue) => {
          if (attempt.signal.aborted) return;
          probe = undefined;
          disconnected(issue);
        });
      } else {
        disconnected(
          upgradeStatus === undefined
            ? 'private-relay-unreachable'
            : 'private-relay-upgrade-refused',
        );
      }
    });
    socket.on('message', (data, binary) => {
      if (control !== socket) return;
      try {
        if (binary) throw new Error();
        const input = JSON.parse(data.toString()) as { type?: string; id?: string; data?: string };
        if (!input.id || !/^[a-f0-9]{32}$/u.test(input.id)) throw new Error();
        const id = input.id;
        if (input.type === 'admissions-ack' && negotiated) {
          const complete = pending.get(id);
          if (!complete) throw new Error();
          pending.delete(id);
          complete(true);
          return;
        }
        if (input.type === 'open') {
          if (peers.has(id) || peers.size >= 32) throw new Error();
          const local = new WebSocket(`ws://127.0.0.1:${options.port()}${CONNECT_CHANNEL_PATH}`, {
            headers: run.binding.headers,
            maxPayload: 70_000,
            handshakeTimeout: 10_000,
            followRedirects: false,
          });
          const peer = { socket: local, queued: [] as string[], bytes: 0 };
          peers.set(id, peer);
          local.on('open', () => {
            for (const wire of peer.queued) local.send(wire);
            peer.queued = [];
            peer.bytes = 0;
          });
          local.on('message', (wire) => forward(id, local, wire.toString()));
          local.on('error', () => local.terminate());
          local.on('close', () => {
            peers.delete(id);
            send({ type: 'close', id });
          });
        } else {
          const peer = peers.get(id);
          if (!peer) return;
          if (input.type === 'close') {
            peer.socket.terminate();
            return;
          }
          if (
            input.type !== 'data' ||
            typeof input.data !== 'string' ||
            Buffer.byteLength(input.data) > 70_000
          )
            throw new Error();
          if (peer.socket.readyState === WebSocket.OPEN) {
            if (peer.socket.bufferedAmount > 2 * 1024 * 1024) peer.socket.terminate();
            else peer.socket.send(input.data);
          } else if (peer.socket.readyState === WebSocket.CONNECTING) {
            peer.bytes += Buffer.byteLength(input.data);
            if (peer.bytes > 140_000) peer.socket.terminate();
            else peer.queued.push(input.data);
          }
        }
      } catch {
        socket.terminate();
      }
    });
    return ready;
  }
  async function claim(
    origin: string,
    credential: string,
    codeHost?: string,
  ): Promise<PrivateRelayClaimResult> {
    const normalized = privateRelayOrigin(origin);
    if (!normalized) return { ok: false, code: 'private-relay-input-invalid' };
    if (busy || config) return { ok: false, code: 'private-relay-already-configured' };
    const credentials = options.credentials();
    if (!credentials) return { ok: false, code: 'credential-unavailable' };
    busy = true;
    let persisted = false;
    const next = {
      origin: normalized,
      ownerToken: randomBytes(32).toString('hex'),
      phoneToken: randomBytes(32).toString('hex'),
    };
    try {
      const health = await fetch(`${normalized}/health`, {
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      const value = (await health.json()) as { protocol?: string };
      if (!health.ok || value.protocol !== 'botharness-private-v1')
        return { ok: false, code: 'private-relay-protocol-invalid' };
      await credentials.modifyRecord(key, async (current) => {
        if (current) throw new Error('private-relay-already-configured');
        return { kind: 'grant', payload: next };
      });
      persisted = true;
      const response = await fetch(`${normalized}/claim`, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
        headers: { Authorization: `Bearer ${credential}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerToken: next.ownerToken, phoneToken: next.phoneToken }),
      });
      if (!response.ok) {
        await credentials.deleteRecord(key);
        if (codeHost) {
          const refusal: unknown = await response.json().catch(() => undefined);
          const reason =
            typeof refusal === 'object' && refusal !== null && 'code' in refusal
              ? refusal.code
              : undefined;
          const detail =
            response.status === 410 && reason === 'connect-code-expired'
              ? { code: 'private-relay-code-expired', text: 'Connect code expired.' }
              : response.status === 409 && reason === 'connect-code-used'
                ? { code: 'private-relay-code-used', text: 'Connect code has already been used.' }
                : response.status === 403
                  ? { code: 'private-relay-code-refused', text: 'Connect code was refused.' }
                  : undefined;
          if (detail)
            return {
              ok: false,
              code: detail.code,
              host: codeHost,
              error: `${detail.text} Run tobs-relay add-host --reissue ${codeHost} for an unclaimed Host. For a claimed Host, use the original computer or a new Host name.`,
            };
        }
        return {
          ok: false,
          code:
            response.status === 409
              ? 'private-relay-already-claimed'
              : 'private-relay-claim-refused',
        };
      }
      config = next;
      void start();
      options.log('claimed');
      return { ok: true, status: { ...status } };
    } catch {
      if (persisted) {
        config = next;
        void start();
      }
      return { ok: false, code: 'private-relay-unreachable' };
    } finally {
      busy = false;
    }
  }
  return {
    status: (): PrivateRelayStatus => ({ ...status }),
    migrationPreview() {
      const migration = preview();
      return migration ? { ok: true as const, ...migration } : migrationUnavailable();
    },
    async migrate(revision: string) {
      const migration = preview();
      if (!migration) return migrationUnavailable();
      if (revision !== migration.revision)
        return {
          ok: false as const,
          code: 'private-relay-migration-devices-changed',
          ...migration,
        };
      let current = migration;
      const connected = await start((listing) => {
        current = listing;
        return listing.revision === revision;
      });
      if (connected && status.admissionMode === 'per-device')
        return {
          ok: true as const,
          affectedDevices: migration.affectedDevices,
          status: { ...status },
        };
      return current.revision !== revision
        ? { ok: false as const, code: 'private-relay-migration-devices-changed', ...current }
        : { ok: false as const, code: 'private-relay-migration-incomplete', ...migration };
    },
    admission: (): OwnedRelayAdmission | undefined =>
      config && status.state === 'connected'
        ? { origin: config.origin, token: config.phoneToken }
        : undefined,
    async pairingAdmission(
      expiresAt: string,
      managedOnly = false,
    ): Promise<OwnedRelayAdmission | undefined> {
      const origin = config?.origin;
      if (!config || !origin || status.state !== 'connected') return;
      if (!protocol) return managedOnly ? undefined : { origin, token: config.phoneToken };
      if (pendingInvites.size < 16) {
        const token = randomBytes(32).toString('hex');
        const expiry = Date.parse(expiresAt);
        pendingInvites.set(token, expiry);
        const admitted = await sync?.();
        if (pendingInvites.delete(token)) {
          if (admitted && !closed && status.state === 'connected') {
            invites.set(token, expiry);
            if (invites.size > 16) {
              const oldest = invites.keys().next().value;
              if (oldest) invites.delete(oldest);
              void sync?.();
            }
            return { origin, token, protocol: PRIVATE_RELAY_V3 };
          } else {
            void sync?.();
          }
        }
      }
      if (managedOnly) throw new Error('private-relay-unreachable');
    },
    relationshipAdmission(id: string, publicKey: string): OwnedRelayAdmission | undefined {
      if (!config || status.state !== 'connected') return;
      const { origin, phoneToken } = config;
      if (!protocol) return { origin, token: phoneToken };
      if (scopedKey)
        return {
          origin,
          token: relationshipRelayToken(origin, id, scopedKey, publicKey),
          protocol: PRIVATE_RELAY_V3,
        };
    },
    syncAdmissions: refreshAdmissions,
    invalidateInvites() {
      pendingInvites.clear();
      invites.clear();
      return refreshAdmissions();
    },
    async revokedAdmission() {
      if (!config) return;
      if (!protocol && status.state === 'connected') return 'legacy' as const;
      return (await sync?.()) ? ('removed' as const) : ('pending' as const);
    },
    async restore() {
      const stored = await options
        .credentials()
        ?.readRecord(key)
        .catch(() => {
          status = { state: 'error', issue: 'credential-unavailable' };
          return undefined;
        });
      const value =
        stored?.kind === 'grant' ? (stored.payload as Partial<Configuration>) : undefined;
      if (
        stored?.kind === 'grant' &&
        value?.origin &&
        privateRelayOrigin(value.origin) &&
        secret(value.ownerToken) &&
        secret(value.phoneToken)
      ) {
        config = {
          origin: value.origin,
          ownerToken: value.ownerToken,
          phoneToken: value.phoneToken,
        };
        void start();
      } else if (stored) {
        status = { state: 'error', issue: 'private-relay-credential-invalid' };
      }
    },
    async claim(origin: string, bootstrap: string): Promise<PrivateRelayClaimResult> {
      if (!secret(bootstrap)) return { ok: false, code: 'private-relay-input-invalid' };
      return claim(origin, bootstrap);
    },
    async claimCode(code: string): Promise<PrivateRelayClaimResult> {
      const parsed = parseConnectCode(code);
      if (!parsed) return { ok: false, code: 'private-relay-input-invalid' };
      return claim(parsed.origin, parsed.credential, parsed.host);
    },
    close() {
      closed = true;
      stop();
      resumeRelayOffers?.();
      resumeRelayOffers = undefined;
    },
  };
}
export type PrivateConnection = ReturnType<typeof createPrivateConnection>;

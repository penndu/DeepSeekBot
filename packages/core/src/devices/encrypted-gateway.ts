import { TeamError } from '../team-policy/error.js';
import type { OfferVerification } from './connect-account.js';
import type { IncomingMessage } from 'node:http';
import { request } from 'node:http';
import { randomBytes } from 'node:crypto';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { BROWSER_ADMISSION_PROTOCOL } from '../../../../deploy/private-relay/admission.mjs';
import { ConnectChannel, CONNECT_CHANNEL_PATH } from '@botharness/host-protocol/noise/channel';
import { DEFAULT_PRIVATE_ICE, type DirectIceConfig } from '@botharness/host-protocol/direct-ice';
import { noisePublicKey } from '@botharness/host-protocol/noise/xk';
import { PRIVATE_RELAY_V3 } from '@botharness/host-protocol/private-relay';
import type { DevicePairing, Redemption } from './pairing.js';
import {
  LOCAL_VIDEO_LIMITS,
  LOCAL_VIDEO_PATH,
  type LocalVideoBinding,
  type LocalVideoResult,
} from '../../../computer/src/local-video-contract.js';
import {
  VOICE_CALL_CONNECT_REFUSAL,
  VOICE_CALL_LIMITS,
  VOICE_CALL_PATH,
  type VoiceCallResult,
} from '../voice/call-contract.js';
import { decodeDirectOffer, DIRECT_PATH, type DirectPeers, type DirectResult } from './direct.js';
import { APP_VERSION_HEADER, appVersionHeader, previewListRequestBody } from './client-compat.js';
import { ADDRESS_ROUTE_SOURCE, deviceIceRoute, noisePeerHeaders } from './route-context.js';
import type { DirectIceRoute } from './direct-ice.js';
import { createAdmissionSlots, type AdmissionSlot } from './admission-slots.js';
import { createPendingPairs } from './pending-pairs.js';

import {
  COMPUTER_UNLOCK_PATH,
  type ComputerUnlockOwner,
} from '../../../computer/src/unlock-contract.js';
import { dispatchComputerUnlock } from './computer-unlock-channel.js';
import { encryptedGatewayPathAllowed, isUnpair } from './encrypted-gateway-path.js';
import type { CallChannelDiagnostic, CloseTrigger } from './call-channel-diagnostic.js';

export type { CallChannelDiagnostic } from './call-channel-diagnostic.js';

const BODY_LIMIT = 4 * 1024 * 1024;
const QUEUE_LIMIT = 20 * 1024 * 1024;
const DEADLINE = 10_000;
const ADMISSION_DEADLINE = 30_000;
const UNPAIR_DEADLINE = 2_000;
const field = (input: Record<string, unknown>, name: string): string | undefined =>
  typeof input[name] === 'string' ? input[name] : undefined;
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('channel-message-invalid');
  return value as Record<string, unknown>;
}
let nextCallChannel = 0;

type DeviceSignIn = (
  input: unknown,
  ip: string,
  publicKey: string,
) => Promise<{ deviceId: string; role?: 'owner' | 'member' }>;

export function createEncryptedGateway(options: {
  pairing: DevicePairing;
  memberDevices?: {
    signIn: DeviceSignIn;
    signInOwner: DeviceSignIn;
    signInPassword: DeviceSignIn;
    revokeMemberSignIn(deviceId: string): Promise<void>;
  };
  route?: 'connect' | 'lan';
  admissionDeadlineMs?: number;
  key(): Promise<Uint8Array>;
  port(): number;
  changed?: (state: { negotiating: number; encrypted: number }) => void;
  log?: (phase: string) => void;
  callDiagnostic?: (event: CallChannelDiagnostic) => void;
  computerUnlock?: () => ComputerUnlockOwner | undefined;
  localVideo?: (input: {
    deviceId: string;
    command: unknown;
    signal: AbortSignal;
  }) => Promise<LocalVideoResult>;
  direct?: DirectPeers['answer'];
  directIce?: (route: DirectIceRoute | undefined) => DirectIceConfig;
  voiceCall?: (input: {
    deviceId: string;
    command: unknown;
    signal: AbortSignal;
  }) => Promise<VoiceCallResult>;
  verifyEnrollment?: (body: string, signature: string) => Promise<OfferVerification>;
  relationship?: (peerKey: string, command: unknown) => Promise<Record<string, unknown>>;
}) {
  const server = new WebSocketServer({
    noServer: true,
    maxPayload: 70_000,
    perMessageDeflate: false,
    handleProtocols: (protocols) =>
      protocols.has(BROWSER_ADMISSION_PROTOCOL) ? BROWSER_ADMISSION_PROTOCOL : false,
  });
  const active = new Set<() => void>();
  let disposed = false;
  let negotiating = 0,
    encrypted = 0,
    upgrading = 0;
  const admissionSlot = createAdmissionSlots();
  const waitForApproval = createPendingPairs();
  const changed = () => options.changed?.({ negotiating, encrypted });
  const serve = (
    socket: WebSocket,
    key: Uint8Array,
    remoteAddress: string,
    slot: AdmissionSlot | undefined,
    iceRoute: ReturnType<typeof deviceIceRoute>,
  ) => {
    const channel = new ConnectChannel({
      role: 'responder',
      hostId: options.pairing.host().id,
      staticKey: key,
      ephemeralKey: randomBytes(32),
      hostKey: noisePublicKey(key),
      route: options.route ?? 'connect',
    });
    key.fill(0);
    let credential: string | undefined,
      deviceId: string | undefined,
      closed = false,
      admitted = false;
    let channelHeaders: Record<string, string> = {};
    let directIce: DirectIceConfig = { kind: 'disabled' };
    const directRoute = typeof iceRoute === 'object' ? iceRoute : undefined;
    let signInAttempt: 'none' | 'team-sign-in' | 'owner-sign-in' | 'password-sign-in' = 'none';
    let enrollmentOffer: { body: string; offer: string } | undefined;
    let detach: (() => void) | undefined;
    let unwatchKey: (() => void) | undefined;
    const stopWatchingKey = () => {
      unwatchKey?.();
      unwatchKey = undefined;
    };
    const streams = new Map<string, WebSocket>();
    const requests = new Map<string, () => void>();
    const revoked = () => close('revoked');
    let departed: (() => void) | undefined;
    let sealed = false;
    let videoBinding: LocalVideoBinding | undefined;
    let videoPending = 0;
    const observedCalls = new Set<string>();
    const channelId = `channel-${++nextCallChannel}`;
    let diagnosticCount = 0;
    let closeTrigger: CloseTrigger | undefined;
    const diagnostic = (
      phase: CallChannelDiagnostic['phase'],
      trigger: CallChannelDiagnostic['trigger'],
      callId?: string,
    ) => {
      if (!options.callDiagnostic || diagnosticCount >= (phase === 'channel-close' ? 64 : 32))
        return;
      diagnosticCount++;
      try {
        options.callDiagnostic({
          channelId,
          route: options.route ?? 'connect',
          phase,
          trigger,
          ...(callId !== undefined && /^call-[a-f0-9]{1,64}$/u.test(callId) ? { callId } : {}),
        });
      } catch {}
    };
    let callPending = 0;
    const abandonOpen = (callId: string) => {
      const dispatch = options.voiceCall;
      if (!dispatch) return;
      diagnostic('abandoned-open-cleanup', closeTrigger ?? 'request-cancelled', callId);
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), LOCAL_VIDEO_LIMITS.cleanupTimeoutMs);
      void Promise.resolve()
        .then(() =>
          dispatch({
            deviceId: deviceId!,
            command: { kind: 'hangup', callId },
            signal: abort.signal,
          }),
        )
        .catch(() => {})
        .finally(() => clearTimeout(timer));
    };
    const closeVideo = (binding: LocalVideoBinding) => {
      const dispatch = options.localVideo;
      if (!dispatch) return;
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), LOCAL_VIDEO_LIMITS.cleanupTimeoutMs);
      void Promise.resolve()
        .then(() =>
          dispatch({
            deviceId: deviceId!,
            command: { kind: 'close', binding },
            signal: abort.signal,
          }),
        )
        .catch(() => {})
        .finally(() => clearTimeout(timer));
    };
    const close = (trigger: CloseTrigger) => {
      if (closed) return;
      closed = true;
      departed?.();
      closeTrigger = trigger;
      if (observedCalls.size === 0 && callPending > 0) diagnostic('channel-close', trigger);
      for (const callId of observedCalls) diagnostic('channel-close', trigger, callId);
      clearTimeout(deadline);
      clearTimeout(admissionDeadline);
      clearInterval(keepalive);
      detach?.();
      stopWatchingKey();
      channel.close();
      for (const stream of streams.values()) stream.terminate();
      for (const cancel of requests.values()) cancel();
      streams.clear();
      requests.clear();
      if (videoBinding) closeVideo(videoBinding);
      videoBinding = undefined;
      observedCalls.clear();
      active.delete(dispose);
      if (admitted) encrypted--;
      else negotiating--;
      changed();
      socket.terminate();
    };
    const deadline = setTimeout(() => close('handshake-timeout'), DEADLINE);
    const admissionDeadline = setTimeout(() => {
      if (!admitted) close('admission-timeout');
    }, options.admissionDeadlineMs ?? ADMISSION_DEADLINE);
    const progressed = () => {
      clearTimeout(admissionDeadline);
      slot?.release();
    };
    let lastMessage = Date.now();
    const keepalive = setInterval(() => {
      if (Date.now() - lastMessage > 60_000) close('idle-timeout');
    }, 15_000);
    const dispose = () => close('gateway-dispose');
    active.add(dispose);
    negotiating++;
    changed();
    const send = (value: unknown): boolean => {
      if (closed || sealed || socket.readyState !== WebSocket.OPEN) return false;
      try {
        for (const frame of channel.send(JSON.stringify(value))) {
          if (socket.bufferedAmount + frame.length > QUEUE_LIMIT) {
            close('queue-limit');
            return false;
          }
          socket.send(frame);
        }
        return true;
      } catch {
        close('send-failed');
        return false;
      }
    };
    const refuse = (code: string) => {
      stopWatchingKey();
      send({ type: 'refused', code });
      socket.close(1008, 'channel-refused');
      setTimeout(() => close('refused'), 100).unref();
    };
    const video = (id: string, input: Record<string, unknown>) => {
      const respond = (result: LocalVideoResult) =>
        send({
          type: 'response',
          id,
          status: result.ok ? 200 : 409,
          contentType: 'application/json',
          body: Buffer.from(JSON.stringify(result)).toString('base64'),
        });

      if (options.route !== 'lan')
        return respond({
          ok: false,
          code: 'connect-carrier-required',
          error: 'Local Computer video requires the paired LAN route.',
        });
      if (input['method'] !== 'POST')
        return respond({ ok: false, code: 'invalid-input', error: 'A video command is required.' });
      if (videoPending >= LOCAL_VIDEO_LIMITS.pendingRequests)
        return respond({
          ok: false,
          code: 'queue-full',
          error: 'Too many video commands are pending.',
        });
      const bytes = Buffer.from(
        field(input, 'body') ?? '',
        input['encoding'] === 'base64' ? 'base64' : 'utf8',
      );
      if (bytes.length > LOCAL_VIDEO_LIMITS.requestBytes)
        return respond({
          ok: false,
          code: 'request-too-large',
          error: 'The video command is too large.',
        });
      let command: unknown;
      try {
        command = JSON.parse(bytes.toString('utf8'));
      } catch {
        return respond({
          ok: false,
          code: 'invalid-input',
          error: 'The video command must be JSON.',
        });
      }
      const kind =
        command && typeof command === 'object' && 'kind' in command ? command.kind : undefined;
      const incomplete: LocalVideoResult =
        kind === 'input'
          ? {
              ok: false,
              code: 'input-result-unknown',
              error: 'The input result is unknown. It will not be replayed.',
            }
          : {
              ok: false,
              code: 'operation-timeout',
              error: 'The Computer operation did not complete.',
            };
      const dispatch = options.localVideo;
      if (!dispatch)
        return respond({
          ok: false,
          code: 'not-ready',
          error: 'Local Computer video is not ready.',
        });
      const abort = new AbortController();
      const cancel = () => {
        abort.abort();
        clearTimeout(timer);
      };
      const timer = setTimeout(() => {
        if (requests.get(id) !== cancel) return;
        requests.delete(id);
        cancel();
        respond(incomplete);
      }, LOCAL_VIDEO_LIMITS.operationTimeoutMs);
      requests.set(id, cancel);
      videoPending++;

      void Promise.resolve()
        .then(() => dispatch({ deviceId: deviceId!, command, signal: abort.signal }))
        .then(
          (result) => {
            if (result.ok && kind === 'open' && result.state.binding) {
              if (closed || abort.signal.aborted) closeVideo(result.state.binding);
              else videoBinding = result.state.binding;
            }
            if (
              result.ok &&
              kind === 'close' &&
              videoBinding &&
              command &&
              typeof command === 'object' &&
              'binding' in command
            ) {
              const retired = command.binding;
              if (
                retired &&
                typeof retired === 'object' &&
                'computerId' in retired &&
                retired.computerId === videoBinding.computerId &&
                'runtimeId' in retired &&
                retired.runtimeId === videoBinding.runtimeId &&
                'viewerId' in retired &&
                retired.viewerId === videoBinding.viewerId &&
                'attemptId' in retired &&
                retired.attemptId === videoBinding.attemptId
              )
                videoBinding = undefined;
            }
            if (requests.get(id) !== cancel) return;
            requests.delete(id);
            respond(result);
          },
          () => {
            if (requests.get(id) !== cancel) return;
            requests.delete(id);
            respond(incomplete);
          },
        )
        .finally(() => {
          clearTimeout(timer);
          videoPending--;
        });
    };
    const sendJsonResult = (id: string, result: DirectResult | VoiceCallResult) =>
      send({
        type: 'response',
        id,
        status: result.ok ? 200 : 409,
        contentType: 'application/json',
        body: Buffer.from(JSON.stringify(result)).toString('base64'),
      });
    const direct = (id: string, input: Record<string, unknown>) => {
      const respond = (result: DirectResult) => sendJsonResult(id, result);
      const dispatch = options.direct;
      if (!dispatch || directIce.kind === 'disabled' || input['method'] !== 'POST')
        return respond({ ok: false, code: 'direct-invalid' });
      const offer = decodeDirectOffer(field(input, 'body') ?? '', input['encoding']);
      if (offer === undefined) return respond({ ok: false, code: 'direct-invalid' });
      const abort = new AbortController();
      const cancel = () => abort.abort();
      requests.set(id, cancel);
      void dispatch({
        deviceId: deviceId!,
        offer,
        iceServers: directIce.stunServers,
        signal: abort.signal,
        ...(directRoute && { route: directRoute }),
      }).then(
        (result) => {
          if (requests.get(id) !== cancel) return;
          requests.delete(id);
          respond(result);
        },
        () => {
          if (requests.get(id) !== cancel) return;
          requests.delete(id);
          respond({ ok: false, code: 'direct-failed' });
        },
      );
    };
    const call = (id: string, input: Record<string, unknown>) => {
      const respond = (result: VoiceCallResult) => sendJsonResult(id, result);
      if (options.route !== 'lan') return respond(VOICE_CALL_CONNECT_REFUSAL);
      const dispatch = options.voiceCall;
      if (!dispatch)
        return respond({
          ok: false,
          code: 'not-ready',
          error: 'Calls are not ready on this Host.',
        });
      if (input['method'] !== 'POST')
        return respond({ ok: false, code: 'invalid-input', error: 'A call command is required.' });
      if (callPending >= VOICE_CALL_LIMITS.pendingRequests)
        return respond({
          ok: false,
          code: 'queue-full',
          error: 'Too many call commands are pending.',
        });
      const bytes = Buffer.from(
        field(input, 'body') ?? '',
        input['encoding'] === 'base64' ? 'base64' : 'utf8',
      );
      if (bytes.length > VOICE_CALL_LIMITS.requestBytes)
        return respond({
          ok: false,
          code: 'request-too-large',
          error: 'The call command is too large.',
        });
      let command: unknown;
      try {
        command = JSON.parse(bytes.toString('utf8'));
      } catch {
        return respond({
          ok: false,
          code: 'invalid-input',
          error: 'The call command must be JSON.',
        });
      }
      if (
        typeof command === 'object' &&
        command !== null &&
        'kind' in command &&
        command.kind === 'hangup'
      )
        diagnostic(
          'hangup-request',
          'device-command',
          'callId' in command && typeof command.callId === 'string' ? command.callId : undefined,
        );
      const abort = new AbortController();
      const cancel = () => {
        abort.abort();
        clearTimeout(timer);
      };
      const timer = setTimeout(
        () => {
          if (requests.get(id) !== cancel) return;
          requests.delete(id);
          cancel();
          respond({
            ok: false,
            code: 'operation-timeout',
            error: 'The call command did not complete.',
          });
        },
        typeof command === 'object' &&
          command !== null &&
          'kind' in command &&
          command.kind === 'open'
          ? VOICE_CALL_LIMITS.connectTimeoutMs
          : VOICE_CALL_LIMITS.operationTimeoutMs,
      );
      requests.set(id, cancel);
      callPending++;
      void Promise.resolve()
        .then(() => dispatch({ deviceId: deviceId!, command, signal: abort.signal }))
        .then(
          (result) => {
            if (result.ok && result.call !== undefined) {
              if (result.call.phase === 'ended') observedCalls.delete(result.call.callId);
              else if (closed || abort.signal.aborted) {
                if (
                  typeof command === 'object' &&
                  command !== null &&
                  'kind' in command &&
                  command.kind === 'open'
                )
                  abandonOpen(result.call.callId);
              } else if (options.callDiagnostic && observedCalls.size < 32)
                observedCalls.add(result.call.callId);
            }
            if (requests.get(id) !== cancel) return;
            requests.delete(id);
            const queued = respond(result);
            if (
              !queued &&
              result.ok &&
              result.call !== undefined &&
              result.call.phase !== 'ended' &&
              typeof command === 'object' &&
              command !== null &&
              'kind' in command &&
              command.kind === 'open'
            )
              abandonOpen(result.call.callId);
          },
          () => {
            if (requests.get(id) !== cancel) return;
            requests.delete(id);
            respond({
              ok: false,
              code: 'operation-timeout',
              error: 'The call command did not complete.',
            });
          },
        )
        .finally(() => {
          clearTimeout(timer);
          callPending--;
        });
    };
    const unpair = (id: string) => {
      departed = options.pairing.unpair(deviceId!, revoked);
      for (const stream of streams.values()) stream.terminate();
      for (const cancel of requests.values()) cancel();
      streams.clear();
      requests.clear();
      send({
        type: 'response',
        id,
        status: 200,
        contentType: 'application/json',
        body: Buffer.from(JSON.stringify({ revoked: true })).toString('base64'),
      });
      sealed = true;
      setTimeout(() => close('unpaired'), UNPAIR_DEADLINE).unref();
    };
    const forward = (input: Record<string, unknown>) => {
      const id = field(input, 'id'),
        path = field(input, 'path'),
        method = field(input, 'method');
      if (
        !id ||
        id.length > 64 ||
        requests.has(id) ||
        requests.size >= 32 ||
        !path ||
        path.length > 8192 ||
        (method !== 'GET' && method !== 'POST')
      )
        throw new Error('channel-request-invalid');
      if (path === `/botharness-device${COMPUTER_UNLOCK_PATH}`)
        return dispatchComputerUnlock({
          owner: options.computerUnlock?.(),
          ownerLan: options.route === 'lan' && !credential?.startsWith('member.'),
          caller: { host: options.pairing.host().id, device: deviceId! },
          requests,
          id,
          input,
          send,
        });
      if (
        credential?.startsWith('member.') &&
        /\/(?:computer|browser|voice|direct)(?:\/|$)/u.test(path)
      )
        throw new Error('remote-access/denied');
      if (isUnpair(path, method) && !credential?.startsWith('member.')) return unpair(id);
      if (path === `/botharness-device${LOCAL_VIDEO_PATH}`) return video(id, input);
      if (path === `/botharness-device${VOICE_CALL_PATH}`) return call(id, input);
      if (path === `/botharness-device${DIRECT_PATH}`) return direct(id, input);
      if (!encryptedGatewayPathAllowed(path)) throw new Error('channel-request-invalid');
      const body = field(input, 'body') ?? '';
      const bytes = Buffer.from(body, input['encoding'] === 'base64' ? 'base64' : 'utf8');
      if (bytes.length > BODY_LIMIT) throw new Error('channel-body-too-large');
      const sent = previewListRequestBody(path, bytes, appVersionHeader(input)[APP_VERSION_HEADER]);
      const upstream = request(
        {
          host: '127.0.0.1',
          port: options.port(),
          path,
          method,
          headers: {
            authorization: `Device ${credential!}`,
            ...channelHeaders,
            ...appVersionHeader(input),
            'content-type':
              input['contentType'] === 'application/octet-stream'
                ? 'application/octet-stream'
                : 'application/json',
          },
          timeout: 30_000,
        },
        (response) => {
          const chunks: Buffer[] = [];
          let size = 0;
          const answer = (status: number, contentType: string, body: Buffer) => {
            if (requests.get(id) !== cancel) return;
            requests.delete(id);
            if (!closed)
              send({ type: 'response', id, status, contentType, body: body.toString('base64') });
          };
          response.on('data', (chunk: Buffer) => {
            size += chunk.length;
            if (size <= BODY_LIMIT) return void chunks.push(chunk);
            const refusal = { code: 'response-too-large', limit: BODY_LIMIT };
            answer(413, 'application/json', Buffer.from(JSON.stringify(refusal)));
            upstream.destroy();
          });
          response.on('end', () =>
            answer(
              response.statusCode ?? 502,
              response.headers['content-type'] ?? 'application/octet-stream',
              Buffer.concat(chunks),
            ),
          );
          response.on('error', () => sealed || close('request-failed'));
        },
      );
      const cancel = () => upstream.destroy();
      requests.set(id, cancel);
      upstream.on('timeout', () => upstream.destroy());
      upstream.on('error', () => {
        if (requests.get(id) !== cancel) return;
        requests.delete(id);
        if (!closed) send({ type: 'response', id, status: 502, body: '' });
      });
      upstream.end(sent);
    };
    const message = async (input: Record<string, unknown>) => {
      const type = input['type'];
      if (!admitted) {
        const publicKey = Buffer.from(channel.peerKey()).toString('hex');
        if (
          type === 'password-sign-in' ||
          ((type === 'team-sign-in' || type === 'owner-sign-in') && options.memberDevices)
        ) {
          const passwordSignIn = type === 'password-sign-in';
          const ownerSignIn = type === 'owner-sign-in';
          const reply = passwordSignIn
            ? 'password-signed-in'
            : ownerSignIn
              ? 'owner-signed-in'
              : 'team-signed-in';
          if (
            signInAttempt === 'password-sign-in' ||
            (passwordSignIn && signInAttempt !== 'none') ||
            (ownerSignIn && signInAttempt === 'owner-sign-in')
          )
            return refuse('invalid-input');
          if (type !== 'team-sign-in' || signInAttempt === 'none') signInAttempt = type;
          try {
            const devices = options.memberDevices;
            if (!devices) throw new TeamError('password-sign-in-unavailable');
            const signIn = passwordSignIn
              ? devices.signInPassword
              : ownerSignIn
                ? devices.signInOwner
                : devices.signIn;
            const result = await signIn(input['input'], remoteAddress, publicKey);
            const sent = send({ type: reply, result: { ok: true, value: result } });
            if (!sent) {
              if (ownerSignIn || ('role' in result && result.role === 'owner'))
                options.pairing.revoke(result.deviceId);
              else if (passwordSignIn) await devices.revokeMemberSignIn(result.deviceId);
            }
          } catch (error) {
            if (!closed)
              send({
                type: reply,
                result: {
                  ok: false,
                  code: error instanceof TeamError ? error.code : 'invalid-input',
                  ...(error instanceof TeamError && error.retryAfterSeconds
                    ? { retryAfterSeconds: error.retryAfterSeconds }
                    : {}),
                },
              });
          }
          return;
        }
        if (type === 'relationship') {
          if (!options.relationship) return refuse('relationship-unavailable');
          const result = await options.relationship(publicKey, input['command']);
          if (!closed) send({ type: 'relationship-result', ...result });
          return;
        }
        if (type === 'pair') {
          stopWatchingKey();
          let offer = field(input, 'offer');
          let accountAutoApprove = false;
          if (input['enrollment'] !== undefined) {
            const enrollment = record(input['enrollment']);
            const body = field(enrollment, 'body'),
              signature = field(enrollment, 'signature');
            if (!body || body.length > 4096 || !signature || signature.length > 256)
              throw new Error('enrollment-invalid');
            if (enrollmentOffer === undefined) {
              const verified = await options.verifyEnrollment?.(body, signature);
              if (closed || !verified?.ok) throw new Error('enrollment-refused');
              accountAutoApprove =
                verified.accountAutoApprove === true && (options.route ?? 'connect') === 'connect';
              enrollmentOffer = {
                body,
                offer: options.pairing.createOffer({
                  verifierHash: verified.verifierHash,
                  ...(verified.name === undefined ? {} : { name: verified.name }),
                }).offer,
              };
            }
            if (enrollmentOffer.body !== body) throw new Error('enrollment-mismatch');
            offer = enrollmentOffer.offer;
          }
          if (!offer || offer.length > 128) throw new Error('channel-pair-invalid');
          const name = field(input, 'name'),
            verifier = field(input, 'verifier');
          const pairRequest = { offer, publicKey, ...(verifier === undefined ? {} : { verifier }) };
          const sendPaired = (paired: Extract<Redemption, { ok: true }>) => {
            send({
              type: 'paired',
              host: paired.host,
              deviceId: paired.device.id,
              credential: paired.credential,
              ...(paired.humanId === undefined
                ? {}
                : {
                    humanId: paired.humanId,
                    displayName: paired.displayName,
                    mustChangePassword: paired.mustChangePassword,
                  }),
            });
          };
          const resumed = options.pairing.resumeKeyRedemption(pairRequest);
          if (resumed) {
            stopWatchingKey();
            sendPaired(resumed);
            return;
          }
          const proposed = options.pairing.requestKey({
            ...pairRequest,
            ...(name === undefined ? {} : { name }),
          });
          if (!proposed.ok) return refuse(proposed.code);
          if (accountAutoApprove && options.pairing.approveKey(proposed.receipt, publicKey))
            options.log?.('account-device-approved');
          const redeem = (allowReconnect = false) => {
            stopWatchingKey();
            const paired = options.pairing.redeem({
              ...pairRequest,
              allowReconnect,
              relayV3: input['relayProtocol'] === PRIVATE_RELAY_V3,
            });
            if (!paired.ok) {
              if (paired.code !== 'device-approval-required') refuse(paired.code);
              return paired;
            }
            sendPaired(paired);
            return paired;
          };
          const paired = redeem();
          if (!paired.ok && paired.code === 'device-approval-required') {
            if (!send({ type: 'pair-pending', receipt: proposed.receipt })) return;
            progressed();
            const unwatch = options.pairing.watchKey(proposed.receipt, publicKey, (event) => {
              if (closed || admitted) return;
              try {
                if (event.state === 'approved') redeem(true);
                else refuse(event.state === 'expired' ? 'offer-expired' : 'offer-invalid');
              } catch {
                close('invalid-frame');
              }
            });
            unwatchKey = waitForApproval(proposed.receipt, unwatch, () => close('pair-replaced'));
          }
          return;
        }
        if (type !== 'admit') throw new Error('channel-admission-required');
        credential = field(input, 'credential');
        const admission = options.pairing.admitKey(
          credential === undefined ? undefined : `Device ${credential}`,
          publicKey,
          input['relayProtocol'] === PRIVATE_RELAY_V3,
        );
        if (!admission.ok) return refuse(admission.code);
        stopWatchingKey();
        if (admission.device.enrollment === 'owner-password')
          channelHeaders = noisePeerHeaders(publicKey);
        admitted = true;
        progressed();
        negotiating--;
        encrypted++;
        changed();
        deviceId = admission.device.id;
        detach = options.pairing.attachStream(deviceId, revoked);
        if (options.direct && options.route !== 'lan') {
          if (iceRoute !== 'invalid' && !directRoute?.signal.aborted)
            directIce =
              options.directIce?.(
                directRoute?.kind ?? (iceRoute === 'connect' ? iceRoute : undefined),
              ) ?? DEFAULT_PRIVATE_ICE;
          send({ type: 'admitted', directIce });
        } else send({ type: 'admitted' });
        return;
      }
      if (!options.pairing.check(deviceId!).ok) return close('revoked');
      if (type === 'ping') return send({ type: 'pong' });
      if (type === 'request') return forward(input);
      const id = field(input, 'id');
      if (!id || id.length > 64) throw new Error('channel-stream-invalid');
      if (type === 'cancel') {
        requests.get(id)?.();
        requests.delete(id);
        return;
      }
      if (type === 'open') {
        if (
          streams.has(id) ||
          streams.size >= 4 ||
          input['path'] !== '/botharness-device/api/remote.mux'
        )
          throw new Error('channel-stream-invalid');
        const stream = new WebSocket(
          `ws://127.0.0.1:${options.port()}/botharness-device/api/remote.mux`,
          {
            headers: { authorization: `Device ${credential!}`, ...channelHeaders },
            maxPayload: BODY_LIMIT,
            perMessageDeflate: false,
            handshakeTimeout: DEADLINE,
          },
        );
        streams.set(id, stream);
        stream.on('open', () => {
          if (streams.get(id) === stream) send({ type: 'opened', id });
        });
        stream.on('message', (data) => {
          if (streams.get(id) === stream) send({ type: 'message', id, text: data.toString() });
        });
        stream.on('close', () => {
          if (streams.get(id) !== stream) return;
          streams.delete(id);
          send({ type: 'closed', id });
        });
        stream.on('error', () => {
          if (streams.get(id) === stream) close('stream-error');
        });
      } else if (type === 'send') {
        const stream = streams.get(id),
          text = field(input, 'text');
        if (
          !stream ||
          stream.readyState !== WebSocket.OPEN ||
          text === undefined ||
          text.length > BODY_LIMIT ||
          stream.bufferedAmount + text.length > QUEUE_LIMIT
        )
          throw new Error('channel-stream-invalid');
        stream.send(text);
      } else if (type === 'close') {
        streams.get(id)?.terminate();
        streams.delete(id);
      } else throw new Error('channel-message-invalid');
    };
    let operations = Promise.resolve();
    let secured = false;
    let queued = 0,
      queuedBytes = 0;
    socket.on('message', (data, binary) => {
      if (sealed) return;
      try {
        if (binary) return close('invalid-frame');
        lastMessage = Date.now();
        const result = channel.receive(data.toString());
        if (result.reply) socket.send(result.reply);
        if (result.ready) {
          secured = true;
          clearTimeout(deadline);
        }
        if (result.message !== undefined) {
          const size = result.message.length;
          queuedBytes += size;
          if (++queued > 32 || queuedBytes > 16 * 1024 * 1024) return close('invalid-frame');
          const input = record(JSON.parse(result.message));
          operations = operations
            .then(async () => {
              if (!closed && !sealed) {
                const credit = input['credit'];
                if (
                  credit !== undefined &&
                  (!Number.isSafeInteger(credit) || Number(credit) < 1 || Number(credit) >= 2 ** 32)
                )
                  throw new Error('channel-credit-invalid');
                await message(input);
                if (!closed && credit !== undefined) send({ type: 'ack', credit });
              }
            })
            .catch(() => close('invalid-frame'))
            .finally(() => {
              queued--;
              queuedBytes -= size;
            });
        }
      } catch {
        options.log?.('refused');
        if (secured) return close('invalid-frame');
        socket.close(1008, 'channel-handshake-rejected');
        setTimeout(() => close('refused'), 100).unref();
      }
    });
    socket.on('close', () => close('socket-close'));
    socket.on('error', () => close('socket-error'));
  };
  return {
    async upgrade(request: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
      if (
        disposed ||
        request.url !== CONNECT_CHANNEL_PATH ||
        request.headers.authorization ||
        request.headers.cookie ||
        socket.destroyed ||
        (request.headers['sec-websocket-protocol'] !== undefined &&
          request.headers['sec-websocket-protocol'] !== BROWSER_ADMISSION_PROTOCOL) ||
        active.size + upgrading >= 32
      ) {
        socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
        return;
      }
      const slot = admissionSlot(request, socket);
      if (slot === 'full') {
        socket.end(
          'HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n',
        );
        return;
      }
      upgrading++;
      let key: Uint8Array | undefined;
      try {
        key = await options.key();
        if (disposed || socket.destroyed) {
          slot?.release();
          socket.destroy();
          key.fill(0);
          return;
        }
        const identity = key;
        server.handleUpgrade(request, socket, head, (client) =>
          serve(
            client,
            identity,
            slot?.route === 'address'
              ? ADDRESS_ROUTE_SOURCE
              : (request.socket.remoteAddress ?? 'unknown'),
            slot,
            deviceIceRoute(request),
          ),
        );
      } catch {
        slot?.release();
        socket.destroy();
      } finally {
        key?.fill(0);
        upgrading--;
      }
    },
    close(): void {
      disposed = true;
      for (const close of [...active]) close();
      server.close();
    },
  };
}

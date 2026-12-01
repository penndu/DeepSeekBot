import { installedAppVersion } from './app-version';
import { noiseKeyAgreement } from './noise-key-agreement';
import { requireOptionalNativeModule } from 'expo';
import { getRandomBytes } from 'expo-crypto';
import { fetch as expoFetch } from 'expo/fetch';
import type { HostCarrier } from '@botharness/host-protocol/carrier';
import { isLanRoute } from '@botharness/host-protocol/route';
import { localNetworkStatus, openLanSocket } from './native-lan-socket';
import { openDirectChannel, type DirectNative } from './direct-channel';
import { openWebSocket } from './web-socket';

function transportFailure(origin: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    const done = (value: string | undefined) => {
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => {
      request.abort();
      done(undefined);
    }, 8000);
    request.onload = () => done(undefined);
    request.onerror = () => done(request.responseText || undefined);
    request.open('GET', `${origin}/.well-known/botharness-tunnel/transport-check`);
    request.send();
  });
}

const directNative = requireOptionalNativeModule<DirectNative>('LocalComputerVideo');
const directSupported = typeof directNative?.directOffer === 'function';

export function nativeCarrier(): HostCarrier {
  const appVersion = installedAppVersion();
  return {
    ...(appVersion === undefined ? {} : { appVersion }),
    ...(noiseKeyAgreement === undefined ? {} : { keyAgreement: noiseKeyAgreement }),
    randomBytes: () => getRandomBytes(32),
    localNetworkStatus,
    transportFailure,
    ...(directSupported && directNative
      ? {
          openDirect: (signal, iceServers, lifetime) =>
            openDirectChannel({
              native: directNative,
              id: Array.from(getRandomBytes(8), (byte) => byte.toString(16).padStart(2, '0')).join(
                '',
              ),
              signal,
              iceServers,
              lifetime,
            }),
        }
      : {}),
    async request(url, init) {
      if (isLanRoute(new URL(url).origin)) throw new Error('encrypted-channel-required');
      const request = init.redirect === 'error' ? expoFetch : fetch;
      const response = await request(url, {
        method: init.method,
        signal: init.signal,
        credentials: 'omit',
        ...(init.redirect === undefined ? {} : { redirect: init.redirect }),
        headers: {
          ...(typeof init.body === 'string' ? { 'content-type': 'application/json' } : {}),
          ...init.headers,
        },
        ...(init.body === undefined ? {} : { body: init.body }),
      });
      return {
        status: response.status,
        contentType: response.headers.get('content-type') ?? 'application/octet-stream',
        text: () => response.text(),
        bytes: async () => new Uint8Array(await response.arrayBuffer()),
      };
    },
    openSocket(url, events, headers = {}) {
      if (isLanRoute(url.replace(/^ws:/u, 'http:'))) {
        if (Object.keys(headers).length > 0) throw new Error('encrypted-channel-required');
        return openLanSocket(url, events);
      }
      const socket = openWebSocket(url, headers);
      let done = false;
      let errorReason = '';
      const closed = (reason: string): void => {
        if (done) return;
        done = true;
        events.closed(reason);
      };
      socket.onopen = () => events.open();
      socket.onmessage = (event) => events.message(String(event.data));
      socket.onerror = (event) => {
        errorReason = (event as { message?: string }).message || 'socket error';
      };
      socket.onclose = (event) => closed(event.reason || errorReason);
      return {
        get bufferedAmount() {
          return socket.bufferedAmount;
        },
        send: (text) => socket.send(text),
        close: () => socket.close(),
      };
    },
  };
}

import type { NoiseKeyAgreement } from './noise/xk';

export interface HostResponse {
  status: number;
  text(): Promise<string>;
  bytes?(): Promise<Uint8Array>;
  contentType?: string;
}

export interface HostRequest {
  method: 'GET' | 'POST';
  redirect?: 'error';
  body?: string | Blob;
  headers?: Record<string, string>;
  signal: AbortSignal;
}

export interface HostSocketEvents {
  open(): void;
  message(text: string): void;
  closed(reason: string): void;
}

export interface HostSocket {
  readonly bufferedAmount?: number;
  send(text: string): void;
  close(): void;
}

export type LocalNetworkStatus = 'denied' | 'reachable' | 'unreachable' | 'timeout' | 'unknown';

export interface HostCarrier {
  keyAgreement?: NoiseKeyAgreement;
  appVersion?: string;
  randomBytes?(): Uint8Array;
  localNetworkStatus?(origin: string): Promise<LocalNetworkStatus>;
  transportFailure?(origin: string): Promise<string | undefined>;
  openDirect?(
    signal: (offer: string) => Promise<string>,
    iceServers: readonly string[],
    lifetime: AbortSignal,
  ): Promise<((events: HostSocketEvents) => HostSocket) | undefined>;
  custody?(options: { hostId: string; credential: string }): HostCarrier;
  close?(): void;
  request(url: string, init: HostRequest): Promise<HostResponse>;
  openSocket(url: string, events: HostSocketEvents, headers?: Record<string, string>): HostSocket;
}

export type CloseTrigger =
  | 'socket-close'
  | 'socket-error'
  | 'send-failed'
  | 'queue-limit'
  | 'stream-error'
  | 'revoked'
  | 'unpaired'
  | 'idle-timeout'
  | 'handshake-timeout'
  | 'admission-timeout'
  | 'pair-replaced'
  | 'gateway-dispose'
  | 'invalid-frame'
  | 'request-failed'
  | 'refused';
export interface CallChannelDiagnostic {
  channelId: string;
  route: 'connect' | 'lan';
  phase: 'channel-close' | 'abandoned-open-cleanup' | 'hangup-request';
  trigger: CloseTrigger | 'request-cancelled' | 'device-command';
  callId?: string;
}

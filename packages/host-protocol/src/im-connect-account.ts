export type WireImConnectAccount = { id: string; identity: string; name: string } & (
  | { state: 'available' | 'bound-here' }
  | { state: 'bound-elsewhere'; botName: string }
  | { state: 'disconnected'; accountRef: string; botName?: string }
  | { state: 'reconnect-only'; accountRef: string }
);

export type WireImConnectAccountResult =
  | {
      kind: 'accounts';
      platform: string;
      choices: WireImConnectAccount[];
      reuseUnavailable: boolean;
    }
  | { kind: 'accepted' };

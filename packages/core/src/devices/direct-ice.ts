import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DEFAULT_PRIVATE_ICE,
  parseDirectIceConfig,
  PUBLIC_DIRECT_STUN,
  type DirectIceConfig,
} from '@botharness/host-protocol/direct-ice';
import { atomicWriteFile } from '../fs/atomic-write.js';

export type DirectIceRoute = 'connect' | 'quick' | 'named' | 'relay' | 'ingress' | 'direct';

export function directIceForRoute(
  route: DirectIceRoute | undefined,
  setting: DirectIceConfig,
): DirectIceConfig {
  switch (route) {
    case 'connect':
    case 'quick':
    case 'named':
      return { kind: 'enabled', stunServers: PUBLIC_DIRECT_STUN };
    case 'relay':
    case 'ingress':
    case 'direct':
      return setting;
    case undefined:
      return DEFAULT_PRIVATE_ICE;
  }
}

export function createDirectIceSettings(directory: string, onReadError: () => void) {
  const file = join(directory, 'private-peer.json');
  let current = DEFAULT_PRIVATE_ICE;
  try {
    const stored = parseDirectIceConfig(JSON.parse(readFileSync(file, 'utf8')));
    if (!stored) throw new Error('private-peer-config-invalid');
    current = stored;
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) onReadError();
  }
  return {
    get: () => current,
    set(config: DirectIceConfig) {
      mkdirSync(directory, { recursive: true });
      atomicWriteFile(file, JSON.stringify(config) + '\n');
      current = config;
    },
  };
}

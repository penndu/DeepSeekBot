import { existsSync, writeFileSync } from 'node:fs';

import { RESOURCE_CHANGED_EVENT, parseResourceChange } from '../channels/resource-events.js';
import { watchRoster } from './cli-inbox-watch.js';
import { CliLiveError } from './cli-live-error.js';
import { DEVICE_PUBLIC_KEY_BASE64URL, PAIRING_RECEIPT } from '../kernel/cli-options.js';
import { noiseFingerprint } from '@botharness/host-protocol/noise/xk';

export const DEVICES_COMMANDS = [
  {
    command: 'bot-lan',
    description:
      'list nearby Hosts; admit <host-id> <public-key> or revoke <host-id> with --confirm',
  },
  {
    command: 'device-requests',
    description: 'list pending exact-key device requests with copyable approval commands',
  },
  {
    command: 'device-lan',
    description:
      'enable --confirm [--allow-new-port] or disable encrypted LAN access and nearby Host discovery; disable closes LAN sockets. If the saved port is busy, --allow-new-port permits a different port and phones will need a route update.',
  },
  {
    command: 'device-approve-key',
    description:
      'approve --confirm -- <receipt> <device-public-key> after fingerprint comparison (hex or base64url key)',
  },
  {
    command: 'devices',
    description: 'list paired devices with this Host identity and its phone routes',
  },
  {
    command: 'devices-watch',
    description:
      'watch device changes the Host announces for --watch-seconds (1–60); prints the count and the device list before and after',
  },
  {
    command: 'device-offer',
    description:
      'open a pairing offer and write its link only to a new private --out file; prints a receipt',
  },
  {
    command: 'device-offer-status',
    description: 'show whether the offer behind a receipt is pending, redeemed or expired',
  },
  {
    command: 'device-revoke',
    description: 'revoke one paired device and close its open streams (needs --confirm)',
  },
] as const;

const DEVICES = '/api/botharness/devices';
const HEX_PUBLIC_KEY = /^[0-9a-f]{64}$/u;

const absolute = (value: string): boolean =>
  value.startsWith('/') || /^[A-Za-z]:[\\/]/u.test(value);

function decode(bytes: Uint8Array): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof value === 'object' && value !== null && !Array.isArray(value))
      return value as Record<string, unknown>;
  } catch {}
  throw new CliLiveError('host-protocol-error', 'The Host did not return a JSON object.');
}

export function isDevicesCommand(command: string): boolean {
  return DEVICES_COMMANDS.some((entry) => entry.command === command);
}

export async function runDevicesCommand(
  command: string,
  rest: string[],
  values: {
    confirm?: boolean;
    out?: string;
    'route-id'?: string;
    'watch-seconds'?: string;
    'allow-new-port'?: boolean;
  },
  connect: () => Promise<{
    http(path: string, body?: Record<string, unknown>): Promise<{ bytes: Uint8Array }>;
    stream?: (path: string) => Promise<Response>;
  }>,
  write: (path: string, text: string) => void = (path, text) =>
    writeFileSync(path, `${text}\n`, { flag: 'wx', mode: 0o600 }),
  exists: (path: string) => boolean = existsSync,
): Promise<unknown> {
  if (values['allow-new-port'] !== undefined && (command !== 'device-lan' || rest[0] !== 'enable'))
    throw new CliLiveError('usage', '--allow-new-port requires device-lan enable --confirm.');
  if (
    values['route-id'] !== undefined &&
    (command !== 'device-offer' || !['quick', 'custom', 'direct'].includes(values['route-id']))
  )
    throw new CliLiveError('usage', '--route-id quick|custom|direct requires device-offer.');
  if (command === 'bot-lan') {
    const [action, hostId, publicKey] = rest;
    const valid =
      action === 'list'
        ? rest.length === 1
        : action === 'revoke'
          ? rest.length === 2
          : action === 'admit' && rest.length === 3 && /^[a-f0-9]{64}$/u.test(publicKey ?? '');
    if (
      !valid ||
      values.out !== undefined ||
      (action !== 'list' && !/^[a-zA-Z0-9_-]{1,128}$/u.test(hostId ?? ''))
    )
      throw new CliLiveError(
        'usage',
        'bot-lan takes list, admit <host-id> <public-key> --confirm, or revoke <host-id> --confirm.',
      );
    if (action !== 'list' && values.confirm !== true)
      throw new CliLiveError(
        'confirm-required',
        'Compare the Host identity before changing LAN Bot access. Pass --confirm.',
      );
    const host = await connect();
    const response = await host.http(
      `${DEVICES}/lan-bots`,
      action === 'list'
        ? undefined
        : {
            action,
            hostId,
            ...(action === 'admit' ? { publicKey } : {}),
            confirm: true,
          },
    );
    try {
      const parsed: unknown = JSON.parse(new TextDecoder().decode(response.bytes));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch {}
    throw new CliLiveError('host-protocol-error', 'The Host did not return a JSON object.');
  }
  const takes =
    command === 'device-approve-key'
      ? 2
      : command === 'device-offer-status' || command === 'device-revoke' || command === 'device-lan'
        ? 1
        : 0;
  if (rest.length !== takes)
    throw new CliLiveError(
      'usage',
      takes === 0
        ? `${command} takes no arguments.`
        : command === 'device-approve-key'
          ? 'device-approve-key takes --confirm -- <receipt> <public-key>.'
          : `${command} takes exactly one ${command === 'device-revoke' ? '<device-id>' : '<receipt>'}.`,
    );
  if (values.out !== undefined && command !== 'device-offer')
    throw new CliLiveError('usage', '--out requires device-offer.');
  if (command === 'device-lan') {
    if (rest[0] !== 'enable' && rest[0] !== 'disable')
      throw new CliLiveError(
        'usage',
        'device-lan takes enable --confirm [--allow-new-port] or disable.',
      );
    if (rest[0] === 'enable' && values.confirm !== true)
      throw new CliLiveError(
        'confirm-required',
        'LAN access opens an encrypted device entry and advertises this Host nearby. Pass --confirm.',
      );
  }
  if (command === 'device-offer') {
    if (values.out === undefined)
      throw new CliLiveError(
        'out-required',
        'device-offer writes the pairing link only to a file. Pass --out with a new absolute path, or show the QR code from Bot settings → Devices.',
      );
    if (!absolute(values.out))
      throw new CliLiveError('usage', '--out must be an absolute file path.');
    if (exists(values.out))
      throw new CliLiveError(
        'output-exists',
        'The output already exists; choose a new --out path.',
      );
  }
  if (command === 'device-revoke' && values.confirm !== true)
    throw new CliLiveError(
      'confirm-required',
      'device-revoke signs the device out at once and it must pair again. Pass --confirm.',
    );
  if (command === 'device-approve-key') {
    const [receipt, key = ''] = rest;
    const publicKey = DEVICE_PUBLIC_KEY_BASE64URL.test(key)
      ? Buffer.from(key, 'base64url').toString('hex')
      : key;
    if (values.confirm !== true || !HEX_PUBLIC_KEY.test(publicKey))
      throw new CliLiveError(
        'key-confirmation-required',
        'Compare the device fingerprint, then pass --confirm -- <receipt> <public-key>.',
      );
    const host = await connect();
    return decode(
      (await host.http(`${DEVICES}/approve-key`, { receipt, publicKey, confirm: true })).bytes,
    );
  }
  const seconds = Number(values['watch-seconds'] ?? 10);
  if (command === 'devices-watch' && (!Number.isInteger(seconds) || seconds < 1 || seconds > 60))
    throw new CliLiveError('usage', '--watch-seconds must be 1–60.');
  const host = await connect();
  if (command === 'devices-watch') {
    if (!host.stream)
      throw new CliLiveError(
        'host-query-unsupported',
        'This connection cannot watch live device changes.',
      );
    return watchRoster(
      host.stream,
      async () => {
        const snapshot = decode((await host.http(DEVICES)).bytes);
        return { devices: snapshot['devices'], pendingKeys: snapshot['pendingKeys'] ?? [] };
      },
      seconds,
      (frame) =>
        frame.event === RESOURCE_CHANGED_EVENT &&
        parseResourceChange(frame.data)?.resource === 'devices',
      'device',
    );
  }
  if (command === 'devices' || command === 'device-requests') {
    const snapshot = decode(
      (await host.http(command === 'device-requests' ? `${DEVICES}/requests` : DEVICES)).bytes,
    );
    const pending = snapshot['pendingKeys'];
    const pendingKeys = Array.isArray(pending)
      ? pending.map((entry: unknown) => {
          if (
            !entry ||
            typeof entry !== 'object' ||
            !('publicKey' in entry) ||
            typeof entry.publicKey !== 'string' ||
            !HEX_PUBLIC_KEY.test(entry.publicKey)
          )
            return entry;
          return {
            ...entry,
            fingerprint: noiseFingerprint(Buffer.from(entry.publicKey, 'hex')),
            ...(command === 'device-requests' &&
            'approved' in entry &&
            entry.approved === false &&
            'receipt' in entry &&
            typeof entry.receipt === 'string' &&
            PAIRING_RECEIPT.test(entry.receipt)
              ? {
                  approveCommand: `deepseekbot device-approve-key --confirm -- ${entry.receipt} ${entry.publicKey}`,
                }
              : {}),
          };
        })
      : pending;
    if (command === 'device-requests') return { pendingKeys };
    return {
      host: snapshot['host'],
      devices: snapshot['devices'],
      ...(pendingKeys === undefined ? {} : { pendingKeys }),
      routes: snapshot['routes'],
      ...(snapshot['privateRelay'] === undefined ? {} : { privateRelay: snapshot['privateRelay'] }),
      ...(snapshot['direct'] === undefined ? {} : { direct: snapshot['direct'] }),
      ...(snapshot['privateRoutes'] === undefined
        ? {}
        : { privateRoutes: snapshot['privateRoutes'] }),
      ...(snapshot['privateTunnel'] === undefined
        ? {}
        : { privateTunnel: snapshot['privateTunnel'] }),
      ...(snapshot['lan'] === undefined ? {} : { lan: snapshot['lan'] }),
      ...(snapshot['lanBots'] === undefined ? {} : { lanBots: snapshot['lanBots'] }),
    };
  }
  if (command === 'device-lan')
    return decode(
      (
        await host.http(`${DEVICES}/lan`, {
          action: rest[0],
          confirm: values.confirm === true,
          ...(values['allow-new-port'] === true ? { allowNewPort: true } : {}),
        })
      ).bytes,
    );
  if (command === 'device-offer-status')
    return decode((await host.http(`${DEVICES}/offer-status`, { receipt: rest[0] })).bytes);
  if (command === 'device-revoke')
    return decode((await host.http(`${DEVICES}/revoke`, { deviceId: rest[0] })).bytes);
  const view = decode(
    (await host.http(`${DEVICES}/offer`, values['route-id'] ? { routeId: values['route-id'] } : {}))
      .bytes,
  );
  if (typeof view['link'] !== 'string' || typeof view['receipt'] !== 'string')
    throw new CliLiveError(
      'host-protocol-error',
      'The Host returned a pairing offer without a link and receipt; update the Host.',
    );
  const receipt = { receipt: view['receipt'], expiresAt: view['expiresAt'] };
  try {
    write(values.out!, view['link']);
  } catch (error) {
    const exists = error instanceof Error && 'code' in error && error.code === 'EEXIST';
    throw new CliLiveError(
      exists ? 'output-exists' : 'output-unavailable',
      `${
        exists
          ? 'The output already exists; choose a new --out path.'
          : 'Could not write the output file.'
      } Offer ${String(view['receipt'])} was opened but not delivered; it expires at ${String(view['expiresAt'])}.`,
    );
  }
  return {
    ...receipt,
    routes: view['routes'],
    reachable: view['reachable'],
    link: { path: values.out },
  };
}

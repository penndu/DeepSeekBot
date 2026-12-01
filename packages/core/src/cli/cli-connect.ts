export { CONNECT_OPTIONS } from '../kernel/cli-option-spec.js';
import { parseDirectIceConfig } from '@botharness/host-protocol/direct-ice';
import { CliLiveError } from './cli-live-error.js';
export const CONNECT_COMMANDS = [
  {
    command: 'connect-check',
    description:
      'verify account, connector, relay-online state and a fresh pinned public encrypted handshake; return credential-safe diagnostics',
  },
  {
    command: 'private-route',
    description:
      'list, add/replace/start/stop/remove <quick|custom|direct>, or allow-address-sign-in/deny-address-sign-in custom; mutations require --confirm; stop supports --expected-route-revision. Peer connections may stay open after stop; use device-revoke to disconnect a device on every route.',
  },
  {
    command: 'private-connect',
    description:
      'claim a Docker relay: --code-stdin --confirm or --hostname <https-origin> --token-stdin --confirm [--wait]; preview per-device admission: --relay-admission v3; apply: --relay-admission v3 --confirm --revision <revision>',
  },
  {
    command: 'private-peer',
    description:
      'show, set-stun <stun-url...>, clear-stun, or disable self-hosted direct phone peers; mutations require --confirm',
  },
  {
    command: 'private-tunnel-enable',
    description:
      'publish only the encrypted device channel through cloudflared: --quick, or --hostname <name> --token-stdin; --confirm',
  },
  {
    command: 'private-tunnel-disable',
    description:
      'stop the private tunnel and forget its connector token and phone admission (--confirm). Peer connections may stay open; use device-revoke to disconnect a device on every route.',
  },
  {
    command: 'private-ingress-enable',
    description:
      'use your own HTTPS reverse proxy or tunnel: --origin <https-origin> [--lan] --confirm',
  },
  {
    command: 'private-ingress-disable',
    description:
      'stop accepting the custom ingress and forget its phone admission (--confirm). Peer connections may stay open; use device-revoke to disconnect a device on every route.',
  },
  {
    command: 'private-direct-enable',
    description:
      'publish the encrypted device channel directly on TCP 443 [--hostname <name>] --confirm',
  },
  {
    command: 'private-direct-disable',
    description:
      'stop the public direct route and remove its configuration (--confirm). Peer connections may stay open; use device-revoke to disconnect a device on every route.',
  },
  {
    command: 'connect-status',
    description: 'read Tobs Connect state, shared tunnel pool, queue position and the phone routes',
  },
  {
    command: 'connect-enable',
    description: 'run a Tobs Connect tunnel for --hostname with its connector token from stdin',
  },
  {
    command: 'connect-disable',
    description:
      'stop a Connect tunnel set up with connect-enable and forget its token; refused while the Host is signed in, where connect-sign-out stops the account tunnel',
  },
  {
    command: 'connect-sign-in',
    description:
      'sign this Host in to a WorkOS account so the relay provisions its tunnel (--wait)',
  },
  {
    command: 'connect-sign-out',
    description: 'unlink this Host from its account, stop the tunnel and forget the session',
  },
  {
    command: 'connect-account-hosts',
    description: 'list computers linked to the current Connect account',
  },
  {
    command: 'connect-account-revoke',
    description: 'sign out another linked computer by host ID (--confirm)',
  },
] as const;

const DEVICES = '/api/botharness/devices';
export function isConnectCommand(command: string): boolean {
  return CONNECT_COMMANDS.some((entry) => entry.command === command);
}
export async function runConnectCommand(
  command: string,
  rest: string[],
  values: {
    hostname?: string;
    'token-stdin'?: boolean;
    'code-stdin'?: boolean;
    wait?: boolean;
    confirm?: boolean;
    quick?: boolean;
    origin?: string;
    lan?: boolean;
    'expected-route-revision'?: string;
    'relay-admission'?: string;
    revision?: string;
  },
  io: { readStdin?: () => Promise<string>; stderr?: (text: string) => void },
  connect: () => Promise<{
    http(path: string, body?: Record<string, unknown>): Promise<{ bytes: Uint8Array }>;
  }>,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((done) => setTimeout(done, ms)),
): Promise<unknown> {
  if (values['code-stdin'] && command !== 'private-connect')
    throw new CliLiveError('usage', '--code-stdin applies to private-connect.');
  if (command !== 'private-route' && values['expected-route-revision'] !== undefined)
    throw new CliLiveError('usage', '--expected-route-revision applies to private-route stop.');
  if (values.revision !== undefined && values['relay-admission'] === undefined)
    throw new CliLiveError(
      'usage',
      '--revision applies to private-connect --relay-admission v3 --confirm.',
    );
  if (values['relay-admission'] !== undefined) {
    if (
      command !== 'private-connect' ||
      values['relay-admission'] !== 'v3' ||
      values['code-stdin'] ||
      rest.length ||
      values.hostname !== undefined ||
      values['token-stdin'] ||
      values.wait ||
      values.quick ||
      values.origin !== undefined ||
      values.lan ||
      (values.confirm ? !values.revision : values.revision !== undefined)
    )
      throw new CliLiveError(
        'usage',
        'Use private-connect --relay-admission v3 to preview, then add --confirm --revision <revision> to apply.',
      );
    const host = await connect();
    const response = await host.http(`${DEVICES}/private`, {
      action: 'admission-v3',
      ...(values.confirm ? { confirm: true, revision: values.revision } : { confirm: false }),
    });
    return JSON.parse(new TextDecoder().decode(response.bytes)) as unknown;
  }
  if (command === 'private-peer') {
    const [action, ...servers] = rest;
    if (
      values.wait ||
      values.quick ||
      values.lan ||
      values.hostname !== undefined ||
      values.origin !== undefined ||
      values['token-stdin']
    )
      throw new CliLiveError('usage', 'private-peer accepts only an action and --confirm.');
    const path = DEVICES + '/private-peer';
    const decode = (bytes: Uint8Array): unknown => JSON.parse(new TextDecoder().decode(bytes));
    if (action === 'show' && servers.length === 0) {
      const host = await connect();
      return decode((await host.http(path)).bytes);
    }
    const config =
      action === 'set-stun' && servers.length > 0
        ? parseDirectIceConfig({ kind: 'enabled', stunServers: servers })
        : action === 'clear-stun' && servers.length === 0
          ? { kind: 'enabled', stunServers: [] }
          : action === 'disable' && servers.length === 0
            ? { kind: 'disabled' }
            : undefined;
    if (!config)
      throw new CliLiveError(
        'usage',
        'Use private-peer show, set-stun <stun-url...>, clear-stun, or disable.',
      );
    if (!values.confirm)
      throw new CliLiveError('confirm-required', 'Changing private peers requires --confirm.');
    const host = await connect();
    return decode((await host.http(path, { config, confirm: true })).bytes);
  }
  if (command === 'private-route') {
    const [action, routeId] = rest;
    const expectedRevision = values['expected-route-revision'];
    if (
      expectedRevision !== undefined &&
      (action !== 'stop' || !expectedRevision.length || expectedRevision.length > 200)
    )
      throw new CliLiveError('usage', '--expected-route-revision applies to private-route stop.');
    if (action === 'list' && rest.length === 1) {
      const host = await connect();
      const snapshot = JSON.parse(new TextDecoder().decode((await host.http(DEVICES)).bytes)) as {
        privateRoutes?: unknown;
      };
      return { routes: snapshot.privateRoutes ?? [] };
    }
    if (action === 'allow-address-sign-in' || action === 'deny-address-sign-in') {
      if (
        rest.length !== 2 ||
        (routeId !== 'quick' && routeId !== 'custom') ||
        !values.confirm ||
        values.wait ||
        values.quick ||
        values.lan ||
        values.hostname !== undefined ||
        values['token-stdin'] ||
        values.origin !== undefined
      )
        throw new CliLiveError(
          'usage',
          'private-route allow-address-sign-in/deny-address-sign-in requires custom and --confirm.',
        );
      const host = await connect();
      return JSON.parse(
        new TextDecoder().decode(
          (
            await host.http(DEVICES + '/private-tunnel', {
              action: 'address-sign-in',
              routeId,
              enabled: action === 'allow-address-sign-in',
              confirm: true,
            })
          ).bytes,
        ),
      ) as unknown;
    }
    if (
      rest.length !== 2 ||
      (routeId !== 'quick' && routeId !== 'custom' && routeId !== 'direct') ||
      !['add', 'replace', 'start', 'stop', 'remove'].includes(action ?? '') ||
      !values.confirm ||
      values.wait
    )
      throw new CliLiveError(
        'usage',
        'private-route requires list, or add/replace/start/stop/remove <quick|custom|direct> --confirm.',
      );
    const configure = action === 'add' || action === 'replace';
    const named = values.hostname !== undefined || values['token-stdin'] === true;
    if (
      (!configure && (named || values.origin !== undefined || values.lan || values.quick)) ||
      (configure &&
        routeId === 'direct' &&
        (values.origin !== undefined || values.lan || values.quick || values['token-stdin'])) ||
      (configure && routeId === 'quick' && (named || values.origin !== undefined || values.lan)) ||
      (configure &&
        routeId === 'custom' &&
        (values.quick ||
          named === (values.origin !== undefined) ||
          (named && (!values.hostname || !values['token-stdin'] || values.lan))))
    )
      throw new CliLiveError(
        'usage',
        'Custom routes require --origin <https-origin> [--lan], or --hostname <name> --token-stdin.',
      );
    const namedTunnel = named && routeId === 'custom';
    const token = namedTunnel
      ? (await (io.readStdin?.() ?? Promise.resolve(''))).trim()
      : undefined;
    if (namedTunnel && !token)
      throw new CliLiveError('usage', 'Read the Named Tunnel token from stdin.');
    const host = await connect();
    return JSON.parse(
      new TextDecoder().decode(
        (
          await host.http(DEVICES + '/private-tunnel', {
            action,
            routeId,
            confirm: true,
            ...(expectedRevision === undefined ? {} : { expectedRevision }),
            ...(configure
              ? { mode: routeId === 'custom' ? (named ? 'named' : 'ingress') : routeId }
              : {}),
            ...(named ? { hostname: values.hostname, token } : {}),
            ...(values.origin !== undefined
              ? { origin: values.origin, lan: values.lan === true }
              : {}),
          })
        ).bytes,
      ),
    ) as unknown;
  }
  if (command === 'private-direct-enable' || command === 'private-direct-disable') {
    const enable = command === 'private-direct-enable';
    if (
      rest.length ||
      !values.confirm ||
      values.wait ||
      values.quick ||
      values.lan ||
      values.origin !== undefined ||
      values['token-stdin'] ||
      (!enable && values.hostname !== undefined)
    )
      throw new CliLiveError('usage', `${command} requires --confirm.`);
    const host = await connect();
    const response = await host.http(DEVICES + '/private-tunnel', {
      action: enable ? 'add' : 'remove',
      routeId: 'direct',
      confirm: true,
      ...(enable
        ? {
            mode: 'direct',
            ...(values.hostname === undefined ? {} : { hostname: values.hostname }),
          }
        : {}),
    });
    return JSON.parse(new TextDecoder().decode(response.bytes)) as unknown;
  }
  if (command === 'private-ingress-enable' || command === 'private-ingress-disable') {
    const enable = command === 'private-ingress-enable';
    if (
      rest.length ||
      !values.confirm ||
      values.wait ||
      values.quick ||
      values.hostname !== undefined ||
      values['token-stdin'] ||
      (enable ? !values.origin : values.origin !== undefined || values.lan)
    )
      throw new CliLiveError(
        'usage',
        enable
          ? 'private-ingress-enable requires --origin <https-origin> and --confirm; add --lan to accept a proxy on another LAN machine.'
          : 'private-ingress-disable requires --confirm.',
      );
    const host = await connect();
    const response = await host.http(
      DEVICES + '/private-tunnel',
      enable
        ? {
            action: 'enable',
            mode: 'ingress',
            origin: values.origin,
            ...(values.lan ? { lan: true } : {}),
            confirm: true,
          }
        : { action: 'disable', confirm: true },
    );
    return JSON.parse(new TextDecoder().decode(response.bytes)) as unknown;
  }
  if (command === 'private-tunnel-enable' || command === 'private-tunnel-disable') {
    const enable = command === 'private-tunnel-enable';
    const quick = values.quick === true;
    const named = values.hostname !== undefined || values['token-stdin'] === true;
    if (
      rest.length ||
      !values.confirm ||
      values.wait ||
      (enable
        ? quick === named || (named && (!values.hostname || !values['token-stdin']))
        : quick || named)
    )
      throw new CliLiveError(
        'usage',
        enable
          ? 'private-tunnel-enable requires --quick, or --hostname <name> --token-stdin, and --confirm.'
          : 'private-tunnel-disable requires --confirm.',
      );
    let token: string | undefined;
    if (named) {
      token = (await (io.readStdin?.() ?? Promise.resolve(''))).trim();
      if (!token)
        throw new CliLiveError('usage', 'Read the Named Tunnel connector token from stdin.');
    }
    const host = await connect();
    const response = await host.http(DEVICES + '/private-tunnel', {
      action: enable ? 'enable' : 'disable',
      ...(enable ? { mode: quick ? 'quick' : 'named' } : {}),
      ...(named ? { hostname: values.hostname, token } : {}),
      confirm: true,
    });
    return JSON.parse(new TextDecoder().decode(response.bytes)) as unknown;
  }
  if (command === 'private-connect') {
    const codeMode = values['code-stdin'] === true;
    if (
      rest.length ||
      !values.confirm ||
      values.quick ||
      values.lan ||
      values.origin !== undefined ||
      (codeMode
        ? values.hostname !== undefined || values['token-stdin']
        : !values.hostname || !values['token-stdin'])
    )
      throw new CliLiveError(
        'usage',
        'private-connect requires --code-stdin --confirm, or --hostname <https-origin> --token-stdin --confirm for a legacy key.',
      );
    const credential = (await (io.readStdin?.() ?? Promise.resolve(''))).trim();
    if (codeMode ? !credential || credential.length > 512 : !/^[a-f0-9]{64}$/u.test(credential))
      throw new CliLiveError(
        'usage',
        codeMode ? 'Read the connect code from stdin.' : 'Read the initial setup key from stdin.',
      );
    const host = await connect();
    const response = await host.http(DEVICES + '/private', {
      ...(codeMode ? { code: credential } : { origin: values.hostname, bootstrap: credential }),
      confirm: true,
    });
    const claimed = JSON.parse(new TextDecoder().decode(response.bytes)) as {
      ok: boolean;
      status?: { state: string; origin?: string; issue?: string };
    };
    if (!values.wait || !claimed.ok || claimed.status?.state !== 'connecting') return claimed;
    for (let attempt = 0; attempt < 13; attempt++) {
      await sleep(1000);
      const snapshot = JSON.parse(new TextDecoder().decode((await host.http(DEVICES)).bytes)) as {
        privateRelay?: typeof claimed.status;
      };
      const status = snapshot.privateRelay;
      if (status?.state === 'connected' || status?.state === 'error') return { ...claimed, status };
    }
    return claimed;
  }
  const enable = command === 'connect-enable';
  const revoke = command === 'connect-account-revoke';
  if (revoke ? rest.length !== 1 : rest.length !== 0)
    throw new CliLiveError(
      'usage',
      revoke ? `${command} requires one host ID.` : `${command} takes no positional arguments.`,
    );
  if (revoke && !values.confirm)
    throw new CliLiveError('confirm-required', 'Signing out another computer requires --confirm.');
  if (values.wait && command !== 'connect-sign-in')
    throw new CliLiveError('usage', '--wait requires connect-sign-in or private-connect.');
  if (!enable && (values.hostname !== undefined || values['token-stdin']))
    throw new CliLiveError('usage', '--hostname and --token-stdin require connect-enable.');
  let token = '';
  if (enable) {
    if (!values.hostname || !values['token-stdin'])
      throw new CliLiveError('usage', 'connect-enable requires --hostname and --token-stdin.');
    token = (await (io.readStdin?.() ?? Promise.resolve(''))).trim();
    if (token === '') throw new CliLiveError('usage', 'Pipe the connector token through stdin.');
  }
  const host = await connect();
  const decode = (bytes: Uint8Array) => JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  if (command === 'connect-account-hosts')
    return decode((await host.http('/api/botharness/devices/account-hosts')).bytes);
  if (revoke)
    return decode(
      (
        await host.http('/api/botharness/devices/account-hosts/revoke', {
          hostId: rest[0],
          confirm: true,
        })
      ).bytes,
    );
  if (command === 'connect-check')
    return decode((await host.http(`${DEVICES}/connect-health`, {})).bytes);
  if (command === 'connect-status') {
    const snapshot = decode((await host.http(DEVICES)).bytes) as Record<string, unknown>;
    return { connect: snapshot['connect'], routes: snapshot['routes'] };
  }
  if (command === 'connect-sign-in' || command === 'connect-sign-out') {
    const started = decode(
      (
        await host.http(`${DEVICES}/connect`, {
          action: command === 'connect-sign-in' ? 'sign-in' : 'sign-out',
        })
      ).bytes,
    ) as Record<string, unknown>;
    if (!values.wait || started['state'] !== 'signing-in') return started;
    io.stderr?.(
      `Open ${String(started['verificationUri'])} and confirm code ${String(started['userCode'])}\n` +
        'To use a different account, open the link in a private window.\n',
    );
    const deadline = Date.parse(String(started['expiresAt'])) || Date.now() + 300_000;
    for (;;) {
      await sleep(3_000);
      const snapshot = decode((await host.http(DEVICES)).bytes) as {
        connect?: { account?: Record<string, unknown> };
      };
      const account = snapshot.connect?.account;
      if (account?.['state'] !== 'signing-in' || Date.now() > deadline) {
        if (account?.['state'] === 'signed-in' && typeof account['email'] === 'string')
          io.stderr?.(
            `Signed in as ${account['email']}. Not you? Run deepseekbot connect-sign-out.\n`,
          );
        return { connect: snapshot.connect };
      }
    }
  }
  return decode(
    (
      await host.http(
        `${DEVICES}/connect`,
        enable ? { action: 'enable', hostname: values.hostname, token } : { action: 'disable' },
      )
    ).bytes,
  );
}

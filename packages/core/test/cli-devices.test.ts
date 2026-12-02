import { describe, expect, it, vi } from 'vitest';

import { runDevicesCommand } from '../src/cli/cli-devices.js';
import { parseBotCliArgs } from '../src/kernel/cli-options.js';

const reply = (value: unknown) => ({
  bytes: new TextEncoder().encode(JSON.stringify(value)),
});

const LINK = 'deepseekbot://pair?p=c2VjcmV0LW9mZmVy';
const DASH_RECEIPT = '--1234567890';
const DASH_DEVICE_ID = '-e0123456789012345678A';
const HEX_PUBLIC_KEY = `fb${'ff'.repeat(31)}`;
const DASH_PUBLIC_KEY = Buffer.from(HEX_PUBLIC_KEY, 'hex').toString('base64url');

describe('devices CLI', () => {
  it('approves a leading-dash receipt and base64url key with the trailing confirmation flag', async () => {
    const http = vi.fn(async () => reply({ approved: true }));
    const { values, positionals } = parseBotCliArgs([
      'device-approve-key',
      DASH_RECEIPT,
      DASH_PUBLIC_KEY,
      '--confirm',
    ]);
    await expect(
      runDevicesCommand(positionals[0]!, positionals.slice(1), values, async () => ({ http })),
    ).resolves.toEqual({ approved: true });
    expect(http).toHaveBeenCalledWith('/api/botharness/devices/approve-key', {
      receipt: DASH_RECEIPT,
      publicKey: HEX_PUBLIC_KEY,
      confirm: true,
    });
  });

  it.each([
    ['device-offer-status', '-e1234567890', '/api/botharness/devices/offer-status', 'receipt'],
    ['device-revoke', DASH_DEVICE_ID, '/api/botharness/devices/revoke', 'deviceId'],
  ])('passes leading-dash identifiers through %s', async (command, id, path, field) => {
    const args = command === 'device-revoke' ? ['--confirm', command, id] : [command, id];
    const { values, positionals } = parseBotCliArgs(args);
    const http = vi.fn(async () => reply({}));
    await runDevicesCommand(positionals[0]!, positionals.slice(1), values, async () => ({ http }));
    expect(http).toHaveBeenCalledWith(path, { [field]: id });
  });

  it.each([
    ['bot-lan', 'revoke', '--12345678901234'],
    ['connection-host', '--12345678901234', 'revoke-device', DASH_DEVICE_ID],
  ])('preserves leading-dash pairing identifiers for %s', (...args) => {
    const parsed = parseBotCliArgs([...args, '--confirm']);
    expect(parsed.positionals).toEqual(args);
    expect(parsed.values.confirm).toBe(true);
  });

  it.each(['--unknown', '-e'])('rejects unknown option %s for device approval', (option) => {
    expect(() =>
      parseBotCliArgs(['device-approve-key', DASH_RECEIPT, HEX_PUBLIC_KEY, '--confirm', option]),
    ).toThrow(`Unknown option '${option}'`);
  });

  it('treats a known flag as an option until the argument separator', () => {
    const args = ['device-offer-status', '--body-stdin'];
    expect(parseBotCliArgs(args).positionals).toEqual(['device-offer-status']);
    expect(parseBotCliArgs(['device-offer-status', '--', '--body-stdin']).positionals).toEqual(
      args,
    );
  });

  it('round-trips the copyable approval command from device-requests', async () => {
    const pending = {
      receipt: DASH_RECEIPT,
      publicKey: HEX_PUBLIC_KEY,
      name: 'CLI device',
      approved: false,
    };
    const http = vi
      .fn()
      .mockResolvedValueOnce(reply({ pendingKeys: [pending] }))
      .mockResolvedValueOnce(reply({ approved: true }));
    const output = await runDevicesCommand('device-requests', [], {}, async () => ({ http }));
    const approveCommand = `deepseekbot device-approve-key --confirm -- ${DASH_RECEIPT} ${HEX_PUBLIC_KEY}`;
    expect(output).toMatchObject({ pendingKeys: [{ ...pending, approveCommand }] });
    const { pendingKeys } = output as { pendingKeys: Array<{ approveCommand: string }> };
    const { values, positionals } = parseBotCliArgs(
      pendingKeys[0]!.approveCommand.split(' ').slice(1),
    );
    await expect(
      runDevicesCommand(positionals[0]!, positionals.slice(1), values, async () => ({ http })),
    ).resolves.toEqual({ approved: true });
    expect(http).toHaveBeenLastCalledWith('/api/botharness/devices/approve-key', {
      receipt: DASH_RECEIPT,
      publicKey: HEX_PUBLIC_KEY,
      confirm: true,
    });
  });

  it('counts only device changes the Host announces while watching', async () => {
    const http = vi.fn(async () => reply({ devices: [{ id: 'd1' }], pendingKeys: [] }));
    const encoder = new TextEncoder();
    const stream = vi.fn(
      async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(encoder.encode('retry: 1500\n\n'));
              for (const resource of ['devices', 'relationships', 'devices'])
                controller.enqueue(
                  encoder.encode(
                    `event: resource/changed\ndata: {"resource":"${resource}","revision":1}\n\n`,
                  ),
                );
              controller.enqueue(encoder.encode('event: human-attention/changed\ndata: {}\n\n'));
            },
          }),
          { headers: { 'content-type': 'text/event-stream' } },
        ),
    );
    expect(
      await runDevicesCommand('devices-watch', [], { 'watch-seconds': '1' }, async () => ({
        http,
        stream,
      })),
    ).toEqual({
      seconds: 1,
      invalidations: 2,
      initial: { devices: [{ id: 'd1' }], pendingKeys: [] },
      current: { devices: [{ id: 'd1' }], pendingKeys: [] },
    });
    expect(stream).toHaveBeenCalledWith('/api/botharness/stream?scope=roster');
    await expect(
      runDevicesCommand('devices-watch', [], { 'watch-seconds': '61' }, async () => ({ http })),
    ).rejects.toThrow('--watch-seconds');
  });
  it.each(['devices', 'device-requests'])(
    'shows pending full public-key fingerprints through %s',
    async (command) => {
      const pending = {
        receipt: 'r',
        publicKey: 'ab'.repeat(32),
        name: 'CLI device',
        approved: false,
      };
      const http = async () => reply({ pendingKeys: [pending] });
      expect(await runDevicesCommand(command, [], {}, async () => ({ http }))).toMatchObject({
        pendingKeys: [
          {
            ...pending,
            fingerprint:
              '9a2d b2e2 3f15 04cd 0566 0655 3ac0 49c5 e718 e8f9 ce92 3387 6df1 a7a1 821a f885',
          },
        ],
      });
    },
  );
  it('requires confirmation before opening LAN and uses the same Host management route to disable it', async () => {
    const http = vi.fn(async () => reply({ state: 'listening' }));
    await expect(
      runDevicesCommand('device-lan', ['enable'], {}, async () => ({ http })),
    ).rejects.toThrow('confirm');
    expect(http).not.toHaveBeenCalled();
    expect(
      await runDevicesCommand('device-lan', ['enable'], { confirm: true }, async () => ({ http })),
    ).toEqual({ state: 'listening' });
    expect(http.mock.calls[0]).toEqual([
      '/api/botharness/devices/lan',
      { action: 'enable', confirm: true },
    ]);
    await runDevicesCommand('device-lan', ['disable'], {}, async () => ({ http }));
    expect(http.mock.calls[1]).toEqual([
      '/api/botharness/devices/lan',
      { action: 'disable', confirm: false },
    ]);
  });
  it('sends the permission to change ports only on a confirmed LAN enable', async () => {
    const http = vi.fn(async () => reply({ state: 'listening', port: 4004 }));
    const connect = async () => ({ http });
    await expect(
      runDevicesCommand('device-lan', ['enable'], { 'allow-new-port': true }, connect),
    ).rejects.toMatchObject({ code: 'confirm-required' });
    await expect(
      runDevicesCommand(
        'device-lan',
        ['disable'],
        { 'allow-new-port': true, confirm: true },
        connect,
      ),
    ).rejects.toMatchObject({ code: 'usage' });
    expect(http).not.toHaveBeenCalled();
    await expect(
      runDevicesCommand(
        'device-lan',
        ['enable'],
        { 'allow-new-port': true, confirm: true },
        connect,
      ),
    ).resolves.toEqual({ state: 'listening', port: 4004 });
    expect(http).toHaveBeenCalledExactlyOnceWith('/api/botharness/devices/lan', {
      action: 'enable',
      confirm: true,
      allowNewPort: true,
    });
  });
  it('requires explicit confirmation and sends the exact key with its offer receipt', async () => {
    const http = vi.fn(async () => reply({ approved: true }));
    const key = 'ab'.repeat(32);
    await expect(
      runDevicesCommand('device-approve-key', ['receipt', key], {}, async () => ({ http })),
    ).rejects.toThrow('confirm');
    expect(http).not.toHaveBeenCalled();
    expect(
      await runDevicesCommand(
        'device-approve-key',
        ['receipt', key],
        { confirm: true },
        async () => ({ http }),
      ),
    ).toEqual({ approved: true });
    expect(http.mock.calls[0]).toEqual([
      '/api/botharness/devices/approve-key',
      { receipt: 'receipt', publicKey: key, confirm: true },
    ]);
  });

  it('lists devices with the Host identity and routes, without Connect state', async () => {
    const http = vi.fn(async () =>
      reply({
        host: { id: 'h', name: 'studio' },
        devices: [{ id: 'd', name: 'Pixel', pairedAt: '2026-10-21T00:00:00.000Z' }],
        routes: { tailscale: 'running', routes: [] },
        connect: { state: 'off' },
        privateRelay: { state: 'connected', origin: 'https://relay.example.com' },
      }),
    );
    expect(await runDevicesCommand('devices', [], {}, async () => ({ http }))).toEqual({
      host: { id: 'h', name: 'studio' },
      devices: [{ id: 'd', name: 'Pixel', pairedAt: '2026-10-21T00:00:00.000Z' }],
      routes: { tailscale: 'running', routes: [] },
      privateRelay: { state: 'connected', origin: 'https://relay.example.com' },
    });
    expect(http.mock.calls[0]).toEqual(['/api/botharness/devices']);
  });

  it('writes the pairing link only to the --out file and prints a receipt', async () => {
    const http = vi.fn(async () =>
      reply({
        link: LINK,
        qr: { size: 25, path: 'M0 0h1v1h-1z' },
        expiresAt: '2026-10-21T00:10:00.000Z',
        receipt: 'r3ceipt',
        routes: ['https://studio.tail1.ts.net'],
        reachable: true,
      }),
    );
    const write = vi.fn();
    const result = await runDevicesCommand(
      'device-offer',
      [],
      { out: '/private/offer.txt' },
      async () => ({ http }),
      write,
      () => false,
    );
    expect(result).toEqual({
      receipt: 'r3ceipt',
      expiresAt: '2026-10-21T00:10:00.000Z',
      routes: ['https://studio.tail1.ts.net'],
      reachable: true,
      link: { path: '/private/offer.txt' },
    });
    expect(JSON.stringify(result)).not.toContain(LINK);
    expect(write).toHaveBeenCalledWith('/private/offer.txt', LINK);
    expect(http.mock.calls[0]).toEqual(['/api/botharness/devices/offer', {}]);
  });

  it('reports the receipt, never the link, when the --out file already exists', async () => {
    const http = vi.fn(async () =>
      reply({
        link: LINK,
        expiresAt: '2026-10-21T00:10:00.000Z',
        receipt: 'r3ceipt',
      }),
    );
    const error = (await runDevicesCommand(
      'device-offer',
      [],
      { out: '/private/offer.txt' },
      async () => ({ http }),
      () => {
        throw Object.assign(new Error('exists'), { code: 'EEXIST' });
      },
      () => false,
    ).catch((caught: unknown) => caught)) as { code: string; message: string };
    expect(error).toMatchObject({ code: 'output-exists' });
    expect(error.message).toContain('r3ceipt');
    expect(error.message).not.toContain(LINK);
  });

  it('reads offer status and revokes by id through the Devices routes', async () => {
    const http = vi.fn(async (path: string) =>
      reply(
        path.endsWith('/offer-status')
          ? { receipt: 'r3ceipt', state: 'redeemed', deviceId: 'd' }
          : {
              revoked: true,
              closedStreams: 1,
              device: { id: 'd', name: 'Pixel' },
            },
      ),
    );
    expect(
      await runDevicesCommand('device-offer-status', ['r3ceipt'], {}, async () => ({ http })),
    ).toEqual({ receipt: 'r3ceipt', state: 'redeemed', deviceId: 'd' });
    expect(
      await runDevicesCommand('device-revoke', ['d'], { confirm: true }, async () => ({ http })),
    ).toEqual({
      revoked: true,
      closedStreams: 1,
      device: { id: 'd', name: 'Pixel' },
    });
    expect(http.mock.calls).toEqual([
      ['/api/botharness/devices/offer-status', { receipt: 'r3ceipt' }],
      ['/api/botharness/devices/revoke', { deviceId: 'd' }],
    ]);
  });

  it('refuses an offer without a link and receipt and never writes the file', async () => {
    const write = vi.fn();
    for (const value of [{ link: LINK, expiresAt: '2026-10-21T00:10:00.000Z' }, []])
      await expect(
        runDevicesCommand(
          'device-offer',
          [],
          { out: '/private/offer.txt' },
          async () => ({ http: async () => reply(value) }),
          write,
          () => false,
        ),
      ).rejects.toMatchObject({ code: 'host-protocol-error' });
    expect(write).not.toHaveBeenCalled();
  });

  it('refuses an existing --out file before opening an offer', async () => {
    const connect = vi.fn();
    await expect(
      runDevicesCommand(
        'device-offer',
        [],
        { out: '/private/offer.txt' },
        connect,
        vi.fn(),
        () => true,
      ),
    ).rejects.toMatchObject({ code: 'output-exists' });
    expect(connect).not.toHaveBeenCalled();
  });

  it('refuses incomplete input before connecting', async () => {
    const connect = vi.fn();
    for (const [command, rest, values, code] of [
      ['devices', ['x'], {}, 'usage'],
      ['devices', [], { out: '/private/offer.txt' }, 'usage'],
      ['device-offer', [], {}, 'out-required'],
      ['device-offer', [], { out: 'offer.txt' }, 'usage'],
      ['device-offer-status', [], {}, 'usage'],
      ['device-revoke', ['d'], {}, 'confirm-required'],
      ['device-revoke', [], { confirm: true }, 'usage'],
    ] as const)
      await expect(runDevicesCommand(command, [...rest], values, connect)).rejects.toMatchObject({
        code,
      });
    expect(connect).not.toHaveBeenCalled();
  });
});

it('creates a selected-route invitation without printing its link', async () => {
  const http = vi.fn(async () =>
    reply({
      link: LINK,
      receipt: 'private-route-receipt',
      routes: ['https://private.example.com'],
    }),
  );
  const write = vi.fn();
  const result = await runDevicesCommand(
    'device-offer',
    [],
    { out: '/tmp/private-offer.txt', 'route-id': 'custom' },
    async () => ({ http }),
    write,
    () => false,
  );
  expect(http).toHaveBeenCalledWith('/api/botharness/devices/offer', { routeId: 'custom' });
  expect(write).toHaveBeenCalledWith('/tmp/private-offer.txt', LINK);
  expect(JSON.stringify(result)).not.toContain(LINK);
});

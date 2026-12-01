import { describe, expect, it } from 'vitest';
import { probeConfinement } from '../src/execution/linux-confinement.js';

describe('confinement probe', () => {
  it.each(['darwin', 'win32'] as const)(
    'leaves confinement unavailable on %s',
    async (platform) => {
      await expect(
        probeConfinement(() => {
          throw new Error('Linux runner must not be called');
        }, platform),
      ).resolves.toEqual({
        enforcement: 'unavailable',
        filesystem: false,
        network: false,
        missing: ['linux'],
      });
    },
  );

  it('checks the private network and keeps full status without ip', async () => {
    const paths: string[] = [];
    const status = await probeConfinement(async ([command, ...args]) => {
      const script = args[1] ?? '';
      if (command === '/bin/sh' && script.startsWith('PATH=')) paths.push(script);
      if (script.endsWith('command -v ip')) return { status: 1, output: '' };
      return { status: 0, output: 'routed' };
    }, 'linux');
    expect(paths.map((script) => script.split(' ').at(-1))).toEqual([
      'unshare',
      'slirp4netns',
      'nft',
    ]);
    expect(paths.every((script) => script.includes('/usr/sbin:/sbin'))).toBe(true);
    expect(status).toEqual({ enforcement: 'full', filesystem: true, network: true, missing: [] });
  });

  it('distinguishes a missing tool from a timeout', async () => {
    for (const missing of [
      { status: 127, output: '' },
      { status: null, output: '', error: 'ENOENT' },
    ])
      await expect(
        probeConfinement(
          async (argv) => (argv.includes('bwrap') ? missing : { status: 1, output: '' }),
          'linux',
        ),
      ).resolves.toEqual({
        enforcement: 'unavailable',
        filesystem: false,
        network: false,
        missing: ['bwrap'],
      });
    await expect(
      probeConfinement(async () => ({ status: null, output: '' }), 'linux'),
    ).resolves.toMatchObject({ probeFailed: true });
  });
});

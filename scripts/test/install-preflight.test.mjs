import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { installPreflight } from '../../packages/deepseekbot/src/install-preflight.mjs';

it.each([
  ['@xmanrui/dsh-im', { dependencies: { '@xmanrui/dsh-im': '5.10.0' } }],
  ['@botharness/im-provider', { dsh: { profile: { bundles: ['@botharness/im-provider'] } } }],
])('refuses %s before touching an existing Profile', (name, manifest) => {
  const home = mkdtempSync(join(tmpdir(), 'tobs-install-preflight-'));
  try {
    const profile = join(home, 'profiles', 'web');
    mkdirSync(profile, { recursive: true });
    const path = join(profile, 'package.json');
    const original = JSON.stringify(manifest);
    writeFileSync(path, original);
    expect(installPreflight(['--profile', 'web'], { DSH_HOME: home })).toMatchObject({
      error: { code: 'standalone-im-provider-conflict', profile: 'web', package: name },
    });
    expect(readFileSync(path, 'utf8')).toBe(original);
    expect(installPreflight(['--profile', 'separate', '--home', home], {})).toEqual({
      ok: true,
      profile: 'separate',
    });
    writeFileSync(path, '[]');
    expect(installPreflight(['--profile', 'web', '--home', home], {})).toMatchObject({
      error: { code: 'profile-unreadable' },
    });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { expect, it } from 'vitest';

import { confinedArgv } from '../src/execution/linux-confinement.js';
import { SECRET_ENV_PATTERN, secretEnvNames } from '../src/execution/shell-reach.js';

it.skipIf(process.platform !== 'linux')('forwards only names outside the secret pattern', () => {
  const root = mkdtempSync(join(homedir(), '.cache', 'bh-launch-property-'));
  try {
    writeFileSync(
      join(root, 'bwrap'),
      '#!/bin/sh\nIFS= read -r line && test "$line" = "synthetic stdin" || exit 42\nprintf "%s\\0" "${LC_ALL-__UNSET__}"\n/usr/bin/env -0 | /usr/bin/cut -z -d= -f1\n',
      {
        mode: 0o700,
      },
    );
    const [command = '', ...args] = confinedArgv(
      {
        readable: [],
        writable: [],
        hidden: [],
        tools: [],
        home: root,
        env: { unset: [], set: {}, secretPattern: SECRET_ENV_PATTERN },
        network: 'filtered',
      },
      'read-only',
      ['/bin/true'],
      false,
    );
    const suffix = fc.stringMatching(/^[a-zA-Z0-9]{1,12}$/u);
    const name = fc
      .tuple(fc.constantFrom('USER_', 'dsh_', 'BH_ToKeN_', 'BH_API_KEY_', 'BH_COOKIE_'), suffix)
      .map(([prefix, tail]) => prefix + tail);
    const value = fc.string().map((sample) => `${sample}\nDSH_MULTILINE=synthetic`);
    const locale = fc.constantFrom(undefined, 'C', 'tr_TR.UTF-8', 'zh_CN.utf8');
    fc.assert(
      fc.property(fc.dictionary(name, value), locale, (generated, lcAll) => {
        const env: Record<string, string> = { ...generated, PATH: `${root}:/usr/bin:/bin` };
        if (lcAll !== undefined) env['LC_ALL'] = lcAll;
        const result = spawnSync(command, args, {
          encoding: 'utf8',
          env,
          input: 'synthetic stdin\n',
          timeout: 3_000,
          shell: false,
          windowsHide: true,
        });
        expect(result.status, result.stderr).toBe(0);
        const [seenLocale = '', ...rest] = result.stdout.split('\0');
        expect(seenLocale).toBe(lcAll ?? '__UNSET__');
        const seen = rest.filter(Boolean);
        const secrets = secretEnvNames(generated);
        expect(seen.filter((entry) => Object.hasOwn(generated, entry)).sort()).toEqual(
          Object.keys(generated)
            .filter((entry) => !secrets.includes(entry))
            .sort(),
        );
      }),
      { numRuns: 30 },
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

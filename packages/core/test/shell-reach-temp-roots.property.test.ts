import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { bwrapArgs } from '../src/execution/linux-confinement.js';
import { shellReach } from '../src/execution/shell-reach.js';
import { within } from '../src/workspaces/space-paths.js';

describe.each(['/home/owner', '/var/tmp'])('Shell reach with TMPDIR under %s', (base) => {
  it('masks temp roots and restores only the authorized folders', () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.nat(), { minLength: 1, maxLength: 12 }), (ids) => {
        const temp = `${base}/staging`;
        const mask = base === '/var/tmp' ? '/var/tmp' : '/home';
        const grants = ids.map((id) => `${temp}/workspace-${id}`);
        const ungranted = `${temp}/ungranted`;
        const home = `${temp}/member-home`;
        const plan = shellReach(
          { readable: grants, writable: grants, home, protected: [] },
          {
            env: {},
            execPath: '/usr/bin/node',
            homedir: '/home/owner',
            tmpdir: '/opt/staging-link',
            exists: () => true,
            realpath: (path) => (path === '/opt/staging-link' ? temp : path),
            isSymlink: () => false,
            isExecutable: () => false,
            links: () => [],
            readlink: () => '',
          },
        );

        expect(plan.hidden).toContain(mask);
        expect(plan.hidden).toContain('/var/tmp');
        expect(plan.env.set['TMPDIR']).toBe('/tmp');

        const args = bwrapArgs(plan, 'workspace-write');
        for (const grant of grants) {
          expect(args.indexOf(grant)).toBeGreaterThan(args.indexOf(mask));
          expect(args[args.indexOf(grant) - 1]).toBe('--bind');
        }
        expect(plan.hidden.some((root) => within(root, ungranted))).toBe(true);
        expect(args).not.toContain(ungranted);
        expect(plan.tools).toEqual([]);
      }),
    );
  });
});

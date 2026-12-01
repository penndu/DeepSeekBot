import fc from 'fast-check';
import { expect, it } from 'vitest';
import { bwrapArgs } from '../src/execution/linux-confinement.js';
import { shellReach, type ShellReachHost } from '../src/execution/shell-reach.js';
import { within } from '../src/workspaces/space-paths.js';

const host: ShellReachHost = {
  env: {},
  execPath: '/usr/bin/node',
  homedir: '/home/owner',
  exists: () => true,
  realpath: (path) => path,
  isSymlink: () => false,
  isExecutable: () => false,
  links: () => [],
  readlink: () => '',
};

it('binds Owner-granted roots after masks and keeps other private roots hidden', () => {
  fc.assert(
    fc.property(fc.nat(), fc.constantFrom('child', 'equal', 'ancestor', 'none'), (id, relation) => {
      const root = `/data/${id}`;
      const folder = `${root}/private`;
      const ungranted = `/archive/${id}`;
      const grant = {
        child: `${folder}/allowed`,
        equal: folder,
        ancestor: root,
        none: `${root}/public`,
      }[relation];
      const request = { readable: [grant], writable: [grant], home: '/work/member-home' };
      const plan = shellReach(
        { ...request, protected: [], privateFolders: [folder, ungranted] },
        host,
      );
      const args = bwrapArgs(plan, 'workspace-write');
      const lastBind = args.lastIndexOf(grant) - 2;

      expect(args[lastBind]).toBe('--bind');
      expect(lastBind).toBeGreaterThan(args.lastIndexOf('--tmpfs'));
      expect(plan.hidden.some((mask) => within(mask, ungranted))).toBe(true);
      expect(
        [...plan.tools, ...plan.readable, plan.home].some((bind) => within(bind, ungranted)),
      ).toBe(false);
      if (relation === 'none' || relation === 'child') expect(plan.hidden).toContain(folder);
    }),
  );
});

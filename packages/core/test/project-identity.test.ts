import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import {
  createSessionProjects,
  parseRemoteUrls,
  remoteRepositoryPath,
  resolveSessionProject,
} from '../src/workspaces/project-identity.js';

function git(cwd: string, ...args: string[]) {
  execFileSync(
    'git',
    [
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@example.com',
      '-c',
      'init.defaultBranch=main',
      ...args,
    ],
    {
      cwd,
      stdio: 'ignore',
      windowsHide: true,
      env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' },
    },
  );
}

function repo(base: string, name: string, remote?: string) {
  const root = join(base, name);
  mkdirSync(root);
  git(root, 'init', '-q');
  if (remote !== undefined) git(root, 'remote', 'add', 'origin', remote);
  git(root, 'commit', '-q', '--allow-empty', '-m', 'init');
  return root;
}

it('gives every worktree and sub-folder of one repository the same project', async () => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'project-identity-')));
  const main = repo(base, 'shop', 'git@github.com:Acme/Shop.git');
  mkdirSync(join(main, 'web'));
  const sibling = join(base, 'shop-wt-login');
  git(main, 'worktree', 'add', '-q', '-b', 'login', sibling);
  const inner = join(main, '.claude', 'worktrees', 'fix');
  git(main, 'worktree', 'add', '-q', '-b', 'fix', inner);

  const project = { key: 'remote:github.com/acme/shop', name: 'Shop', root: main };
  expect(await resolveSessionProject(main)).toEqual(project);
  expect(await resolveSessionProject(join(main, 'web'))).toEqual(project);
  expect(await resolveSessionProject(sibling)).toEqual({ ...project, worktree: 'shop-wt-login' });
  expect(await resolveSessionProject(inner)).toEqual({ ...project, worktree: 'fix' });
});

it('groups worktrees of a repository without a remote by its git folder, and skips plain folders', async () => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'project-identity-')));
  const main = repo(base, 'notes');
  const other = repo(base, 'notes-copy');
  const worktree = join(base, 'notes-draft');
  git(main, 'worktree', 'add', '-q', '-b', 'draft', worktree);
  const plain = join(base, 'plain');
  mkdirSync(plain);

  const own = await resolveSessionProject(main);
  expect(own).toMatchObject({ name: 'notes', root: main });
  expect(own?.key).toMatch(/^git:[0-9a-f]{24}$/u);
  expect(await resolveSessionProject(worktree)).toEqual({ ...own, worktree: 'notes-draft' });
  expect((await resolveSessionProject(other))?.key).not.toBe(own?.key);
  expect(await resolveSessionProject(plain)).toBeUndefined();
  expect(await resolveSessionProject('relative/path')).toBeUndefined();
});

it('names a repository from its primary remote and ignores local remotes', () => {
  expect(remoteRepositoryPath('https://me:token@GitHub.com/Acme/Shop.git/')).toBe(
    'github.com/Acme/Shop',
  );
  expect(remoteRepositoryPath('ssh://git@gitlab.example.com:2222/team/sub/app.git')).toBe(
    'gitlab.example.com/team/sub/app',
  );
  expect(remoteRepositoryPath('git@github.com:Acme/Shop.git')).toBe('github.com/Acme/Shop');
  expect(remoteRepositoryPath('file:///srv/shop.git')).toBeUndefined();
  expect(remoteRepositoryPath('/srv/shop.git')).toBeUndefined();
  expect(remoteRepositoryPath('../shop')).toBeUndefined();
  expect(
    parseRemoteUrls(
      '[core]\n\turl = nope\n[remote "origin"]\n\turl = git@github.com:me/shop.git\n[remote "upstream"]\n\turl = "https://github.com/Acme/Shop"\n',
    ),
  ).toEqual(
    new Map([
      ['origin', 'git@github.com:me/shop.git'],
      ['upstream', 'https://github.com/Acme/Shop'],
    ]),
  );
});

it('prefers upstream over origin so a fork groups with its parent', async () => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'project-identity-')));
  const fork = repo(base, 'my-shop', 'git@github.com:me/shop.git');
  git(fork, 'remote', 'add', 'upstream', 'https://github.com/Acme/Shop.git');
  expect(await resolveSessionProject(fork)).toMatchObject({
    key: 'remote:github.com/acme/shop',
    name: 'Shop',
  });
});

it('caches each folder and looks a missing project up again after a minute', async () => {
  let time = 0;
  const find = vi.fn(async (cwd: string) =>
    cwd === '/repo' ? { key: 'remote:x/y/z', name: 'z', root: '/repo' } : undefined,
  );
  const projects = createSessionProjects({ now: () => time, find });
  expect(await projects.resolve(['/repo', '/plain', '/repo'])).toEqual(
    new Map([['/repo', { key: 'remote:x/y/z', name: 'z', root: '/repo' }]]),
  );
  expect(find).toHaveBeenCalledTimes(2);
  time = 30_000;
  await projects.resolve(['/repo', '/plain']);
  expect(find).toHaveBeenCalledTimes(2);
  time = 61_000;
  await projects.resolve(['/repo', '/plain']);
  expect(find).toHaveBeenCalledTimes(3);
});

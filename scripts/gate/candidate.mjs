import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';

export const GATE_AUTHOR = { name: 'BotHarness Gate', email: 'gate@botharness.invalid' };

function git(repo, args, env = {}) {
  return execFileSync('git', ['-c', 'commit.gpgSign=false', ...args], {
    cwd: repo,
    encoding: 'utf8',
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  }).trim();
}

export function tokenAuthEnv(token) {
  if (!token) return {};
  const basic = Buffer.from(`x-access-token:${token}`).toString('base64');
  return {
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'http.https://github.com/.extraHeader',
    GIT_CONFIG_VALUE_0: `Authorization: Basic ${basic}`,
    GIT_TERMINAL_PROMPT: '0',
  };
}

export function fetchPullRequest(repo, pr, { remote = 'origin', base = 'main', token } = {}) {
  git(
    repo,
    [
      'fetch',
      '--no-tags',
      '--quiet',
      remote,
      `+refs/pull/${pr}/head:refs/gate/pr/${pr}`,
      `+refs/heads/${base}:refs/gate/${base}`,
    ],
    tokenAuthEnv(token),
  );
  return {
    head: git(repo, ['rev-parse', `refs/gate/pr/${pr}`]),
    base: git(repo, ['rev-parse', `refs/gate/${base}`]),
  };
}

export function candidateMessage(pr) {
  return `Merge pull request #${pr} through the Merge Gate`;
}

export function makeCandidate(repo, { base, head, pr, date }) {
  let tree;
  try {
    tree = git(repo, ['merge-tree', '--write-tree', '--no-messages', base, head]).split('\n')[0];
  } catch (error) {
    if (error.status === 1) return { conflict: true };
    throw error;
  }
  const identity = {
    GIT_AUTHOR_NAME: GATE_AUTHOR.name,
    GIT_AUTHOR_EMAIL: GATE_AUTHOR.email,
    GIT_AUTHOR_DATE: date,
    GIT_COMMITTER_NAME: GATE_AUTHOR.name,
    GIT_COMMITTER_EMAIL: GATE_AUTHOR.email,
    GIT_COMMITTER_DATE: date,
  };
  const sha = git(
    repo,
    ['commit-tree', tree, '-p', base, '-p', head, '-m', candidateMessage(pr)],
    identity,
  );
  return { conflict: false, sha, tree };
}

export function addWorktree(repo, sha, dir) {
  git(repo, ['worktree', 'add', '--detach', '--quiet', dir, sha]);
}

export function worktreeGitMounts(dir) {
  return [
    { path: git(dir, ['rev-parse', '--path-format=absolute', '--git-common-dir']), readOnly: true },
    { path: git(dir, ['rev-parse', '--absolute-git-dir']), readOnly: false },
  ];
}

export function removeWorktree(repo, dir) {
  git(repo, ['worktree', 'remove', '--force', dir]);
}

export function revParse(repo, ref) {
  return git(repo, ['rev-parse', ref]);
}

export function fetchBranch(repo, { remote = 'origin', branch = 'main', token } = {}) {
  git(
    repo,
    ['fetch', '--no-tags', '--quiet', remote, `+refs/heads/${branch}:refs/gate/${branch}`],
    tokenAuthEnv(token),
  );
  return git(repo, ['rev-parse', `refs/gate/${branch}`]);
}

export function isAncestor(repo, ancestor, descendant) {
  try {
    git(repo, ['merge-base', '--is-ancestor', ancestor, descendant]);
    return true;
  } catch (error) {
    if (error.status === 1) return false;
    throw error;
  }
}

export function changedPaths(repo, base, head) {
  return treePaths(repo, git(repo, ['merge-base', base, head]), head);
}

export function treePaths(repo, from, to) {
  const lines = git(repo, ['diff', '--name-status', '-M', '-z', from, to]).split('\0');
  const paths = new Set();
  for (let index = 0; index < lines.length;) {
    const status = lines[index++];
    if (!status) continue;
    const count = /^[RC]/.test(status) ? 2 : 1;
    for (let step = 0; step < count; step += 1) paths.add(lines[index++]);
  }
  return [...paths].sort();
}

export function discardWorktree(repo, dir) {
  try {
    removeWorktree(repo, dir);
  } catch {
    rmSync(dir, { recursive: true, force: true });
    pruneWorktrees(repo);
  }
}

export function pruneWorktrees(repo) {
  git(repo, ['worktree', 'prune']);
}

import { createHash } from 'node:crypto';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';

import type { HostSessionProject } from '@botharness/host-protocol/host-sessions';

const MAX_DEPTH = 64;
const GIT_FILE_MAX_BYTES = 4096;
const CONFIG_MAX_BYTES = 256 * 1024;

interface Checkout {
  path: string;
  commonDir: string;
}

async function readSmall(path: string, max: number): Promise<string | undefined> {
  const info = await lstat(path).catch(() => undefined);
  if (info === undefined || !info.isFile() || info.size > max) return undefined;
  return readFile(path, 'utf8').catch(() => undefined);
}

async function findCheckout(cwd: string): Promise<Checkout | undefined> {
  let path = await realpath(cwd).catch(() => undefined);
  for (let depth = 0; path !== undefined && depth < MAX_DEPTH; depth += 1) {
    const dotGit = join(path, '.git');
    const info = await lstat(dotGit).catch(() => undefined);
    if (info?.isDirectory()) return { path, commonDir: dotGit };
    if (info?.isFile()) {
      const pointer = /^gitdir:\s*(.+?)\s*$/mu.exec(
        (await readSmall(dotGit, GIT_FILE_MAX_BYTES)) ?? '',
      )?.[1];
      if (pointer === undefined) return undefined;
      const gitDir = resolve(path, pointer);
      const common = (await readSmall(join(gitDir, 'commondir'), GIT_FILE_MAX_BYTES))?.trim();
      const commonDir = common ? resolve(gitDir, common) : gitDir;
      return { path, commonDir: (await realpath(commonDir).catch(() => undefined)) ?? commonDir };
    }
    const parent = dirname(path);
    if (parent === path) return undefined;
    path = parent;
  }
  return undefined;
}

export function parseRemoteUrls(config: string): Map<string, string> {
  const remotes = new Map<string, string>();
  let remote: string | undefined;
  for (const raw of config.split(/\r?\n/u)) {
    const line = raw.trim();
    const section = /^\[\s*([^\s\]"]+)(?:\s+"((?:[^"\\]|\\.)*)")?\s*\]/u.exec(line);
    if (section !== null) {
      remote = section[1]!.toLowerCase() === 'remote' ? section[2] : undefined;
      continue;
    }
    if (remote === undefined || remotes.has(remote)) continue;
    const url = /^url\s*=\s*(.+)$/iu
      .exec(line)?.[1]
      ?.replace(/^"(.*)"$/u, '$1')
      .trim();
    if (url) remotes.set(remote, url);
  }
  return remotes;
}

function isLocalUrl(url: string): boolean {
  if (/^file:/iu.test(url)) return true;
  if (/^[a-z][a-z\d+.-]*:\/\//iu.test(url)) return false;
  if (/^[a-z]:[\\/]/iu.test(url)) return true;
  const colon = url.indexOf(':');
  const slash = url.search(/[\\/]/u);
  return colon === -1 || (slash !== -1 && slash < colon);
}

export function remoteRepositoryPath(url: string): string | undefined {
  if (isLocalUrl(url)) return undefined;
  const scheme = /^[a-z][a-z\d+.-]*:\/\/(?:[^@/]*@)?([^/:]+)(?::\d+)?\/(.+)$/iu.exec(url);
  const scp = scheme === null ? /^(?:[^@/:]*@)?([^/:]+):(.+)$/u.exec(url) : null;
  const [, host, path] = scheme ?? scp ?? [];
  const repo = path
    ?.replace(/\/+$/u, '')
    .replace(/\.git$/iu, '')
    .replace(/^\/+/u, '');
  return host && repo ? `${host.toLowerCase()}/${repo}` : undefined;
}

function primaryRemote(remotes: ReadonlyMap<string, string>): string | undefined {
  const usable = [...remotes].filter(([, url]) => remoteRepositoryPath(url) !== undefined);
  const pick =
    usable.find(([name]) => name === 'upstream') ??
    usable.find(([name]) => name === 'origin') ??
    usable.sort(([a], [b]) => a.localeCompare(b))[0];
  return pick === undefined ? undefined : remoteRepositoryPath(pick[1]);
}

export async function resolveSessionProject(cwd: string): Promise<HostSessionProject | undefined> {
  if (!isAbsolute(cwd)) return undefined;
  const checkout = await findCheckout(cwd);
  if (checkout === undefined) return undefined;
  const { commonDir } = checkout;
  const root = basename(commonDir) === '.git' ? dirname(commonDir) : checkout.path;
  const remote = primaryRemote(
    parseRemoteUrls((await readSmall(join(commonDir, 'config'), CONFIG_MAX_BYTES)) ?? ''),
  );
  const name = remote?.split('/').pop() ?? basename(root).replace(/\.git$/iu, '');
  return {
    key:
      remote === undefined
        ? `git:${createHash('sha256').update(commonDir).digest('hex').slice(0, 24)}`
        : `remote:${remote.toLowerCase()}`,
    name: name || basename(root),
    root,
    ...(checkout.path === root ? {} : { worktree: basename(checkout.path) }),
  };
}

const POSITIVE_TTL = 15 * 60_000;
const NEGATIVE_TTL = 60_000;
const CACHE_CAPACITY = 1024;

export interface SessionProjects {
  resolve(paths: readonly string[]): Promise<Map<string, HostSessionProject>>;
  known(path: string): { project?: HostSessionProject } | undefined;
}

interface CacheEntry {
  at: number;
  project: Promise<HostSessionProject | undefined>;
  settled?: { project?: HostSessionProject };
}

export function createSessionProjects(
  options: {
    now?: () => number;
    find?: (cwd: string) => Promise<HostSessionProject | undefined>;
  } = {},
): SessionProjects {
  const now = options.now ?? Date.now;
  const find = options.find ?? resolveSessionProject;
  const cache = new Map<string, CacheEntry>();
  const lookup = (path: string) => {
    const time = now();
    const hit = cache.get(path);
    if (hit !== undefined) {
      cache.delete(path);
      cache.set(path, hit);
      return hit;
    }
    const entry: CacheEntry = { at: time, project: find(path).catch(() => undefined) };
    void entry.project.then((project) => {
      entry.settled = project === undefined ? {} : { project };
    });
    if (cache.size >= CACHE_CAPACITY) cache.delete(cache.keys().next().value as string);
    cache.set(path, entry);
    return entry;
  };
  return {
    async resolve(paths) {
      const projects = new Map<string, HostSessionProject>();
      await Promise.all(
        [...new Set(paths)].map(async (path) => {
          let entry = lookup(path);
          let project = await entry.project;
          if (now() - entry.at >= (project === undefined ? NEGATIVE_TTL : POSITIVE_TTL)) {
            cache.delete(path);
            entry = lookup(path);
            project = await entry.project;
          }
          if (project !== undefined) projects.set(path, project);
        }),
      );
      return projects;
    },
    known: (path) => cache.get(path)?.settled,
  };
}

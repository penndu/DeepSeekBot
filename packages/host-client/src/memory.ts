import { HostAnswerInvalid, record, text, type HostCall } from './host-answer';
import { MethodRefused } from './client-errors';

export interface MemoryAcceptedCommit {
  botSlug: string;
  sha: string;
  parentSha: string | null;
  actorKind: 'agent' | 'human' | 'system';
  actorId: string;
  causeKind: 'source-event' | 'human-edit' | 'repository-init';
  causeId: string;
  validationResult: string;
  acceptedAt: string;
}

export interface MemoryVersionName {
  tag: string;
  name: string;
}

export type MemoryGitCommitStatus = 'accepted' | 'pending' | 'needs-repair';

export interface MemoryGitCommit {
  sha: string;
  parents: string[];
  subject: string;
  authoredAt: string;
  branches: string[];
  versions?: MemoryVersionName[];
  status: MemoryGitCommitStatus;
}

export interface MemoryGitGraph {
  head: string;
  currentBranch: string | null;
  branches: string[];
  dirty: boolean;
  commits: MemoryGitCommit[];
  hasMore: boolean;
}

export type MemoryPreviewStatus = 'ready' | 'missing' | 'unsupported' | 'too-large' | 'stale';

export interface MemoryImage {
  mime?: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp' | 'image/svg+xml';
  source: string;
  status: MemoryPreviewStatus;
  revision?: string;
  size?: number;
  width?: number;
  height?: number;
}

export interface MemoryImageComparison {
  before?: MemoryImage;
  after?: MemoryImage;
}

export interface MemoryMarkdown {
  source: string;
  status: MemoryPreviewStatus;
  revision?: string;
  body: string;
}

export interface MemoryMarkdownComparison {
  before?: MemoryMarkdown;
  after?: MemoryMarkdown;
}

export interface MemoryGitCommitDiff {
  sha: string;
  subject?: string;
  files: {
    path: string;
    status: string;
    images?: MemoryImageComparison;
    markdown?: MemoryMarkdownComparison;
    truncated?: true;
  }[];
  fileCount?: number;
  diff: string;
  truncated?: true;
}

export function memoryFileDownloadPath(
  slug: string,
  path: string,
  slice?: { offset: number; length: number; size: number },
): string {
  const value = (text: string) => encodeURIComponent(text).replaceAll('%2F', '/');
  const range =
    slice === undefined ? '' : `&offset=${slice.offset}&length=${slice.length}&size=${slice.size}`;
  return `/api/botharness/memory/file?slug=${value(slug)}&path=${value(path)}${range}`;
}

export const MEMORY_FILE_SLICE_BYTES = 256 * 1024;

export async function readMemoryFile(
  client: {
    api(
      path: string,
      init: { response: 'bytes'; timeoutMs?: number },
    ): Promise<{ status: number; body: unknown }>;
  },
  slug: string,
  path: string,
  size: number,
  timeoutMs?: number,
): Promise<Uint8Array> {
  const file = new Uint8Array(size);
  for (let offset = 0; offset < size || offset === 0;) {
    const length = MEMORY_FILE_SLICE_BYTES;
    const answer = await client.api(memoryFileDownloadPath(slug, path, { offset, length, size }), {
      response: 'bytes',
      ...(timeoutMs === undefined ? {} : { timeoutMs }),
    });
    if (answer.status === 409) throw new Error('memory-file-changed');
    if (!(answer.body instanceof Uint8Array)) throw new Error('memory-file-download-failed');
    const bytes = answer.body;
    if (offset === 0 && bytes.length === size) return bytes;
    if (bytes.length !== Math.min(length, size - offset) || bytes.length === 0)
      throw new Error('memory-file-download-failed');
    file.set(bytes, offset);
    offset += bytes.length;
  }
  return file;
}

export const MEMORY_READ_MAX_BYTES = 256 * 1024;

export interface MemoryStandingUsage {
  path: string;
  role: 'soul' | 'coreMemory';
  chars: number;
  limit: number;
}

export interface MemorySnapshot {
  head: string | null;
  files: string[];
  provisional: boolean;
  observing?: true;
  standing: MemoryStandingUsage[];
}

export interface MemoryFile {
  path: string;
  body: string;
  head: string;
  binary?: boolean;
  image?: MemoryImage;
  markdown?: MemoryMarkdown;
  size?: number;
  truncated?: true;
}

const ACTORS = ['agent', 'human', 'system'] as const;
const CAUSES = ['source-event', 'human-edit', 'repository-init'] as const;
const STATUSES = ['accepted', 'pending', 'needs-repair'] as const;

function oneOf<T extends string>(options: readonly T[], value: unknown): value is T {
  return (options as readonly unknown[]).includes(value);
}

function texts(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(text);
}

export function parseVersionNames(value: unknown): MemoryVersionName[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const version = record(item);
    return text(version?.['tag']) && text(version['name'])
      ? [{ tag: version['tag'], name: version['name'] }]
      : [];
  });
}

export function parseMemoryCommit(value: unknown): MemoryAcceptedCommit {
  const row = record(value);
  if (
    !text(row?.['botSlug']) ||
    !text(row['sha']) ||
    !(row['parentSha'] === null || text(row['parentSha'])) ||
    !oneOf(ACTORS, row['actorKind']) ||
    !text(row['actorId']) ||
    !oneOf(CAUSES, row['causeKind']) ||
    !text(row['causeId']) ||
    !text(row['validationResult']) ||
    !text(row['acceptedAt'])
  )
    throw new HostAnswerInvalid('The computer returned an unreadable Memory commit.');
  return {
    botSlug: row['botSlug'],
    sha: row['sha'],
    parentSha: row['parentSha'],
    actorKind: row['actorKind'],
    actorId: row['actorId'],
    causeKind: row['causeKind'],
    causeId: row['causeId'],
    validationResult: row['validationResult'],
    acceptedAt: row['acceptedAt'],
  };
}

export function parseStandingUsage(value: unknown): MemoryStandingUsage[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry): MemoryStandingUsage[] => {
    const row = record(entry);
    if (
      !text(row?.['path']) ||
      (row['role'] !== 'soul' && row['role'] !== 'coreMemory') ||
      typeof row['chars'] !== 'number' ||
      typeof row['limit'] !== 'number' ||
      !Number.isSafeInteger(row['chars']) ||
      row['chars'] < 0 ||
      !Number.isSafeInteger(row['limit']) ||
      row['limit'] < 1
    )
      return [];
    return [
      {
        path: row['path'],
        role: row['role'],
        chars: row['chars'],
        limit: row['limit'],
      },
    ];
  });
}

export async function loadMemorySnapshot(
  host: HostCall,
  channelId: string,
): Promise<MemorySnapshot> {
  const snapshot = record(record(await host.call('memorySnapshot', { channelId }))?.['snapshot']);
  if (
    snapshot === undefined ||
    !(snapshot['head'] === null || text(snapshot['head'])) ||
    !texts(snapshot['files']) ||
    typeof snapshot['provisional'] !== 'boolean'
  )
    throw new HostAnswerInvalid('memorySnapshot returned an unreadable snapshot.');
  return {
    head: snapshot['head'],
    files: snapshot['files'],
    provisional: snapshot['provisional'],
    ...(snapshot['observing'] === true ? { observing: true } : {}),
    standing: parseStandingUsage(snapshot['standing']),
  };
}

export async function loadMemoryFile(
  host: HostCall,
  channelId: string,
  path: string,
  maxBytes = MEMORY_READ_MAX_BYTES,
): Promise<MemoryFile | undefined> {
  const answer = record(
    await host.call('memoryFile', { channelId, path, maxBytes }).catch((error: unknown) => {
      if (error instanceof MethodRefused && error.code === 'gateway/arguments-invalid')
        return host.call('memoryFile', { channelId, path });
      throw error;
    }),
  );
  if (answer?.['file'] === undefined) return undefined;
  const file = record(answer['file']);
  if (
    !text(file?.['path']) ||
    !text(file['body']) ||
    !text(file['head']) ||
    (file['binary'] !== undefined && typeof file['binary'] !== 'boolean') ||
    (file['size'] !== undefined && !Number.isSafeInteger(file['size'])) ||
    (file['truncated'] !== undefined && file['truncated'] !== true)
  )
    throw new HostAnswerInvalid('memoryFile returned an unreadable file.');
  const read = file as unknown as MemoryFile;
  return read.markdown !== undefined && read.markdown.body === '' && read.body !== ''
    ? { ...read, markdown: { ...read.markdown, body: read.body } }
    : read;
}

function gitCommit(value: unknown): MemoryGitCommit {
  const commit = record(value);
  if (
    !text(commit?.['sha']) ||
    !texts(commit['parents']) ||
    !text(commit['subject']) ||
    !text(commit['authoredAt']) ||
    !texts(commit['branches']) ||
    !oneOf(STATUSES, commit['status'])
  )
    throw new HostAnswerInvalid('memoryGitGraph returned an unreadable commit.');
  return {
    sha: commit['sha'],
    parents: commit['parents'],
    subject: commit['subject'],
    authoredAt: commit['authoredAt'],
    branches: commit['branches'],
    versions: parseVersionNames(commit['versions']),
    status: commit['status'],
  };
}

export async function loadMemoryGitGraph(
  host: HostCall,
  channelId: string,
  offset: number,
  path?: string,
): Promise<MemoryGitGraph> {
  const graph = record(
    await host.call('memoryGitGraph', {
      channelId,
      offset,
      ...(path === undefined ? {} : { path }),
    }),
  );
  if (
    !text(graph?.['head']) ||
    !(graph['currentBranch'] === null || text(graph['currentBranch'])) ||
    !texts(graph['branches']) ||
    typeof graph['dirty'] !== 'boolean' ||
    typeof graph['hasMore'] !== 'boolean' ||
    !Array.isArray(graph['commits'])
  )
    throw new HostAnswerInvalid('memoryGitGraph returned an unreadable history.');
  return {
    head: graph['head'],
    currentBranch: graph['currentBranch'],
    branches: graph['branches'],
    dirty: graph['dirty'],
    commits: graph['commits'].map(gitCommit),
    hasMore: graph['hasMore'],
  };
}

export async function loadMemoryGitCommitDiff(
  host: HostCall,
  channelId: string,
  sha: string,
  read: { path?: string } = {},
): Promise<MemoryGitCommitDiff> {
  const answer = record(
    await host.call('memoryGitCommitDiff', {
      channelId,
      sha,
      ...(read.path === undefined ? {} : { path: read.path }),
    }),
  );
  if (
    answer?.['sha'] !== sha ||
    !text(answer['diff']) ||
    (answer['subject'] !== undefined && !text(answer['subject'])) ||
    (answer['truncated'] !== undefined && answer['truncated'] !== true) ||
    (answer['fileCount'] !== undefined && !Number.isSafeInteger(answer['fileCount'])) ||
    !Array.isArray(answer['files']) ||
    !answer['files'].every((value) => {
      const file = record(value);
      return (
        text(file?.['path']) &&
        text(file['status']) &&
        (file['truncated'] === undefined || file['truncated'] === true)
      );
    })
  )
    throw new HostAnswerInvalid('memoryGitCommitDiff returned an unreadable change.');
  return answer as unknown as MemoryGitCommitDiff;
}

export async function saveMemoryFile(
  host: HostCall,
  input: {
    channelId: string;
    path: string;
    body: string;
    expectedHead: string;
    editId: string;
  },
): Promise<MemoryAcceptedCommit> {
  return parseMemoryCommit(record(await host.call('memorySave', { ...input }))?.['commit']);
}

export type MemoryFolderEntry =
  | { kind: 'folder'; name: string; path: string; count: number }
  | { kind: 'file'; name: string; path: string };

export interface MemoryFolderPage {
  head: string | null;
  folder: string;
  entries: MemoryFolderEntry[];
  total: number;
  nextCursor?: string;
  provisional: boolean;
  standing?: MemoryStandingUsage[];
}

export const MEMORY_FOLDER_PAGE_SIZE = 120;

function parseFolderEntry(value: unknown): MemoryFolderEntry | undefined {
  const row = record(value);
  if (row === undefined || !text(row['name']) || !text(row['path'])) return undefined;
  if (row['kind'] === 'file') return { kind: 'file', name: row['name'], path: row['path'] };
  if (row['kind'] === 'folder' && typeof row['count'] === 'number')
    return { kind: 'folder', name: row['name'], path: row['path'], count: row['count'] };
  return undefined;
}

function lacksMethod(error: unknown): boolean {
  const failure = error as { status?: unknown; code?: unknown } | undefined;
  return failure?.status === 404 || failure?.code === 'gateway/method-not-found';
}

export function memoryFolderFromFiles(
  snapshot: Pick<MemorySnapshot, 'head' | 'files' | 'provisional' | 'standing'>,
  folder: string,
): MemoryFolderPage {
  const prefix = folder === '' ? '' : `${folder}/`;
  const folders = new Map<string, Set<string>>();
  const files: MemoryFolderEntry[] = [];
  for (const file of snapshot.files) {
    if (!file.startsWith(prefix)) continue;
    const rest = file.slice(prefix.length);
    const slash = rest.indexOf('/');
    if (slash === -1) files.push({ kind: 'file', name: rest, path: file });
    else {
      const name = rest.slice(0, slash);
      const below = rest.slice(slash + 1);
      const child = below.slice(0, below.indexOf('/') === -1 ? undefined : below.indexOf('/'));
      const set = folders.get(name) ?? new Set<string>();
      set.add(child);
      folders.set(name, set);
    }
  }
  const byName = (a: MemoryFolderEntry, b: MemoryFolderEntry) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  const entries = [...folders]
    .map(([name, children]): MemoryFolderEntry => ({
      kind: 'folder',
      name,
      path: `${prefix}${name}`,
      count: children.size,
    }))
    .sort(byName)
    .concat(files.sort(byName));
  return {
    head: snapshot.head,
    folder,
    entries,
    total: entries.length,
    provisional: snapshot.provisional,
    ...(folder === '' ? { standing: snapshot.standing } : {}),
  };
}

export async function loadMemoryFolder(
  host: HostCall,
  channelId: string,
  input: { folder?: string; cursor?: string; limit?: number } = {},
): Promise<MemoryFolderPage> {
  const folder = input.folder ?? '';
  let answer: unknown;
  try {
    answer = await host.call('memoryFolder', {
      channelId,
      folder,
      limit: input.limit ?? MEMORY_FOLDER_PAGE_SIZE,
      ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
    });
  } catch (error) {
    if (!lacksMethod(error)) throw error;
    return memoryFolderFromFiles(await loadMemorySnapshot(host, channelId), folder);
  }
  const page = record(record(answer)?.['page']);
  if (
    page === undefined ||
    !(page['head'] === null || text(page['head'])) ||
    !text(page['folder']) ||
    !Array.isArray(page['entries']) ||
    typeof page['total'] !== 'number' ||
    typeof page['provisional'] !== 'boolean' ||
    !(page['nextCursor'] === undefined || text(page['nextCursor']))
  )
    throw new HostAnswerInvalid('memoryFolder returned an unreadable page.');
  const entries = page['entries'].flatMap((entry) => {
    const parsed = parseFolderEntry(entry);
    return parsed === undefined ? [] : [parsed];
  });
  return {
    head: page['head'],
    folder: page['folder'],
    entries,
    total: page['total'],
    ...(page['nextCursor'] === undefined ? {} : { nextCursor: page['nextCursor'] }),
    provisional: page['provisional'],
    ...(page['standing'] === undefined ? {} : { standing: parseStandingUsage(page['standing']) }),
  };
}

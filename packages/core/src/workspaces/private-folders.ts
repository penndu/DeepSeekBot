import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { realpathSync, statSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import { dirname, isAbsolute, parse } from 'node:path';
import { z } from 'zod';

import { OperationalDatabaseError, type OperationalDatabaseModulePort } from '../database/owner.js';
import type { HumanContext } from '../humans/context.js';
import { WorkspaceGrantError } from './grants.js';
import { canonicalPath, sameDirectory, withinFilesystem } from './space-paths.js';

const folderSchema = z.object({ path: z.string(), realPath: z.string() });
export interface PrivateFolderConflictDetails {
  path: string;
  botSlug?: string;
  sessionId?: string;
}
export interface PrivateFoldersResult {
  folders: (z.infer<typeof folderSchema> & {
    conflict?: { code: string; message: string; details?: PrivateFolderConflictDetails };
  })[];
  isolation: 'linux-member-shell' | 'not-isolated';
}

function existingDirectory(path: string): string | undefined {
  try {
    const realPath = realpathSync.native(path);
    return statSync(realPath).isDirectory() ? realPath : undefined;
  } catch {
    return undefined;
  }
}

function runtimePath(path: string): string {
  try {
    return canonicalPath(path);
  } catch {
    return path;
  }
}

function overlaps(left: string, right: string): boolean {
  return withinFilesystem(left, right) || withinFilesystem(right, left);
}

function readFolders(db: DatabaseSync): PrivateFoldersResult['folders'] {
  return folderSchema
    .array()
    .parse(
      db
        .prepare(
          'SELECT display_path AS path, real_path AS realPath FROM workspace_private_folders ORDER BY real_path',
        )
        .all(),
    );
}

const systemRoots = [
  '/usr',
  '/bin',
  '/sbin',
  '/lib',
  '/lib64',
  '/etc',
  '/dev',
  '/proc',
  '/sys',
  '/run',
];

type BrokerAuthority = {
  humanId: string;
  reviewed: boolean;
  guard(): void;
};

export class PrivateFolders {
  #broker = new Map<string, BrokerAuthority>();
  #invocation = new AsyncLocalStorage<BrokerAuthority>();

  async withBrokerTicket<T>(
    authority: BrokerAuthority,
    run: (ticket: string) => Promise<T>,
  ): Promise<T> {
    const ticket = randomUUID();
    this.#broker.set(ticket, authority);
    try {
      return await run(ticket);
    } finally {
      this.#broker.delete(ticket);
    }
  }

  invokeBroker<T>(human: HumanContext, ticket: string, run: () => T): T {
    this.requireOwner(human);
    const authority = this.#broker.get(ticket);
    if (!authority || authority.humanId !== human.humanId)
      throw new WorkspaceGrantError(
        'private-folder-approval-required',
        'The Workspace command authorization is unavailable.',
      );
    authority.guard();
    return this.#invocation.run(authority, run);
  }

  private requireBrokerApproval(): void {
    const broker = this.#invocation.getStore();
    if (!broker) return;
    broker.guard();
    if (!broker.reviewed)
      throw new WorkspaceGrantError(
        'private-folder-approval-required',
        'This Workspace overlaps a private folder. The Host Owner must approve the command.',
      );
  }

  constructor(
    private readonly db: OperationalDatabaseModulePort,
    private readonly isOwner: (human: HumanContext) => boolean,
    private readonly dshHome: string,
    private readonly sessionRoots: () => readonly { sessionId: string; cwd: string }[],
    private readonly filesystemIsolated: () => boolean,
    private readonly toolPaths: () => readonly string[],
    private readonly isMemberBot: (slug: string) => boolean,
  ) {}

  isDirectOwner(human: HumanContext): boolean {
    return human.caller !== 'bot' && this.isOwner(human) && !this.#invocation.getStore();
  }

  private ownerDetails(
    details: PrivateFolderConflictDetails,
  ): PrivateFolderConflictDetails | undefined {
    return this.#invocation.getStore() ? undefined : details;
  }

  requireOwner(human: HumanContext): void {
    if (human.caller === 'bot' || !this.isOwner(human))
      throw new WorkspaceGrantError(
        'private-folder-owner-required',
        'Only the Host Owner can manage private folders.',
      );
  }

  private result(folders: PrivateFoldersResult['folders']): PrivateFoldersResult {
    return {
      folders,
      isolation:
        process.platform === 'linux' && this.filesystemIsolated()
          ? 'linux-member-shell'
          : 'not-isolated',
    };
  }

  list(human: HumanContext): PrivateFoldersResult {
    this.requireOwner(human);
    if (this.#invocation.getStore())
      throw new WorkspaceGrantError(
        'private-folder-owner-required',
        'Only the Host Owner can list private folders.',
      );
    const folders = this.db.read(readFolders);
    if (folders.length === 0) return this.result(folders);
    const conflictFor = this.runtimeConflicts();
    return this.result(
      folders.map((folder) => {
        const path = existingDirectory(folder.realPath);
        const conflict = path === undefined ? undefined : conflictFor(path);
        return conflict
          ? {
              ...folder,
              conflict: {
                code: conflict.code,
                message: conflict.message,
                ...(conflict.details ? { details: conflict.details } : {}),
              },
            }
          : folder;
      }),
    );
  }

  add(human: HumanContext, path: string): PrivateFoldersResult {
    this.requireOwner(human);
    this.requireBrokerApproval();
    const realPath = isAbsolute(path) ? existingDirectory(path) : undefined;
    if (realPath === undefined)
      throw new WorkspaceGrantError(
        'private-folder-not-directory',
        'Choose an existing directory using its absolute path.',
      );
    try {
      const folders = this.db.transaction(
        (db) => {
          const folders = readFolders(db);
          for (const folder of folders) {
            const current = existingDirectory(folder.realPath) ?? folder.realPath;
            if (sameDirectory(current, realPath)) return folders;
            if (overlaps(current, realPath))
              throw new WorkspaceGrantError(
                'private-folder-overlap',
                'That directory overlaps a private folder already on the list.',
                this.ownerDetails({ path: folder.path }),
              );
          }
          this.assertRuntimePath(realPath);
          const grants = db
            .prepare(
              'SELECT workspace_path AS path, bot_slug AS slug FROM workspace_grants WHERE revoked_at IS NULL ORDER BY created_at DESC, id',
            )
            .all();
          const granted = grants.find(
            (row): row is { path: string; slug: string } =>
              typeof row['slug'] === 'string' &&
              this.isMemberBot(row['slug']) &&
              typeof row['path'] === 'string' &&
              overlaps(realPath, canonicalPath(row['path'])),
          );
          if (granted)
            throw new WorkspaceGrantError(
              'private-folder-granted',
              'That directory overlaps an active Workspace Grant.',
              this.ownerDetails({ path: granted.path, botSlug: granted.slug }),
            );
          const session = this.sessionRoots().find(
            ({ cwd }) => isAbsolute(cwd) && overlaps(realPath, canonicalPath(cwd)),
          );
          if (session)
            throw new WorkspaceGrantError(
              'private-folder-session-root',
              'That directory overlaps a Session root.',
              this.ownerDetails({ path: session.cwd, sessionId: session.sessionId }),
            );
          db.prepare('INSERT INTO workspace_private_folders VALUES (?, ?)').run(realPath, path);
          return readFolders(db);
        },
        ['private-folders'],
      );
      return this.result(folders);
    } catch (error) {
      if (error instanceof OperationalDatabaseError && error.cause instanceof WorkspaceGrantError)
        throw error.cause;
      throw error;
    }
  }

  remove(human: HumanContext, path: string): PrivateFoldersResult {
    this.requireOwner(human);
    this.requireBrokerApproval();
    const folders = this.db.transaction(
      (db) => {
        const result = readFolders(db);
        const entry = result.find((folder) => folder.path === path || folder.realPath === path);
        if (!entry) return result;
        db.prepare('DELETE FROM workspace_private_folders WHERE real_path = ?').run(entry.realPath);
        return readFolders(db);
      },
      ['private-folders'],
    );
    return this.result(folders);
  }

  paths(): string[] {
    return this.db.read(readFolders).flatMap(({ realPath }) => {
      const current = existingDirectory(realPath);
      return current === undefined ? [] : [current];
    });
  }

  isConfinedBot(slug: string): boolean {
    return process.platform === 'linux' && this.filesystemIsolated() && this.isMemberBot(slug);
  }

  grantOverrides(slug: string, path: string, human: HumanContext): boolean {
    if (!this.isDirectOwner(human) || !this.isConfinedBot(slug)) return false;
    const folders = this.paths();
    if (folders.length === 0) return false;
    try {
      const target = canonicalPath(path);
      return folders.some((folder) => overlaps(folder, target));
    } catch {
      return false;
    }
  }

  assertWorkspace(path: string, human?: HumanContext): boolean {
    const folders = this.paths();
    if (folders.length === 0 || !folders.some((folder) => overlaps(folder, canonicalPath(path))))
      return false;
    if (!human || human.caller === 'bot' || !this.isOwner(human))
      throw new WorkspaceGrantError(
        'private-folder-owner-required',
        'This Workspace overlaps a private folder. Only the Host Owner can authorize it.',
      );
    this.requireBrokerApproval();
    return true;
  }

  planPaths(): string[] {
    const paths = this.paths();
    if (paths.length === 0) return paths;
    const conflictFor = this.runtimeConflicts();
    return paths.filter((path) => conflictFor(path) === undefined);
  }

  assertRuntimePath(path: string): void {
    const conflict = this.runtimeConflicts()(path);
    if (conflict) throw conflict;
    const tool = this.toolPaths().find((entry) => overlaps(path, canonicalPath(entry)));
    if (tool !== undefined)
      throw new WorkspaceGrantError(
        'private-folder-tool',
        'That directory overlaps a tool path needed by member Shells.',
        this.ownerDetails({ path: canonicalPath(tool) }),
      );
  }

  private runtimeConflicts(): (path: string) => WorkspaceGrantError | undefined {
    const dshHome = runtimePath(this.dshHome);
    const platformRoots =
      process.platform === 'win32'
        ? [process.env['SystemRoot'], process.env['ProgramFiles'], process.env['ProgramData']]
        : process.platform === 'darwin'
          ? [...systemRoots, '/System', '/Library', '/Applications']
          : systemRoots;
    const runtimeRoots = platformRoots.flatMap((root) =>
      root === undefined ? [] : [root, runtimePath(root)],
    );
    const systemDirectories =
      process.platform === 'win32'
        ? []
        : ['/home', '/root', '/mnt', '/media', '/srv', '/tmp', '/var', '/boot'].map(runtimePath);
    const nodeRoots = [process.execPath, runtimePath(process.execPath)].flatMap((executable) => {
      const root = dirname(dirname(executable));
      return [root, runtimePath(root)];
    });
    return (path) => {
      if (overlaps(path, dshHome))
        return new WorkspaceGrantError(
          'private-folder-host-data',
          'That directory overlaps the DSH home.',
          this.ownerDetails({ path: dshHome }),
        );
      const systemRoot =
        path === parse(path).root
          ? path
          : (runtimeRoots.find((root) => overlaps(path, root)) ??
            systemDirectories.find((root) => sameDirectory(path, root)));
      if (systemRoot !== undefined)
        return new WorkspaceGrantError(
          'private-folder-system',
          'That directory overlaps a system directory.',
          this.ownerDetails({ path: systemRoot }),
        );
      const nodeRoot = nodeRoots.find((root) => overlaps(path, root));
      if (nodeRoot !== undefined)
        return new WorkspaceGrantError(
          'private-folder-node',
          'That directory overlaps the running Node installation.',
          this.ownerDetails({ path: nodeRoot }),
        );
      return undefined;
    };
  }
}

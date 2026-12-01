import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { realpathSync, statSync } from 'node:fs';
import type { OperationalDatabaseModulePort } from '../database/owner.js';

import type { HumanContext } from '../humans/context.js';

export interface WorkspaceGrant {
  overridesPrivateFolder?: true;
  id: string;
  botSlug: string;
  workspaceId: string;
  workspacePath: string;
  workspaceTitle: string;
  createdAt: string;
  revokedAt?: string;
  orchestratorWrite?: boolean;
  writeRevision?: number;
}

export interface AssignmentPermissionSnapshot {
  grantId: string;
  workspaceId: string;
  primaryCwd: string;
  mode: 'workspace-write' | 'danger-full-access';
  approval: 'ask' | 'never';
  presetRevision: number;
}

export interface DshWorkspace {
  id: string;
  path: string;
  title: string;
  status(): Promise<'ok' | 'missing-dir'>;
}
export interface DshWorkspaceLookup {
  get(id: string): DshWorkspace | undefined;
  list(): DshWorkspace[];
  readonly archivedSessionIds?: readonly string[];
}
export class WorkspaceGrantError extends Error {
  constructor(
    readonly code:
      | 'unknown-workspace'
      | 'unavailable-workspace'
      | 'invalid-grant'
      | 'grant-foreign-space'
      | 'grant-protected-path'
      | 'grant-outside-audience'
      | 'private-folder-owner-required'
      | 'private-folder-approval-required'
      | 'private-folder-not-directory'
      | 'private-folder-overlap'
      | 'private-folder-host-data'
      | 'private-folder-system'
      | 'private-folder-node'
      | 'private-folder-tool'
      | 'private-folder-granted'
      | 'private-folder-session-root',
    message: string,
    readonly details?: { path: string; spaceId?: string; botSlug?: string; sessionId?: string },
  ) {
    super(message);
    this.name = 'WorkspaceGrantError';
  }
}
export interface WorkspaceGrantStore {
  assertWorkspace?(path: string, human?: HumanContext): boolean;
  isConfinedBot?(slug: string): boolean;
  validateTree?(botSlug: string, path: string): void;
  validatePath?(botSlug: string, path: string, grant?: boolean): void;
  list(botSlug: string): WorkspaceGrant[];
  create(
    botSlug: string,
    workspaceId: string,
    confirmation?: {
      validate(): void;
      onCreated(): void;
    },
    human?: HumanContext,
  ): Promise<WorkspaceGrant>;
  revoke(botSlug: string, grantId: string): WorkspaceGrant;
  requireActive(botSlug: string, grantId: string): WorkspaceGrant;
  setOrchestratorWrite(
    botSlug: string,
    grantId: string,
    enabled: boolean,
    human?: HumanContext,
  ): WorkspaceGrant;
  prepareWrite?(
    botSlug: string,
    workspaceId: string,
    validate: () => void,
    human?: HumanContext,
  ): Promise<{ grant: WorkspaceGrant; commit(database?: DatabaseSync): boolean }>;
  availableWorkspaces(): { id: string; path: string; title: string }[];
}

interface GrantRow {
  id: string;
  bot_slug: string;
  workspace_id: string;
  workspace_path: string;
  workspace_title: string;
  created_at: string;
  revoked_at: string | null;
  orchestrator_write: number;
  write_revision: number;
}
function toRecord(row: GrantRow): WorkspaceGrant {
  return {
    id: row.id,
    botSlug: row.bot_slug,
    workspaceId: row.workspace_id,
    workspacePath: row.workspace_path,
    workspaceTitle: row.workspace_title,
    createdAt: row.created_at,
    orchestratorWrite: row.orchestrator_write === 1,
    writeRevision: row.write_revision,
    ...(row.revoked_at === null ? {} : { revokedAt: row.revoked_at }),
  };
}
function isCurrentDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory() && realpathSync(path) === path;
  } catch {
    return false;
  }
}
export function createWorkspaceGrantStore(options: {
  database: OperationalDatabaseModulePort;
  workspaces: () => DshWorkspaceLookup | undefined;
  validateTree?: (botSlug: string, path: string) => void;
  validatePath?: (botSlug: string, path: string, grant: boolean) => void;
  assertWorkspace?: (path: string, human?: HumanContext) => boolean;
  isConfinedBot?: (slug: string) => boolean;
  now?: () => Date;
  createId?: () => string;
}): WorkspaceGrantStore & {
  initializeAccount(botSlug: string, workspaceId: string, database: DatabaseSync): void;
} {
  const { database, workspaces } = options;
  const now = options.now ?? (() => new Date());
  const createId = options.createId ?? randomUUID;
  const lookup = (): DshWorkspaceLookup => {
    const current = workspaces();
    if (current === undefined) {
      throw new WorkspaceGrantError(
        'unavailable-workspace',
        'DSH Workspace registry is unavailable',
      );
    }
    return current;
  };
  const read = (botSlug: string, grantId: string): WorkspaceGrant | undefined => {
    const row = database.read((connection) =>
      connection
        .prepare('SELECT * FROM workspace_grants WHERE bot_slug = ? AND id = ?')
        .get(botSlug, grantId),
    ) as GrantRow | undefined;
    return row === undefined ? undefined : toRecord(row);
  };
  return {
    ...(options.isConfinedBot ? { isConfinedBot: options.isConfinedBot } : {}),
    ...(options.assertWorkspace ? { assertWorkspace: options.assertWorkspace } : {}),
    initializeAccount(botSlug, workspaceId, connection) {
      const workspace = lookup().get(workspaceId);
      if (!workspace || !isCurrentDirectory(workspace.path))
        throw new WorkspaceGrantError('unavailable-workspace', 'unavailable-workspace');
      options.validatePath?.(botSlug, workspace.path, true);
      options.assertWorkspace?.(workspace.path);
      connection
        .prepare(`INSERT INTO workspace_grants
        (id, bot_slug, workspace_id, workspace_path, workspace_title, created_at, orchestrator_write, write_revision)
        VALUES (?, ?, ?, ?, ?, ?, 1, 1)`)
        .run(
          createId(),
          botSlug,
          workspaceId,
          workspace.path,
          workspace.title,
          now().toISOString(),
        );
    },
    ...(options.validateTree ? { validateTree: options.validateTree } : {}),
    validatePath: (slug, path, grant = false) => options.validatePath?.(slug, path, grant),
    list(botSlug) {
      const rows = database.read((connection) =>
        connection
          .prepare('SELECT * FROM workspace_grants WHERE bot_slug = ? ORDER BY created_at DESC, id')
          .all(botSlug),
      ) as unknown as GrantRow[];
      return rows.map(toRecord);
    },
    async create(botSlug, workspaceId, confirmation, human) {
      const workspace = lookup().get(workspaceId);
      if (workspace === undefined) {
        throw new WorkspaceGrantError('unknown-workspace', 'Unknown DSH Workspace: ' + workspaceId);
      }
      options.validatePath?.(botSlug, workspace.path, true);
      options.assertWorkspace?.(workspace.path, human);
      const activeAtStart = database.read(
        (connection) =>
          connection
            .prepare(
              'SELECT id FROM workspace_grants WHERE bot_slug = ? AND (workspace_id = ? OR workspace_path = ?) AND revoked_at IS NULL',
            )
            .get(botSlug, workspaceId, workspace.path) as { id: string } | undefined,
      );
      const revokedCountAtStart = database.read(
        (connection) =>
          connection
            .prepare(
              'SELECT COUNT(*) AS count FROM workspace_grants WHERE bot_slug = ? AND (workspace_id = ? OR workspace_path = ?) AND revoked_at IS NOT NULL',
            )
            .get(botSlug, workspaceId, workspace.path) as { count: number },
      ).count;
      if ((await workspace.status()) !== 'ok' || !isCurrentDirectory(workspace.path)) {
        throw new WorkspaceGrantError(
          'unavailable-workspace',
          'DSH Workspace is unavailable: ' + workspaceId,
        );
      }
      const at = now().toISOString();
      let created = false;
      let refusal = 'Workspace Grant was revoked while authorization was pending';
      confirmation?.validate();
      options.validatePath?.(botSlug, workspace.path, true);
      const overridesPrivateFolder = options.assertWorkspace?.(workspace.path, human);
      const current = lookup().get(workspaceId);
      if (current?.path !== workspace.path || !isCurrentDirectory(workspace.path)) {
        throw new WorkspaceGrantError(
          'unavailable-workspace',
          'Workspace changed while authorization was pending',
        );
      }
      const row = database.transaction(
        (connection) => {
          const existing = connection
            .prepare(
              'SELECT * FROM workspace_grants WHERE bot_slug = ? AND (workspace_id = ? OR workspace_path = ?) AND revoked_at IS NULL',
            )
            .get(botSlug, workspaceId, workspace.path) as unknown as GrantRow | undefined;
          const revokedCountNow = (
            connection
              .prepare(
                'SELECT COUNT(*) AS count FROM workspace_grants WHERE bot_slug = ? AND (workspace_id = ? OR workspace_path = ?) AND revoked_at IS NOT NULL',
              )
              .get(botSlug, workspaceId, workspace.path) as { count: number }
          ).count;
          if (
            revokedCountNow !== revokedCountAtStart ||
            (activeAtStart !== undefined && existing?.id !== activeAtStart.id)
          ) {
            return undefined;
          }
          if (existing !== undefined) {
            if (existing.workspace_path !== workspace.path) {
              refusal = 'Existing Workspace Grant no longer matches the directory';
              return undefined;
            }
            return existing;
          }
          const id = createId();
          connection
            .prepare(
              'INSERT INTO workspace_grants (id, bot_slug, workspace_id, workspace_path, workspace_title, created_at) VALUES (?, ?, ?, ?, ?, ?)',
            )
            .run(id, botSlug, workspaceId, workspace.path, workspace.title, at);
          created = true;
          return connection
            .prepare('SELECT * FROM workspace_grants WHERE id = ?')
            .get(id) as unknown as GrantRow;
        },
        ['workspace-grants'],
      );
      if (row === undefined) {
        throw new WorkspaceGrantError('invalid-grant', refusal);
      }
      if (created) confirmation?.onCreated();
      return {
        ...toRecord(row),
        ...(overridesPrivateFolder && options.isConfinedBot?.(botSlug)
          ? { overridesPrivateFolder: true }
          : {}),
      };
    },
    revoke(botSlug, grantId) {
      const at = now().toISOString();
      const row = database.transaction(
        (connection) => {
          connection
            .prepare(
              'UPDATE workspace_grants SET revoked_at = COALESCE(revoked_at, ?) WHERE bot_slug = ? AND id = ?',
            )
            .run(at, botSlug, grantId);
          return connection
            .prepare('SELECT * FROM workspace_grants WHERE bot_slug = ? AND id = ?')
            .get(botSlug, grantId) as GrantRow | undefined;
        },
        ['workspace-grants'],
      );
      if (row === undefined) {
        throw new WorkspaceGrantError('invalid-grant', 'Unknown Workspace Grant: ' + grantId);
      }
      return toRecord(row);
    },
    requireActive(botSlug, grantId) {
      const grant = read(botSlug, grantId);
      if (grant === undefined || grant.revokedAt !== undefined) {
        throw new WorkspaceGrantError(
          'invalid-grant',
          'Workspace Grant is missing or revoked: ' + grantId,
        );
      }
      options.validatePath?.(botSlug, grant.workspacePath, true);
      const registry = lookup();
      const workspace =
        registry.get(grant.workspaceId) ??
        registry.list().find((entry) => entry.path === grant.workspacePath);
      if (
        workspace === undefined ||
        workspace.path !== grant.workspacePath ||
        !isCurrentDirectory(workspace.path)
      ) {
        throw new WorkspaceGrantError(
          'unavailable-workspace',
          'Workspace Grant target is unavailable: ' + grantId,
        );
      }
      return grant;
    },
    setOrchestratorWrite(botSlug, grantId, enabled, human) {
      const grant = this.requireActive(botSlug, grantId);
      const overridesPrivateFolder =
        enabled && options.assertWorkspace?.(grant.workspacePath, human);
      const row = database.transaction(
        (connection) => {
          connection
            .prepare(`UPDATE workspace_grants
          SET orchestrator_write = ?, write_revision = write_revision + 1
          WHERE bot_slug = ? AND id = ? AND revoked_at IS NULL AND orchestrator_write != ?`)
            .run(enabled ? 1 : 0, botSlug, grantId, enabled ? 1 : 0);
          const current = connection
            .prepare('SELECT * FROM workspace_grants WHERE bot_slug = ? AND id = ?')
            .get(botSlug, grantId) as unknown as GrantRow | undefined;
          if (current === undefined || current.revoked_at !== null)
            throw new WorkspaceGrantError(
              'invalid-grant',
              'Workspace Grant is missing or revoked: ' + grantId,
            );
          return current;
        },
        ['workspace-grants'],
      );
      return {
        ...toRecord(row),
        ...(overridesPrivateFolder && options.isConfinedBot?.(botSlug)
          ? { overridesPrivateFolder: true }
          : {}),
      };
    },
    async prepareWrite(botSlug, workspaceId, validate, human) {
      validate();
      const workspace = lookup().get(workspaceId);
      if (!workspace)
        throw new WorkspaceGrantError('unavailable-workspace', 'Workspace is unavailable');
      options.validatePath?.(botSlug, workspace.path, true);
      options.assertWorkspace?.(workspace.path, human);
      const existing = this.list(botSlug).find(
        (grant) =>
          (grant.workspaceId === workspaceId || grant.workspacePath === workspace.path) &&
          grant.revokedAt === undefined,
      );
      const revokedCount = () =>
        this.list(botSlug).filter(
          (grant) =>
            (grant.workspaceId === workspaceId || grant.workspacePath === workspace.path) &&
            grant.revokedAt !== undefined,
        ).length;
      const generation = revokedCount();
      if ((await workspace.status()) !== 'ok' || !isCurrentDirectory(workspace.path))
        throw new WorkspaceGrantError('unavailable-workspace', 'Workspace is unavailable');
      const grant: WorkspaceGrant = {
        id: existing?.id ?? createId(),
        botSlug,
        workspaceId: existing?.workspaceId ?? workspaceId,
        workspacePath: workspace.path,
        workspaceTitle: workspace.title,
        createdAt: existing?.createdAt ?? now().toISOString(),
        orchestratorWrite: true,
        writeRevision: (existing?.writeRevision ?? 0) + (existing?.orchestratorWrite ? 0 : 1),
      };
      return {
        grant,
        commit(connection) {
          if (!connection || !connection.isTransaction || database.read((db) => db !== connection))
            throw new WorkspaceGrantError(
              'invalid-grant',
              'Authorization requires the owning Channel transaction',
            );
          validate();
          options.validatePath?.(botSlug, workspace.path, true);
          const overridesPrivateFolder = options.assertWorkspace?.(workspace.path, human);
          const current = read(botSlug, grant.id);
          if (
            revokedCount() !== generation ||
            (existing &&
              (!current ||
                current.revokedAt ||
                current.writeRevision !== existing.writeRevision)) ||
            lookup().get(workspaceId)?.path !== workspace.path ||
            !isCurrentDirectory(workspace.path)
          )
            throw new WorkspaceGrantError(
              'invalid-grant',
              'Workspace authority changed while authorization was pending',
            );
          if (existing) {
            if (current?.workspacePath !== workspace.path)
              throw new WorkspaceGrantError('invalid-grant', 'Workspace directory changed');
            connection
              .prepare(`UPDATE workspace_grants SET orchestrator_write = 1,
              write_revision = write_revision + CASE WHEN orchestrator_write = 0 THEN 1 ELSE 0 END
              WHERE bot_slug = ? AND id = ? AND revoked_at IS NULL`)
              .run(botSlug, grant.id);
          } else {
            const active = connection
              .prepare(
                'SELECT id FROM workspace_grants WHERE bot_slug = ? AND (workspace_id = ? OR workspace_path = ?) AND revoked_at IS NULL',
              )
              .get(botSlug, workspaceId, workspace.path);
            if (active)
              throw new WorkspaceGrantError(
                'invalid-grant',
                'Workspace was authorized concurrently; read back and retry',
              );
            connection
              .prepare(`INSERT INTO workspace_grants
              (id, bot_slug, workspace_id, workspace_path, workspace_title, created_at, orchestrator_write, write_revision)
              VALUES (?, ?, ?, ?, ?, ?, 1, 1)`)
              .run(
                grant.id,
                botSlug,
                workspaceId,
                workspace.path,
                workspace.title,
                grant.createdAt,
              );
          }
          if (overridesPrivateFolder && options.isConfinedBot?.(botSlug))
            grant.overridesPrivateFolder = true;
          return true;
        },
      };
    },
    availableWorkspaces() {
      return lookup()
        .list()
        .map(({ id, path, title }) => ({ id, path, title }));
    },
  };
}

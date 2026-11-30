import type { Context } from '@deepseek-ai/cordis';
import type { TeamBridgeMethods } from '../team/bridge.js';
import type { SessionBotCreated } from '../sessions/session-bot-methods.js';
import {
  asNonBlank,
  asObject,
  invalidInput,
  unavailable,
  type BridgeResult,
} from '../../kernel/method-utils.js';
import { unwrap, unwrapAsync } from '../../kernel/rpc-result.js';
import type { PrivateFoldersResult } from '../../workspaces/private-folders.js';
import type { WorkspaceGrant } from '../../workspaces/grants.js';
import type { WorkspacesBridgeMethods } from './methods.js';
import type { FolderListing } from '../../workspaces/folder-browse.js';
import type { CreatedFolderWorkspace } from '../../workspaces/folder-create.js';
import type { WorkspacesAdapterMethods } from './methods.js';
import type { HumanContext } from '../../humans/context.js';

export function grants(
  methods: WorkspacesBridgeMethods,
  slug: string,
  scope?: { channelId: string; path: string },
): { grants: WorkspaceGrant[] } {
  return unwrap(methods.grants({ slug, ...(scope === undefined ? {} : { scope }) }));
}

export function grantCreate(
  methods: WorkspacesBridgeMethods,
  slug: string,
  workspaceId: string,
  scope?: { channelId: string; path: string },
): Promise<{ grant: WorkspaceGrant; created?: boolean }> {
  return unwrapAsync(
    methods.grantCreate({
      slug,
      workspaceId,
      ...(scope === undefined ? {} : { scope }),
    }),
  );
}

export function grantRevoke(
  methods: WorkspacesBridgeMethods,
  slug: string,
  grantId: string,
): { grant: WorkspaceGrant } {
  return unwrap(methods.grantRevoke({ slug, grantId }));
}

export function grantRequestApprove(
  methods: WorkspacesBridgeMethods,
  slug: string,
  channelId: string,
  requestMessageId: string,
  workspaceId: string,
  acknowledgeReadWrite: boolean,
) {
  return unwrapAsync(
    methods.grantRequestApprove({
      slug,
      channelId,
      requestMessageId,
      workspaceId,
      acknowledgeReadWrite,
    }),
  );
}

export function grantWriteSet(
  methods: WorkspacesBridgeMethods,
  slug: string,
  grantId: string,
  enabled: boolean,
): { grant: WorkspaceGrant } {
  return unwrap(methods.grantWriteSet({ slug, grantId, enabled }));
}

export function workspaceOptions(methods: WorkspacesAdapterMethods): {
  workspaces: { id: string; path: string; title: string }[];
} {
  return unwrap(methods.workspaceOptions({}));
}

export function folderBrowse(
  methods: WorkspacesAdapterMethods,
  path?: string,
  offset?: number,
): Promise<FolderListing> {
  return unwrapAsync(
    methods.folderBrowse({
      ...(path === undefined ? {} : { path }),
      ...(offset === undefined ? {} : { offset }),
    }),
  );
}

export function workspaceFileTarget(
  methods: WorkspacesAdapterMethods,
  slug: string,
  grantId: string,
): { target: { path: string; relativePath: ''; kind: 'directory' } } {
  return unwrap(methods.workspaceFileTarget({ slug, grantId }));
}

export const workspacesRpcMethods = {
  workspaceOptions(): {
    workspaces: { id: string; path: string; title: string }[];
  } {
    return workspaceOptions(this.methods);
  },
} satisfies ThisType<{ readonly methods: WorkspacesAdapterMethods }>;

export const workspaceGrantRpc = {
  async workspaceCliInvoke(ticket: string, method: string, args: unknown): Promise<unknown> {
    return await unwrap(
      this.methods.invokeWorkspaceCli({ ticket, method }, (approvedMethod, checkPath) => {
        switch (approvedMethod) {
          case 'privateFolderAdd':
            return unwrapAsync(this.methods.privateFolderAdd(args)).then(() => ({ ok: true }));
          case 'privateFolderRemove':
            unwrap(this.methods.privateFolderRemove(args));
            return { ok: true };
          case 'workspace/create': {
            const path = asNonBlank(asObject(asObject(args)['request']), 'path');
            if (path === undefined)
              return unwrap(invalidInput('An absolute folder path is required.'));
            checkPath(path);
            const controller = this.ctx.get('workspaceController');
            if (!controller) return unwrap(unavailable());
            return controller.create({ path });
          }
          case 'grantCreate':
            return unwrapAsync(this.methods.grantCreate(args));
          case 'grantRequestApprove':
            return unwrapAsync(this.methods.grantRequestApprove(args));
          case 'grantWriteSet':
            return unwrap(this.methods.grantWriteSet(args));
          case 'spaceCreate':
            return unwrapAsync(this.methods.spaceCreate(args));
          case 'folderCreate':
            return unwrapAsync(this.methods.folderCreate(args));
          case 'createFromSessions':
            return unwrapAsync(this.methods.createFromSessions(args));
          case 'sessionCreate':
            return unwrapAsync(this.methods.sessionCreate(args));
        }
      }),
    );
  },

  privateFoldersList(): PrivateFoldersResult {
    return unwrap(this.methods.privateFoldersList());
  },

  privateFolderAdd(path: string): Promise<PrivateFoldersResult> {
    return unwrapAsync(this.methods.privateFolderAdd({ path }));
  },

  privateFolderRemove(path: string): PrivateFoldersResult {
    return unwrap(this.methods.privateFolderRemove({ path }));
  },

  folderBrowse(path?: string, offset?: number): Promise<FolderListing> {
    return folderBrowse(this.methods, path, offset);
  },

  folderCreate(parent: string, name: string): Promise<CreatedFolderWorkspace> {
    return unwrapAsync(this.methods.folderCreate({ parent, name }));
  },

  workspaceFileTarget(
    slug: string,
    grantId: string,
  ): { target: { path: string; relativePath: ''; kind: 'directory' } } {
    return workspaceFileTarget(this.methods, slug, grantId);
  },

  grants(slug: string, scope?: { channelId: string; path: string }): { grants: WorkspaceGrant[] } {
    return grants(this.methods, slug, scope);
  },

  grantCreate(
    slug: string,
    workspaceId: string,
    scope?: { channelId: string; path: string },
  ): Promise<{ grant: WorkspaceGrant; created?: boolean }> {
    return grantCreate(this.methods, slug, workspaceId, scope);
  },

  grantRevoke(slug: string, grantId: string): { grant: WorkspaceGrant } {
    return grantRevoke(this.methods, slug, grantId);
  },

  grantRequestApprove(
    slug: string,
    channelId: string,
    requestMessageId: string,
    workspaceId: string,
    acknowledgeReadWrite: boolean,
  ) {
    this.invocationHuman();
    return grantRequestApprove(
      this.methods,
      slug,
      channelId,
      requestMessageId,
      workspaceId,
      acknowledgeReadWrite,
    );
  },

  grantWriteSet(slug: string, grantId: string, enabled: boolean): { grant: WorkspaceGrant } {
    return grantWriteSet(this.methods, slug, grantId, enabled);
  },
} satisfies ThisType<{
  readonly ctx: Context;
  readonly methods: WorkspacesAdapterMethods &
    WorkspacesBridgeMethods &
    Pick<TeamBridgeMethods, 'spaceCreate'> & {
      createFromSessions(payload: unknown): Promise<BridgeResult<SessionBotCreated>>;
      sessionCreate(
        payload: unknown,
      ): Promise<BridgeResult<{ sessionId: string; requestId: string }>>;
    };
  invocationHuman(): HumanContext;
}>;

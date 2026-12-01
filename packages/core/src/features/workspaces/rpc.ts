import { statSync } from 'node:fs';
import type { Context } from '@deepseek-ai/cordis';
import { asNonBlank, asObject, invalidInput, unavailable } from '../../kernel/method-utils.js';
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
    const invocation = this.ctx.invocation;
    const gateway = this.ctx.get('typertGateway');
    const [namespace, name, tail] = method.split('/');
    if (!namespace || !name || tail !== undefined || method === 'botharness/workspaceCliInvoke')
      return unwrap(invalidInput('Invalid Host CLI endpoint.'));
    if (!invocation || !gateway) return unwrap(unavailable());
    return await unwrap(
      this.methods.invokeWorkspaceCli({ ticket }, (checkPath) => {
        if (method === 'workspace/create') {
          const path = asNonBlank(asObject(asObject(args)['request']), 'path');
          if (path === undefined)
            return unwrap(invalidInput('An absolute folder path is required.'));
          if (statSync(path, { throwIfNoEntry: false })?.isDirectory()) checkPath(path);
        }
        return gateway
          .invoke({
            namespace,
            method: name,
            args: asObject(args),
            peer: invocation.peer,
            signal: invocation.peer.signal,
          })
          .then((result) =>
            method === 'botharness/privateFolderAdd' || method === 'botharness/privateFolderRemove'
              ? { ok: true }
              : result,
          );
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
  readonly methods: WorkspacesAdapterMethods & WorkspacesBridgeMethods;
  invocationHuman(): HumanContext;
}>;

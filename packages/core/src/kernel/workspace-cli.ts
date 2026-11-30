import { canonicalCliCommandName } from './cli-command-names.js';
import { parseBotCliArgs } from './cli-options.js';

const workspaceCliMethods = [
  'privateFolderAdd',
  'privateFolderRemove',
  'workspace/create',
  'folderCreate',
  'grantCreate',
  'grantRequestApprove',
  'grantWriteSet',
  'spaceCreate',
  'createFromSessions',
  'sessionCreate',
] as const;
export type WorkspaceCliMethod = (typeof workspaceCliMethods)[number];

export function isWorkspaceCliMethod(method: string): method is WorkspaceCliMethod {
  return workspaceCliMethods.some((name) => name === method);
}

export function workspaceCliMethod(argv: readonly string[]): WorkspaceCliMethod | undefined {
  const command = canonicalCliCommandName(argv[0] ?? '');
  switch (command) {
    case 'private-folder-add':
      return 'privateFolderAdd';
    case 'private-folder-remove':
      return 'privateFolderRemove';
    case 'session-create':
      return 'sessionCreate';
    case 'workspace-create':
      return 'workspace/create';
    case 'folder-create':
      return 'folderCreate';
    case 'grant-create':
      return 'grantCreate';
    case 'grant-request-approve':
      return 'grantRequestApprove';
    case 'grant-write-set':
      return 'grantWriteSet';
    case 'spaces':
      return parseBotCliArgs(argv).positionals[1] === 'create' ? 'spaceCreate' : undefined;
    case 'create':
      return parseBotCliArgs(argv).values['from-sessions'] !== undefined
        ? 'createFromSessions'
        : undefined;
  }
  return undefined;
}

export const WORKSPACE_CLI_TICKET = 'DEEPSEEKBOT_WORKSPACE_CLI_TOKEN';

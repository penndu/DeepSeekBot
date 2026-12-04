import { OWNER_HUMAN_CONTEXT } from '../humans/context.js';
import type { ApprovalTemplateLibrary } from './approval-templates.js';
import { toolApprovalRequired } from './tool-effects.js';
import type { Session } from '@deepseek-ai/dsh-session';
import { setSandboxMode, type SandboxPolicyService } from '@deepseek-ai/dsh-sandbox-policy';
import { setApprovalPolicy, type ApprovalService } from '@deepseek-ai/dsh-user-approval';

import { sameDirectory } from '../fs/same-directory.js';
import type { EngineWorkspaceMode } from '../engines/engine-session.js';
import type { PersonaBotRegistry } from '../bots/registry.js';
import type { SessionOwnership } from '../sessions/ownership.js';
import type { TeamService } from '../team/service.js';
import type { AssignmentAccessStore } from './assignment-access.js';
import type { GrantCore } from './grant-native-tools.js';
import type {
  AssignmentPermissionSnapshot,
  WorkspaceGrant,
  WorkspaceGrantStore,
} from './grants.js';
import {
  NATIVE_FILE_TOOL_NAMES,
  nativeFileToolDenial,
  nativeFileSpaceDenial,
} from './grant-native-tools.js';

type AccessCore = {
  assignmentAccess?: Pick<AssignmentAccessStore, 'get'>;
  registry?: Pick<PersonaBotRegistry, 'get'>;
  team?: Pick<TeamService, 'ownerContext'>;
};
export function isMemberBot(core: AccessCore, botSlug: string): boolean {
  const owner = core.registry?.get(botSlug)?.ownerHumanId;
  return (
    owner !== undefined && owner !== (core.team?.ownerContext() ?? OWNER_HUMAN_CONTEXT).humanId
  );
}

type Owner = NonNullable<ReturnType<SessionOwnership['resolve']>>;

function rootOwner(core: Pick<GrantCore, 'ownership'>, sessionId: string): Owner | undefined {
  let owner = core.ownership.resolve(sessionId);
  const seen = new Set<string>();
  while (owner?.parentSessionId !== undefined) {
    if (seen.has(owner.sessionId)) return undefined;
    seen.add(owner.sessionId);
    const parent = core.ownership.resolve(owner.parentSessionId);
    if (parent === undefined || parent.botSlug !== owner.botSlug) return undefined;
    owner = parent;
  }
  return owner;
}

export function alignOrchestratorSubagentPermission(
  core: Pick<GrantCore, 'ownership'> & AccessCore,
  session: Session,
  policy: SandboxPolicyService | undefined,
  approval: ApprovalService | undefined,
): boolean {
  if (
    core.ownership.resolve(session.id)?.provenance !== 'subagent' ||
    policy === undefined ||
    approval === undefined
  )
    return false;
  const owner = rootOwner(core, session.id);
  if (owner?.rootRole !== 'orchestrator') return false;
  const mode = orchestratorPermission(core, owner.botSlug).mode;
  let changed = false;
  if (policy.resolve({ session }).mode !== mode) {
    setSandboxMode(session, mode);
    changed = true;
  }
  const expectedApproval = isMemberBot(core, owner.botSlug) ? 'ask' : 'never';
  if (approval.overrideOf(session) !== expectedApproval) {
    setApprovalPolicy(session, expectedApproval);
    changed = true;
  }
  return changed;
}

export function alignOrchestratorPermission(
  core: Pick<GrantCore, 'ownership'> & AccessCore,
  session: Session,
  policy: SandboxPolicyService | undefined,
  approval: ApprovalService | undefined,
): boolean | undefined {
  const owner = core.ownership.resolve(session.id);
  if (
    owner?.rootRole !== 'orchestrator' ||
    owner.provenance === 'subagent' ||
    owner.parentSessionId !== undefined ||
    policy === undefined ||
    approval === undefined
  )
    return undefined;
  const expected = orchestratorPermission(core, owner.botSlug);
  if (
    policy.resolve({ session }).mode === expected.mode &&
    approval.overrideOf(session) === expected.approval
  )
    return false;
  setSandboxMode(session, expected.mode);
  setApprovalPolicy(session, expected.approval);
  return true;
}

export function alignAssignmentPermission(
  core: Pick<GrantCore, 'ownership' | 'runtime' | 'grants'>,
  session: Session,
  policy: SandboxPolicyService | undefined,
  approval: ApprovalService | undefined,
): boolean | undefined {
  const owner = core.ownership.resolve(session.id);
  if (
    owner?.rootRole !== 'assignment' ||
    owner.provenance === 'subagent' ||
    owner.parentSessionId !== undefined ||
    policy === undefined ||
    approval === undefined
  )
    return undefined;
  const permission = core.runtime.getAssignment(owner.botSlug, owner.sessionId)?.permission;
  if (permission === undefined || session.header.cwd !== permission.primaryCwd) return undefined;
  let grant: WorkspaceGrant;
  try {
    grant = core.grants.requireActive(owner.botSlug, permission.grantId);
    if (
      grant.workspaceId !== permission.workspaceId ||
      grant.workspacePath !== permission.primaryCwd
    )
      return undefined;
  } catch {
    return undefined;
  }
  const mode = assignmentSandboxMode(permission, grant);
  if (
    policy.resolve({ session }).mode === mode &&
    approval.overrideOf(session) === permission.approval
  )
    return false;
  setSandboxMode(session, mode);
  setApprovalPolicy(session, permission.approval);
  return true;
}

export function assignmentSandboxMode(
  permission: Pick<AssignmentPermissionSnapshot, 'mode'>,
  grant: Pick<WorkspaceGrant, 'orchestratorWrite'>,
): AssignmentPermissionSnapshot['mode'] | 'read-only' {
  return permission.mode === 'workspace-write' && grant.orchestratorWrite !== true
    ? 'read-only'
    : permission.mode;
}

export function orchestratorPermission(
  core: AccessCore,
  botSlug: string,
): { mode: 'workspace-write' | 'danger-full-access'; approval: 'ask' | 'never' } {
  if (isMemberBot(core, botSlug)) return { mode: 'workspace-write', approval: 'ask' };
  const preset = core.assignmentAccess?.get(botSlug);
  return preset?.mode === 'danger-full-access' && preset.scope === 'chat'
    ? { mode: 'danger-full-access', approval: 'ask' }
    : { mode: 'workspace-write', approval: 'ask' };
}

export function engineWorkspaceMode(
  core: { grants: Pick<WorkspaceGrantStore, 'list' | 'requireActive'> } & AccessCore,
  botSlug: string,
  permission?: AssignmentPermissionSnapshot,
): EngineWorkspaceMode {
  if (permission === undefined) {
    const { mode } = orchestratorPermission(core, botSlug);
    return mode === 'workspace-write' &&
      core.grants
        .list(botSlug)
        .some((grant) => !grant.revokedAt && grant.orchestratorWrite !== true)
      ? 'read-only'
      : mode;
  }
  const grant = core.grants.requireActive(botSlug, permission.grantId);
  if (grant.workspaceId !== permission.workspaceId || grant.workspacePath !== permission.primaryCwd)
    throw new Error('Assignment Workspace Grant no longer matches its permission snapshot');
  if (permission.mode === 'danger-full-access' && isMemberBot(core, botSlug))
    throw new Error('permission-required: Full access requires a Host-owned Bot');
  return assignmentSandboxMode(permission, grant);
}

export function sessionHasFullAccess(
  core: Pick<GrantCore, 'ownership' | 'runtime'> & AccessCore,
  sessionId: string,
): boolean {
  const owner = rootOwner(core, sessionId);
  if (owner === undefined || isMemberBot(core, owner.botSlug)) return false;
  if (owner.rootRole === 'assignment')
    return (
      core.runtime.getAssignment(owner.botSlug, owner.sessionId)?.permission?.mode ===
      'danger-full-access'
    );
  return (
    owner.rootRole === 'orchestrator' &&
    orchestratorPermission(core, owner.botSlug).mode === 'danger-full-access'
  );
}

export function deviceToolAuthorization(
  tools: {
    needsAuthorization?(sessionId: string): boolean;
    authorizationScope?(sessionId?: string): string;
    markAuthorized?(sessionId: string, scope?: string): boolean | void;
  },
  sessionId: string,
  fullAccess: boolean,
): 'authorized' | 'ask' | 'changed' {
  if (tools.needsAuthorization?.(sessionId) !== true) return 'authorized';
  if (!fullAccess) return 'ask';
  return tools.markAuthorized?.(sessionId, tools.authorizationScope?.(sessionId)) === false
    ? 'changed'
    : 'authorized';
}

export function grantExecutionDenial(
  core: GrantCore & AccessCore,
  session: Session,
  policy: SandboxPolicyService | undefined,
  approval: ApprovalService | undefined,
): string | undefined {
  let owner = core.ownership.resolve(session.id);
  if (owner === undefined) {
    const parent = session.header.parentSession;
    return session.id.startsWith('botharness-') ||
      (parent !== undefined && core.ownership.resolve(parent) !== undefined)
      ? 'BotHarness Session has no durable owner'
      : undefined;
  }
  if (core.registry.get(owner.botSlug) === undefined)
    return 'PersonaBot identity is deleted or unavailable';
  const delegatedSubagent = owner.provenance === 'subagent';
  const seen = new Set<string>();
  while (owner.parentSessionId !== undefined) {
    if (seen.has(owner.sessionId)) return 'BotHarness Session ownership is cyclic';
    seen.add(owner.sessionId);
    const parent = core.ownership.resolve(owner.parentSessionId);
    if (parent === undefined || parent.botSlug !== owner.botSlug) {
      return 'BotHarness Session parent ownership is missing or inconsistent';
    }
    owner = parent;
  }
  if (policy === undefined || approval === undefined) {
    return 'DSH permission services are unavailable for BotHarness Session';
  }
  const mode = policy.resolve({ session }).mode;
  const approvalPolicy = approval.overrideOf(session);
  const memberBot = isMemberBot(core, owner.botSlug);
  if (memberBot && (mode === 'danger-full-access' || approvalPolicy !== 'ask'))
    return 'permission-required';
  if (owner.rootRole === 'orchestrator') {
    if (delegatedSubagent) {
      if (
        mode !== orchestratorPermission(core, owner.botSlug).mode ||
        approvalPolicy !== (memberBot ? 'ask' : 'never')
      )
        return "Orchestrator Subagent permission differs from this PersonaBot's access setting";
    } else {
      const expected = orchestratorPermission(core, owner.botSlug);
      if (mode !== expected.mode || approvalPolicy !== expected.approval)
        return "Orchestrator Session permission differs from this PersonaBot's access setting";
    }
    const memoryCwd = core.registry.memoryDirFor(owner.botSlug);
    const cwd = session.header.cwd;
    return memoryCwd !== undefined && cwd !== undefined && sameDirectory(cwd, memoryCwd)
      ? undefined
      : 'Orchestrator Session requires its Memory working directory';
  }
  if (owner.rootRole !== 'assignment') return 'Unknown BotHarness Session role';
  const assignment = core.runtime.getAssignment(owner.botSlug, owner.sessionId);
  const permission = assignment?.permission;
  if (permission === undefined || session.header.cwd !== permission.primaryCwd) {
    return 'Assignment Session permission snapshot is missing or mismatched';
  }
  let grant: WorkspaceGrant;
  try {
    grant = core.grants.requireActive(owner.botSlug, permission.grantId);
  } catch {
    return 'Assignment Workspace Grant is missing, revoked, or unavailable';
  }
  if (
    grant.workspaceId !== permission.workspaceId ||
    grant.workspacePath !== permission.primaryCwd
  ) {
    return 'Assignment Workspace Grant no longer matches its permission snapshot';
  }
  if (
    mode !== assignmentSandboxMode(permission, grant) ||
    approvalPolicy !== (delegatedSubagent && !memberBot ? 'never' : permission.approval)
  ) {
    return 'Assignment Session permission mode differs from its snapshot';
  }
  return undefined;
}

const SESSION_REFUSALS: ReadonlyArray<readonly [RegExp, string, string | undefined]> = [
  [
    /requires its Memory working directory/u,
    'MEMORY_CWD_MISMATCH',
    "Start a new Session; it opens in this Bot's Memory directory.",
  ],
  [
    /^Orchestrator (?:Session|Subagent) permission differs/u,
    'SESSION_PERMISSION_MISMATCH',
    "Start a new Session, or check Full access in this Bot's workspace settings.",
  ],
  [
    /^Assignment Session permission/u,
    'ASSIGNMENT_PERMISSION_MISMATCH',
    'Ask the Bot to start a new Assignment.',
  ],
  [
    /^Assignment Workspace Grant/u,
    'GRANT_UNAVAILABLE',
    'Authorize the folder again on a Workspace Grant card, then ask the Bot to start a new Assignment.',
  ],
  [/^DSH permission services are unavailable/u, 'PERMISSION_UNAVAILABLE', 'Restart the Host.'],
  [/^PersonaBot identity/u, 'BOT_UNAVAILABLE', undefined],
  [/ownership|owner|role/u, 'SESSION_OWNER_MISSING', 'Start a new Session.'],
];

export function sessionRefusalMessage(denial: string): string {
  const [, code, fix] = SESSION_REFUSALS.find(([pattern]) => pattern.test(denial)) ?? [
    undefined,
    'SESSION_REFUSED',
    undefined,
  ];
  return `${code}: The Host refused this turn: ${denial}.${fix === undefined ? '' : ' ' + fix}`;
}

export type BotSessionRepair = 'orchestrator' | 'assignment' | 'orchestrator-subagent';

export function admitBotSession(
  core: GrantCore & AccessCore,
  session: Session,
  role: 'orchestrator' | 'assignment' | undefined,
  policy: SandboxPolicyService | undefined,
  approval: ApprovalService | undefined,
  repaired?: (repair: BotSessionRepair) => void,
): string | undefined {
  const roleDenial = role === undefined ? undefined : borrowedAgentDenial(core, session, role);
  if (roleDenial !== undefined) return roleDenial;
  const owner = core.ownership.resolve(session.id);
  if (
    owner &&
    isMemberBot(core, owner.botSlug) &&
    (policy?.resolve({ session }).mode === 'danger-full-access' ||
      approval?.overrideOf(session) === 'never')
  )
    return 'permission-required';
  if (alignOrchestratorPermission(core, session, policy, approval)) repaired?.('orchestrator');
  if (alignAssignmentPermission(core, session, policy, approval)) repaired?.('assignment');
  if (alignOrchestratorSubagentPermission(core, session, policy, approval))
    repaired?.('orchestrator-subagent');
  return grantExecutionDenial(core, session, policy, approval);
}

export function borrowedAgentDenial(
  core: Pick<GrantCore, 'ownership'>,
  session: Session,
  role: 'orchestrator' | 'assignment',
): string | undefined {
  return core.ownership.resolve(session.id)?.rootRole === role
    ? undefined
    : 'BotHarness Agent role mismatch';
}

const BOT_TOOL_NAMES = new Set([
  'deepseekbot_cli',
  'speaker_policy',
  'create_assignment',
  'list_assignment_models',
  'list_bot_subagent_models',
  'bot_subagent',
  'bot_subagent_fork',
  'subagent',
  'subagent_fork',
  'list_subagent_models',
  'request_workspace_grant',
  'list_workspace_grants',
  'workspace_sessions',
  'list_assignments',
  'archive_assignment',
  'unarchive_assignment',
  'inspect_assignment',
  'wait_for_assignment',
  'send_assignment_request',
  'link_message_sessions',
  'stop_assignment',
  'channel_list',
  'channel_read',
  'bridge_sender_permissions',
  'bridge_source_block',
  'bridge_directory',
  'bridge_targets',
  'bridge_reachable_groups',
  'bridge_outbox',
  'bridge_read',
  'bridge_share',
  'cloud_work',
  'bridge_context',
  'bridge_group_policy_list',
  'bridge_group_policy_set',
  'connector_catalog',
  'connector_request',
  'im_connect',
  'bridge_thread_policy_list',
  'bridge_thread_policy_set',
  'bridge_attachment_save',
  'inbox_list',
  'inbox_resolve',
  'inbox_snooze',
  'inbox_ignore',
  'inbox_history',
  'channel_read_image',
  'call_frame',
  'channel_attachment_save',
  'channel_attachment_import',
  'list_bot_contacts',
  'group_create',
  'group_invite_bot',
  'group_invite_respond',
  'group_join_request',
  'group_join_decide',
  'group_rename',
  'group_remove_member',
  'group_attention_get',
  'group_attention_set',
  'source_attention_get',
  'source_attention_set',
  'source_attention_reset',
  'bot_schedule_list',
  'bot_schedule_create',
  'bot_schedule_update',
  'bot_schedule_delete',
  'takeover_request',
  'takeover_cancel',
  'takeover_list',
  'group_leave',
  'bot_create',
  'bot_send_message',
  'genui_preview',
  'genui_diagram',
  'channel_action',

  'ask_user_question',
  'ask_secret',
  'list_secret_accounts',
  'secret_mcp_disconnect',
  'report_to_orchestrator',
]);

export function requiresHumanToolApproval(
  name: string,
  args?: unknown,
  templateInUse?: (template: string) => boolean,
): boolean {
  return toolApprovalRequired(name, args, isDshGovernedTool(name), templateInUse);
}

export function approvalTemplateInUse(
  registry: Pick<PersonaBotRegistry, 'list'>,
  library: Pick<ApprovalTemplateLibrary, 'global'>,
): (template: string) => boolean {
  return (template) => {
    const global = library.global();
    return (
      global?.kind === 'invalid' ||
      (global?.kind === 'selected' && global.name === template) ||
      registry.list().some((record) => record.approvalTemplate === template)
    );
  };
}

export function isDshGovernedTool(name: string): boolean {
  return (
    !BOT_TOOL_NAMES.has(name) &&
    !NATIVE_FILE_TOOL_NAMES.has(name) &&
    name !== 'channel_attachment_open'
  );
}

export function grantToolExecutionDenial(
  core: GrantCore & { hostTools: Set<string> } & AccessCore,
  session: Session,
  policy: SandboxPolicyService | undefined,
  approval: ApprovalService | undefined,
  name: string,
  args: unknown,
  allowedOnce = false,
  templateInUse?: (template: string) => boolean,
): string | undefined {
  const denial = grantExecutionDenial(core, session, policy, approval);
  if (denial !== undefined) return denial;
  const owner = core.ownership.resolve(session.id);
  if (
    owner &&
    isMemberBot(core, owner.botSlug) &&
    args !== null &&
    typeof args === 'object' &&
    'sandbox_permissions' in args &&
    args.sandbox_permissions === 'require_escalated'
  )
    return 'permission-required';
  if (core.ownership.resolve(session.id) === undefined) return undefined;
  if (
    name === 'ask_user_question' &&
    core.ownership.resolve(session.id)?.rootRole !== 'orchestrator'
  )
    return 'Assignment questions must go through the Orchestrator';
  if (name === 'channel_attachment_open')
    return !requiresHumanToolApproval(name, args) || allowedOnce
      ? undefined
      : 'Original attachment edit access requires Human approval';
  if (name === 'bot_create')
    return allowedOnce || sessionHasFullAccess(core, session.id)
      ? undefined
      : 'Creating a PersonaBot requires Human tool approval';
  if (BOT_TOOL_NAMES.has(name)) return undefined;

  if (core.hostTools.has(name)) return undefined;
  if (sessionHasFullAccess(core, session.id))
    return NATIVE_FILE_TOOL_NAMES.has(name)
      ? nativeFileSpaceDenial(core, session, name, args)
      : undefined;
  if (NATIVE_FILE_TOOL_NAMES.has(name)) return nativeFileToolDenial(core, session, name, args);
  if (requiresHumanToolApproval(name, args, templateInUse) && !allowedOnce)
    return name + ' requires Human approval';
  return undefined;
}

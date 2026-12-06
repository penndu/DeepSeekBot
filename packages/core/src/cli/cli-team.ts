import { channelListArgs } from './cli-list-pages.js';
import { randomUUID } from 'node:crypto';
import { readTeamMode, setTeamMemberSettings } from '@botharness/host-client/people';
import { readChannel } from '@botharness/host-client/channel-management';
import { channelApprovalPolicy } from '@botharness/host-protocol/channel-policy';
import {
  parseHostRoleRevisions,
  type HostRoleUpdatePrecondition,
} from '@botharness/host-client/team-roles';
export { TEAM_OPTIONS } from '../kernel/cli-option-spec.js';
import { botVisibilitySchema, rolePolicySchema } from '../team-policy/bot-contract.js';

import { privateKindSchema } from '../team-policy/private-content.js';
import { roleRevisionSchema } from '../team-policy/permissions.js';
import { spaceAudienceSchema } from '../workspaces/spaces.js';
import {
  channelBotAudienceSchema,
  channelPolicySchema,
  channelPolicyInputSchema,
  channelVisibilitySchema,
  channelPolicyRevisionSchema,
} from '../team-policy/channel-contract.js';
import { closeSync, fchmodSync, openSync, unlinkSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { CliLiveError } from './cli-live-error.js';
import type { BotCreateCliIo } from './bot-create-cli.js';

const ENGINE_GRANT_NOTE =
  "Members' Bots using these accounts aren't isolated: they can read and change files on this Host, including other members' data and engine sign-ins. Grant them only to people you trust. On a Host that enforces isolation, the grant takes effect for them once the Owner runs member-engine-policy-set on.";

const ENGINE_ALLOWED_NOTE =
  "Members' Bots on subscription engines aren't isolated: they can read and change files on this Host, including other members' data and engine sign-ins.";

export const TEAM_COMMANDS = [
  {
    command: 'bot-access',
    description:
      'bots visibility|visibility-set|switches|reachable|proactive-opt-out|access-directory|access-roles|channels <slug>',
  },
  { command: 'speaker-policy', description: '[--human-id] [--topic]' },
  { command: 'audit', description: 'list [--after] [--limit] | verify' },
  {
    command: 'private',
    description:
      'list [--member <username>] [--kind] | open <kind> <id> [--reason] | page <viewId> --before <messageId>',
  },

  { command: 'usage', description: 'members --period today|week|month|quarter' },
  { command: 'models', description: 'allowed' },
  { command: 'dm', description: '<username>' },
  { command: 'team-directory', description: 'active DM recipients' },
  {
    command: 'spaces',
    description:
      'list | audience-directory | create --name --audience | update <spaceId> [--name] [--audience] | delete <spaceId> --confirm',
  },
  {
    command: 'roles',
    description:
      'list | catalog | effective [<username>] | conflicts <username> | channels <roleId> | bot-scope <roleId> | bot-scope-set <roleId> --expected-revision <revision> --set all|selected:<slugs> [--expected-editable-bots-revision <token>] | create --name --permissions [--deny] [--models] [--model-providers] [--engine-accounts] | update <roleId> [--expected-revision <revision>] [--permissions] [--deny] [--models] [--model-providers] [--engine-accounts] | delete <roleId> --confirm. ' +
      ENGINE_GRANT_NOTE,
  },
  {
    command: 'member-engine-policy-set',
    description: 'on | off (Host Owner only). on: ' + ENGINE_ALLOWED_NOTE,
  },
  {
    command: 'team-mode',
    description:
      'status | on | off | member-settings [--invite-lifetime-minutes <minutes>] [--default-role <roleId>] | owner-password --password-stdin [--sign-out-others=true --confirm] | owner-sign-in status|on|off | insecure-http on|off --confirm | transfer-owner <username> --password-stdin --confirm',
  },
  {
    command: 'members',
    description:
      'list | invite <username> | pairing-offer | create --username --display-name --initial-password-file [--role-ids] | roles <username> --set | reset-password <username> --initial-password-file | deactivate|reactivate <username> | transfer <username> --to <username> [--preview] | purge <username> --preview | purge <username> --token-stdin --confirm | change-password --password-stdin [--sign-out-others=true|false]',
  },
] as const;

type TeamValues = {
  private?: boolean;
  public?: string;
  'proactive-dms'?: string;
  'join-channels'?: string;
  'speaker-context'?: string;
  'policy-stdin'?: boolean;
  'expected-revision'?: string;
  'expected-editable-bots-revision'?: string;
  topic?: string;
  query?: string;
  after?: string;
  limit?: string;
  kind?: string;
  reason?: string;
  before?: string;
  audience?: string;
  models?: string;
  'model-providers'?: string;
  'engine-accounts'?: string;
  period?: string;
  'human-id'?: string;
  post?: string;
  'add-members'?: string;
  'mention-all'?: string;
  'add-bots'?: string;
  'wake-bot'?: string;
  'see-approvals'?: string;
  'decide-approvals'?: string;
  'use-channel-approvals'?: boolean;
  'block-human'?: string;
  'unblock-human'?: string;
  'edit-details'?: string;
  to?: string;
  preview?: boolean;
  'operation-key'?: string;
  'token-stdin'?: boolean;
  'sign-out-others'?: string;
  username?: string;
  name?: string;
  permissions?: string;
  deny?: string;
  set?: string;
  revoke?: string;
  member?: string[];
  'role-ids'?: string;
  as?: string;
  'display-name'?: string;
  'initial-password-file'?: string;
  'default-role'?: string;
  'invite-lifetime-minutes'?: string;
  'password-stdin'?: boolean;
  confirm?: boolean;
  'body-stdin'?: boolean;
  'mention-bot'?: string;
  'mention-label'?: string;
};
type Rpc = <T>(method: string, args: Record<string, unknown>) => Promise<T>;
const usage = (): never => {
  throw new CliLiveError('usage', 'team-command-invalid');
};
async function secret(io: BotCreateCliIo): Promise<string> {
  if (!io.readStdin) throw new CliLiveError('usage', 'password-stdin-required');
  return (await io.readStdin()).replace(/\r?\n$/u, '');
}

function secretJson<T>(schema: z.ZodType<T>, text: string): T {
  try {
    return schema.parse(JSON.parse(text));
  } catch {
    throw new CliLiveError('usage', 'password-input-invalid');
  }
}

const memberRow = z.object({ humanId: z.string(), username: z.string() });

async function expectedRoleRevision(
  rpc: Rpc,
  roleId: string,
  raw: string | undefined,
): Promise<number> {
  if (raw !== undefined) {
    const revision = roleRevisionSchema.safeParse(Number(raw));
    if (!/^\d+$/u.test(raw) || !revision.success)
      throw new CliLiveError(
        'usage',
        '--expected-revision must be the positive integer from roles list.',
      );
    return revision.data;
  }
  const roles = parseHostRoleRevisions(await rpc('roles', {}));
  if (!roles) throw new CliLiveError('host-protocol-error', 'role-response-invalid');
  const role = roles.find((item) => item.roleId === roleId);
  if (!role) throw new CliLiveError('role-not-found', 'role-not-found');
  return role.revision;
}

async function memberId(username: string, rpc: Rpc, as?: string): Promise<string> {
  const mode = await readTeamMode({ call: (method, args = {}) => rpc(method, args) });
  if (as === username) return mode.viewer.humanId;
  const rows = z.array(memberRow).safeParse(await rpc('members', {}));
  if (!rows.success) throw new CliLiveError('host-protocol-error', 'member-response-invalid');
  const member = rows.data.find((row) => row.username === username);
  if (!member) throw new CliLiveError('member-not-found', 'member-not-found');
  return member.humanId;
}
const ids = (value: string): string[] =>
  value === '' ? [] : value.split(',').map((id) => id.trim());

async function passwordFile(
  path: string,
  issue: () => Promise<{ initialPassword: string; output: Record<string, unknown> }>,
): Promise<unknown> {
  let fd: number;
  try {
    fd = openSync(path, 'wx', 0o600);
  } catch {
    throw new CliLiveError('password-file-unavailable', 'password-file-unavailable');
  }
  let written = false;
  let committed = false;
  try {
    fchmodSync(fd, 0o600);
    const result = await issue();
    committed = true;
    writeFileSync(fd, result.initialPassword, 'utf8');
    written = true;
    return { ...result.output, initialPasswordFile: path };
  } catch (error) {
    if (committed)
      throw new CliLiveError(
        'initial-password-recovery-required',
        'initial-password-recovery-required',
      );
    throw error;
  } finally {
    closeSync(fd);
    if (!written) unlinkSync(path);
  }
}

export async function runTeamCommand(
  command: string,
  rest: string[],
  values: TeamValues,
  io: BotCreateCliIo,
  rpc: Rpc,
): Promise<unknown> {
  const [action, argument] = rest;
  if (command === 'speaker-policy' && !rest.length)
    return rpc('speakerPolicy', {
      ...(values['human-id'] === undefined ? {} : { humanId: values['human-id'] }),
      ...(values.topic === undefined ? {} : { topic: values.topic }),
    });
  if (command === 'bot-access') {
    if (action === 'reachable' && rest.length === 1) return rpc('reachableBots', {});
    if (action === 'access-directory' && rest.length === 1) return rpc('botAccessDirectory', {});
    if (!argument) return usage();
    if (action === 'channels' && rest.length === 2)
      return rpc('botInternalMembers', { slug: argument });
    if (action === 'access-roles' && rest.length === 2)
      return rpc('botAccessRoles', { slug: argument });
    if (action === 'visibility' && rest.length === 2)
      return rpc('botVisibility', { slug: argument });
    if (action === 'visibility-set' && rest.length === 2) {
      if (Boolean(values.private) === (values.public !== undefined)) return usage();
      const [kind, ...parts] = (values.public ?? '').split(':');
      if (
        !values.private &&
        (!['everyone', 'roles', 'members'].includes(kind!) ||
          parts.length !== (kind === 'everyone' ? 0 : 1))
      )
        return usage();
      const audience =
        kind === 'everyone' && !parts.length
          ? { kind }
          : kind === 'roles' && parts.length === 1
            ? { kind, roleIds: ids(parts[0]!) }
            : { kind, humanIds: ids(parts[0] ?? '') };
      const visibility = botVisibilitySchema.safeParse(
        values.private ? { kind: 'private' } : { kind: 'public', audience },
      );
      if (!visibility.success) return usage();
      return rpc('botVisibilitySet', {
        slug: argument,
        visibility: visibility.data,
        ...(values.preview ? { confirm: false } : values.confirm ? { confirm: true } : {}),
      });
    }
    if (action === 'switches' && rest.length === 2) {
      const patch: Record<string, boolean> = {};
      for (const [flag, key] of [
        ['proactive-dms', 'proactiveDms'],
        ['join-channels', 'joinPrincipalChannels'],
        ['speaker-context', 'speakerContext'],
      ] as const) {
        const v = values[flag];
        if (v === undefined) continue;
        if (v !== 'on' && v !== 'off') return usage();
        patch[key] = v === 'on';
      }
      return rpc('botSwitches', { slug: argument, ...patch });
    }
    if (action === 'proactive-opt-out' && rest.length === 3 && ['on', 'off'].includes(rest[2]!))
      return rpc('botProactiveOptOut', { slug: argument, optOut: rest[2] === 'on' });
    return usage();
  }
  if (command === 'spaces') {
    const audience = () => {
      const value = values.audience;
      if (value === 'everyone') return { kind: 'everyone' as const };
      const [kind, ...parts] = (value ?? '').split(':');
      if (parts.length !== 1 || !parts[0]) return usage();
      const members = ids(parts[0]);
      const parsed = spaceAudienceSchema.safeParse(
        kind === 'roles' ? { kind, roleIds: members } : { kind, humanIds: members },
      );
      if (!parsed.success) return usage();
      return parsed.data;
    };
    if (action === 'list' && rest.length === 1) return rpc('spaces', {});
    if (action === 'audience-directory' && rest.length === 1)
      return rpc('spaceAudienceDirectory', {});
    if (action === 'create' && rest.length === 1 && values.name && values.audience)
      return rpc('spaceCreate', { name: values.name, audience: audience() });
    if (
      action === 'update' &&
      argument &&
      rest.length === 2 &&
      (values.name !== undefined || values.audience !== undefined)
    )
      return rpc('spaceUpdate', {
        spaceId: argument,
        ...(values.name === undefined ? {} : { name: values.name }),
        ...(values.audience === undefined ? {} : { audience: audience() }),
      });
    if (action === 'delete' && argument && rest.length === 2) {
      if (!values.confirm) throw new CliLiveError('confirm-required', 'confirm-required');
      return rpc('spaceDelete', { spaceId: argument, confirm: true });
    }
    return usage();
  }
  if (command === 'models' && action === 'allowed' && rest.length === 1)
    return rpc('modelsAllowed', {});
  if (command === 'usage' && action === 'members' && rest.length === 1) {
    const period = values.period ?? 'today';
    if (!['today', 'week', 'month', 'quarter'].includes(period)) return usage();
    return rpc('usageByMember', { period });
  }
  if (command === 'audit') {
    if (action === 'verify' && rest.length === 1) return rpc('auditVerify', {});
    if (action === 'list' && rest.length === 1) {
      const limit = values.limit === undefined ? undefined : Number(values.limit);
      if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1 || limit > 200))
        return usage();
      return rpc('auditLog', {
        ...(values.after === undefined ? {} : { after: values.after }),
        ...(limit === undefined ? {} : { limit }),
      });
    }
    return usage();
  }
  if (command === 'private') {
    if (action === 'list' && rest.length === 1) {
      if (values.kind !== undefined && !privateKindSchema.safeParse(values.kind).success)
        return usage();
      if (values.member !== undefined && values.member.length !== 1) return usage();
      return rpc('privateObjects', {
        ...(values.kind === undefined ? {} : { kind: values.kind }),
        ...(values.member?.[0] === undefined ? {} : { username: values.member[0] }),
      });
    }
    if (action === 'open' && rest.length === 3 && privateKindSchema.safeParse(argument).success)
      return rpc('privateContentOpen', {
        kind: argument,
        objectId: rest[2],
        ...(values.reason === undefined ? {} : { reason: values.reason }),
      });
    if (action === 'page' && rest.length === 2 && argument && values.before)
      return rpc('privateContentPage', { viewId: argument, before: values.before });
    return usage();
  }
  if (command === 'roles') {
    if (action === 'bot-scope-set' && argument && rest.length === 2) {
      const revision = values['expected-revision'];
      const set = values.set;
      const expectedEditableBotsRevision = values['expected-editable-bots-revision'];
      const scope =
        set === 'all' && expectedEditableBotsRevision === undefined
          ? { kind: 'all' }
          : set?.startsWith('selected:') &&
              expectedEditableBotsRevision !== undefined &&
              /^[a-f0-9]{64}$/u.test(expectedEditableBotsRevision)
            ? {
                kind: 'selected',
                botSlugs: ids(set.slice('selected:'.length)),
                expectedEditableBotsRevision,
              }
            : undefined;
      if (revision === undefined || scope === undefined) return usage();
      return rpc('roleBotScopeSet', {
        roleId: argument,
        expectedRevision: await expectedRoleRevision(rpc, argument, revision),
        scope,
      });
    }
    if (values['expected-editable-bots-revision'] !== undefined) return usage();
    if (action !== 'update' && values['expected-revision'] !== undefined) return usage();
    if (action === 'channels' && argument && rest.length === 2)
      return rpc('roleChannels', { roleId: argument });
    if (action === 'bot-scope' && argument && rest.length === 2)
      return rpc('roleBotScope', { roleId: argument });
    const providers = values['model-providers'];
    if (values.models === 'all' && providers !== undefined) return usage();
    const accounts = values['engine-accounts'];
    const accountGrants: { engineAccounts?: string[] } =
      accounts === undefined ? {} : { engineAccounts: ids(accounts) };
    const models =
      values.models === 'all'
        ? { kind: 'all', ...accountGrants }
        : values.models === undefined && providers === undefined && accounts === undefined
          ? undefined
          : {
              kind: 'only',
              routes: ids(values.models ?? ''),
              ...(providers === undefined ? {} : { providers: ids(providers) }),
              ...accountGrants,
            };
    if ((action === 'create' || action === 'update') && accountGrants.engineAccounts?.length)
      io.stderr(`tobs: ${ENGINE_GRANT_NOTE}`);
    if (action === 'conflicts' && argument && rest.length === 2)
      return rpc('roleConflicts', { username: argument });
    if (action === 'effective' && rest.length <= 2)
      return rpc('memberPermissions', argument === undefined ? {} : { username: argument });
    if (action === 'list' && rest.length === 1) return rpc('roles', {});
    if (action === 'catalog' && rest.length === 1) return rpc('permissionCatalog', {});
    if (action === 'create' && rest.length === 1 && values.name && values.permissions !== undefined)
      return rpc('roleCreate', {
        name: values.name,
        permissions: ids(values.permissions),
        ...(values.deny === undefined ? {} : { denied: ids(values.deny) }),
        ...(values['policy-stdin']
          ? { policy: secretJson(rolePolicySchema, await secret(io)) }
          : {}),
        ...(models === undefined ? {} : { models }),
      });
    if (
      action === 'update' &&
      argument &&
      rest.length === 2 &&
      (values.name !== undefined ||
        values.permissions !== undefined ||
        values.deny !== undefined ||
        models !== undefined ||
        values['policy-stdin'])
    ) {
      const policy = values['policy-stdin']
        ? secretJson(rolePolicySchema, await secret(io))
        : undefined;
      const precondition: HostRoleUpdatePrecondition = {
        roleId: argument,
        expectedRevision: await expectedRoleRevision(rpc, argument, values['expected-revision']),
      };
      return rpc('roleUpdate', {
        ...precondition,
        ...(policy === undefined ? {} : { policy }),
        ...(models === undefined ? {} : { models }),
        ...(values.name === undefined ? {} : { name: values.name }),
        ...(values.permissions === undefined ? {} : { permissions: ids(values.permissions) }),
        ...(values.deny === undefined ? {} : { denied: ids(values.deny) }),
      });
    }
    if (action === 'delete' && argument && rest.length === 2) {
      if (!values.confirm) throw new CliLiveError('confirm-required', 'confirm-required');
      return rpc('roleDelete', { roleId: argument });
    }
    return usage();
  }
  if (command === 'devices') {
    const username = values.member?.[0];
    if (rest.length || !username || values.member?.length !== 1) return usage();
    const humanId = await memberId(username, rpc, values.as);
    return values.revoke === undefined
      ? rpc('memberDevices', { humanId })
      : rpc('memberDeviceRevoke', { humanId, grantId: values.revoke });
  }
  if (command === 'member-engine-policy-set') {
    if (rest.length !== 1 || (action !== 'on' && action !== 'off')) return usage();
    return rpc('teamMemberEnginePolicySet', { allowed: action === 'on' });
  }
  if (command === 'team-mode') {
    if (action === 'owner-sign-in' && rest.length === 2) {
      const username = values.username;
      const readPassword = values['password-stdin'] === true;
      if (argument === 'status' && username === undefined && !readPassword && !values.confirm)
        return rpc('ownerPasswordSignIn', {});
      if (argument === 'off' && username === undefined && !readPassword)
        return rpc('ownerPasswordSignInSet', { enabled: false });
      if (argument !== 'on' || (username !== undefined) !== readPassword) return usage();
      if (!values.confirm)
        throw new CliLiveError('confirm-required', 'Enabling Owner sign-in requires --confirm.');
      return rpc('ownerPasswordSignInSet', {
        enabled: true,
        ...(username === undefined ? {} : { username, password: await secret(io) }),
      });
    }
    if (
      action === 'transfer-owner' &&
      argument &&
      rest.length === 2 &&
      values['password-stdin'] &&
      values.confirm
    ) {
      const humanId = await memberId(argument, rpc, values.as);
      return rpc('ownerTransfer', { humanId, password: await secret(io) });
    }

    if (action === 'status' && rest.length === 1) {
      const mode = await readTeamMode({ call: (method, args = {}) => rpc(method, args) });
      if (mode.enabled && mode.memberEnginePolicy?.blocked === false)
        io.stderr(`tobs: ${ENGINE_ALLOWED_NOTE}`);
      return mode;
    }
    if ((action === 'on' || action === 'off') && rest.length === 1)
      return rpc('teamModeSet', { enabled: action === 'on' });
    if (action === 'member-settings' && rest.length === 1) {
      const lifetime = values['invite-lifetime-minutes'];
      const defaultRoleId = values['default-role'];
      if (lifetime === undefined && defaultRoleId === undefined) return usage();
      if (lifetime !== undefined && !/^\d+$/u.test(lifetime)) return usage();
      return setTeamMemberSettings(
        { call: (method, args = {}) => rpc(method, args) },
        {
          ...(lifetime === undefined ? {} : { inviteLifetimeMinutes: Number(lifetime) }),
          ...(defaultRoleId === undefined ? {} : { defaultRoleId }),
        },
      );
    }
    if (action === 'owner-password' && values['password-stdin'] && rest.length === 1) {
      const signOut = values['sign-out-others'];
      if (signOut !== undefined && signOut !== 'true' && signOut !== 'false') return usage();
      if (signOut === 'true' && !values.confirm)
        throw new CliLiveError('confirm-required', 'Signing out other devices requires --confirm.');
      const text = await secret(io);
      const input = text.startsWith('{')
        ? secretJson(z.object({ password: z.string(), current: z.string().optional() }), text)
        : { password: text };
      return rpc('teamOwnerPasswordSet', {
        ...input,
        ...(signOut === undefined ? {} : { signOutOthers: signOut === 'true' }),
      });
    }
    if (
      action === 'insecure-http' &&
      rest.length === 2 &&
      (argument === 'on' || argument === 'off') &&
      values.confirm
    )
      return rpc('teamInsecureHttpSet', { allowed: argument === 'on' });
    return usage();
  }
  if (command === 'members') {
    if (action === 'roles' && argument && rest.length === 2 && values.set !== undefined)
      return rpc('memberRolesSet', {
        humanId: await memberId(argument, rpc, values.as),
        roleIds: ids(values.set),
      });
    if (action === 'list' && rest.length === 1) return rpc('members', {});
    if (action === 'pairing-offer' && rest.length === 1) return rpc('memberPairingOffer', {});
    if (action === 'invite' && argument && rest.length === 2) {
      const members = z
        .array(z.object({ username: z.string(), humanId: z.string() }))
        .parse(await rpc('members', {}));
      const member = members.find((entry) => entry.username === argument);
      if (!member) throw new CliLiveError('member-not-found', 'member-not-found');
      return rpc('memberInvitation', { humanId: member.humanId });
    }
    if (
      (action === 'password' || action === 'change-password') &&
      rest.length === 1 &&
      values['password-stdin']
    ) {
      const signOut = values['sign-out-others'];
      if (signOut !== undefined && signOut !== 'true' && signOut !== 'false') return usage();
      const input = secretJson(
        z.object({ current: z.string(), next: z.string() }),
        await secret(io),
      );
      return rpc('memberPasswordChange', { ...input, signOutOthers: signOut !== 'false' });
    }
    if ((action === 'deactivate' || action === 'reactivate') && argument && rest.length === 2)
      return rpc(action === 'deactivate' ? 'memberDeactivate' : 'memberReactivate', {
        humanId: await memberId(argument, rpc, values.as),
      });
    if (action === 'transfer' && argument && rest.length === 2) {
      const humanId = await memberId(argument, rpc, values.as);
      if (values.preview) return rpc('memberTransferPreview', { humanId });
      if (!values.to) return usage();
      return rpc('memberTransfer', {
        humanId,
        toHumanId: await memberId(values.to, rpc, values.as),
      });
    }
    if (action === 'purge' && argument && rest.length === 2) {
      const humanId = await memberId(argument, rpc, values.as);
      if (values.preview) return rpc('memberPurgePreview', { humanId });
      if (!values.confirm) throw new CliLiveError('confirm-required', 'confirm-required');
      if (!values['token-stdin']) return usage();
      return rpc('memberPurgeConfirm', { humanId, token: await secret(io), username: argument });
    }
    if (
      action === 'reset-password' &&
      argument &&
      rest.length === 2 &&
      values['initial-password-file']
    )
      return passwordFile(values['initial-password-file'], async () => {
        const members = z
          .array(z.object({ username: z.string(), humanId: z.string() }))
          .parse(await rpc('members', {}));
        const member = members.find((entry) => entry.username === argument);
        if (!member) throw new CliLiveError('member-not-found', 'member-not-found');
        const result = z
          .object({ initialPassword: z.string() })
          .parse(await rpc('memberPasswordReset', { humanId: member.humanId }));
        return { initialPassword: result.initialPassword, output: { humanId: member.humanId } };
      });
    if (
      action === 'create' &&
      rest.length === 1 &&
      values.username &&
      values['display-name'] &&
      values['initial-password-file']
    ) {
      return passwordFile(values['initial-password-file'], async () => {
        const result = z
          .object({
            member: z.unknown(),
            initialPassword: z.string(),
            isolation: z.enum(['trial', 'enforced']).default('trial'),
          })
          .parse(
            await rpc('memberCreate', {
              username: values.username,
              displayName: values['display-name'],
              ...(values['role-ids'] === undefined ? {} : { roleIds: ids(values['role-ids']) }),
            }),
          );
        return {
          initialPassword: result.initialPassword,
          output: { member: result.member, isolation: result.isolation },
        };
      });
    }
    return usage();
  }
  if (command === 'team-directory' && rest.length === 0) return rpc('teamDirectory', {});
  if (command === 'dm' && rest.length === 0 && values['human-id'])
    return rpc('humanDm', { humanId: values['human-id'] });
  if (command === 'dm' && rest.length === 1) return rpc('humanDmByUsername', { username: action });
  if (command === 'channels') {
    if (rest.length === 0) return rpc('channels', channelListArgs(values));
    if (action === 'workbench' && rest.length === 1) return rpc('channelWorkbenchDirectory', {});
    if (action === 'send' && argument && rest.length === 2 && values['body-stdin']) {
      const body = await io.readStdin?.();
      if (!body?.trim()) return usage();
      const botSlug = values['mention-bot'];
      const label = values['mention-label'];
      if (botSlug !== undefined || label !== undefined) {
        if (!botSlug || !label?.trim()) return usage();
        return rpc('channelSend', {
          channelId: argument,
          body: `@${label} ${body}`,
          mentions: [{ botSlug, label, start: 0, end: label.length + 1 }],
        });
      }
      return rpc('channelSend', { channelId: argument, body });
    }
    if (action === 'roles' && argument && rest.length === 2)
      return rpc('channelRoleDirectory', { channelId: argument });
    if (action === 'bots' && argument) {
      const botSlug = rest[2];
      const { audience, 'block-human': block, 'unblock-human': unblock } = values;
      const updates = [audience, block, unblock].filter((value) => value !== undefined);
      if (rest.length === 2 && updates.length === 0)
        return rpc('channelBotSettings', { channelId: argument });
      if (!botSlug || rest.length !== 3 || updates.length !== 1) return usage();
      if (audience !== undefined) {
        const parsed = channelBotAudienceSchema.safeParse(
          audience.startsWith('roles:')
            ? { kind: 'roles', roleIds: ids(audience.slice(6)) }
            : { kind: audience },
        );
        if (!parsed.success) return usage();
        return rpc('channelBotSettings', {
          channelId: argument,
          botSlug,
          change: { kind: 'audience', audience: parsed.data },
        });
      }
      const humanId = block ?? unblock;
      if (!humanId) return usage();
      return rpc('channelBotSettings', {
        channelId: argument,
        botSlug,
        change: { kind: 'block', humanId, blocked: block !== undefined },
      });
    }
    if (action === 'get' && argument && rest.length === 2)
      return rpc('channelGet', { channelId: argument });
    if (action === 'access' && argument && rest.length === 2)
      return rpc('channelAccessState', { channelId: argument });
    if (action === 'visibility' && argument && rest.length === 3) {
      const value = rest[2]!;
      const parsed = channelVisibilitySchema.safeParse(
        value.startsWith('roles:')
          ? { kind: 'roles', roleIds: ids(value.slice(6)) }
          : { kind: value },
      );
      if (!parsed.success) return usage();
      return rpc('channelVisibilitySet', { channelId: argument, visibility: parsed.data });
    }
    if (action === 'admins' && argument && rest.length === 2 && values.set !== undefined)
      return rpc('channelAdminsSet', { channelId: argument, humanIds: ids(values.set) });
    if (action === 'member-candidates' && argument && rest.length === 2)
      return rpc('channelMemberCandidates', {
        channelId: argument,
        ...(values.query === undefined ? {} : { query: values.query }),
      });
    if (action === 'add-member' && argument && rest.length === 3)
      return rpc('channelHumanAdd', { channelId: argument, humanId: rest[2] });
    if (action === 'remove-member' && argument && rest.length === 3)
      return values.preview
        ? rpc('channelHumanRemovalPreview', { channelId: argument, humanId: rest[2] })
        : rpc('channelHumanRemove', {
            channelId: argument,
            humanId: rest[2],
            operationKey: values['operation-key'] ?? randomUUID(),
          });
    if (action === 'description' && argument && rest.length === 2 && values['body-stdin'])
      return rpc('channelDescriptionSet', {
        channelId: argument,
        description: (await io.readStdin?.()) ?? '',
      });
    if (action === 'policy' && argument && rest.length === 2) {
      const snapshot = z
        .object({ policy: channelPolicySchema, policyRevision: channelPolicyRevisionSchema })
        .parse(await readChannel({ call: (method, args = {}) => rpc(method, args) }, argument));
      const patch = {
        ...(values['add-members'] === undefined ? {} : { addMembers: values['add-members'] }),
        ...(values.post === undefined ? {} : { post: values.post }),
        ...(values['mention-all'] === undefined ? {} : { mentionAll: values['mention-all'] }),
        ...(values['wake-bot'] === undefined ? {} : { wakeBot: values['wake-bot'] }),
        ...(values['see-approvals'] === undefined ? {} : { seeApprovals: values['see-approvals'] }),
        ...(values['decide-approvals'] === undefined
          ? {}
          : { decideApprovals: values['decide-approvals'] }),
        ...(values['add-bots'] === undefined ? {} : { addBots: values['add-bots'] }),
        ...(values['edit-details'] === undefined ? {} : { editDetails: values['edit-details'] }),
      };
      const change = Object.keys(patch).length > 0 || values['use-channel-approvals'];
      if (!values['policy-stdin'] && !change)
        return { ...snapshot, approvalPolicy: channelApprovalPolicy(snapshot.policy.approvalMode) };
      if (values['policy-stdin'] && change) return usage();
      const policy = values['policy-stdin']
        ? { success: true as const, data: secretJson(channelPolicyInputSchema, await secret(io)) }
        : channelPolicySchema.safeParse({
            ...snapshot.policy,
            ...(values['use-channel-approvals'] ? { approvalMode: 'channel' } : {}),
            everyone: { ...snapshot.policy.everyone, ...patch },
          });
      if (!policy.success) return usage();
      return rpc('channelPolicySet', {
        channelId: argument,
        policy: policy.data,
        expectedRevision: snapshot.policyRevision,
      });
    }
    if (
      action === 'set-public' &&
      argument &&
      rest.length === 3 &&
      (rest[2] === 'on' || rest[2] === 'off')
    )
      return rpc('channelPublicSet', { channelId: argument, public: rest[2] === 'on' });
  }
  return usage();
}

import { botVisibilitySchema, rolePolicySchema } from '../../team-policy/bot-contract.js';
import { channelBotChangeSchema } from '../../team-policy/channel-contract.js';
import { WorkspaceGrantError } from '../../workspaces/grants.js';
import { spaceAudienceSchema } from '../../workspaces/spaces.js';
import {
  roleModelsSchema,
  roleRevisionSchema,
  PERMISSION_CATALOG,
} from '../../team-policy/permissions.js';
import {
  channelVisibilitySchema,
  channelPolicyWriteSchema,
  channelPolicyRevisionSchema,
} from '../../team-policy/channel-contract.js';
import { ContentPurgeError } from '../../purge/contracts.js';
import { z } from 'zod';
import type { HumanContext } from '../../humans/context.js';
import type { BridgeResult } from '../../bridge/method-utils.js';
import { TeamError } from '../../team-policy/error.js';
import { type TeamService } from '../../team/service.js';
import { TEAM_INVITATION_LIFETIME } from '@botharness/host-protocol/team-member-settings';

const memberSettingsPatchSchema = z
  .strictObject({
    inviteLifetimeMinutes: z
      .int()
      .min(TEAM_INVITATION_LIFETIME.min)
      .max(TEAM_INVITATION_LIFETIME.max)
      .optional(),
    defaultRoleId: z.string().min(1).optional(),
  })
  .refine(({ inviteLifetimeMinutes, defaultRoleId }) => {
    return inviteLifetimeMinutes !== undefined || defaultRoleId !== undefined;
  });

const channelHumanSchema = z.object({
  channelId: z.string().min(1),
  humanId: z.string().min(1),
});

export function createTeamBridge(
  human: HumanContext,
  team: TeamService | undefined,
  currentOwnerDeviceId?: string,
) {
  const call = async <T>(
    run: (service: TeamService) => T | Promise<T>,
  ): Promise<BridgeResult<T>> => {
    try {
      if (!team) throw new TeamError('unavailable');
      const value = await run(team);
      await team.accessSettled();
      return { ok: true, value };
    } catch (error) {
      const code =
        error instanceof TeamError ||
        error instanceof ContentPurgeError ||
        error instanceof WorkspaceGrantError
          ? error.code
          : error instanceof z.ZodError
            ? 'invalid-input'
            : 'internal';
      return {
        ok: false,
        error: {
          code,
          message: error instanceof WorkspaceGrantError ? error.message : code,
          ...(error instanceof TeamError && error.details ? { details: error.details } : {}),
        },
      };
    }
  };
  return {
    botAccessDirectory: (_payload: unknown) =>
      call((service) => [
        ...service.botRoleAccess.directory(human),
        ...service.privateAccess.workbenchForeignBots(human),
      ]),
    channelWorkbenchDirectory: (_payload: unknown) =>
      call((service) => service.privateAccess.workbenchChannels(human)),
    botAccessRoles: (payload: unknown) =>
      call((service) => {
        const { slug } = z
          .object({ slug: z.string().min(1) })
          .strict()
          .parse(payload);
        return service.botRoleAccess.botRoles(human, slug);
      }),
    roleChannels: (payload: unknown) =>
      call((service) => {
        const { roleId } = z.strictObject({ roleId: z.string().min(1) }).parse(payload);
        return service.channelAccess.roleChannels(human, roleId);
      }),
    botInternalMembers: (payload: unknown) =>
      call((service) => {
        const { slug } = z.strictObject({ slug: z.string().min(1) }).parse(payload);
        return service.botRoleAccess.internalMembers(human, slug);
      }),
    roleBotScope: (payload: unknown) =>
      call((service) => {
        const { roleId } = z
          .object({ roleId: z.string().min(1) })
          .strict()
          .parse(payload);
        return service.botRoleAccess.scope(human, roleId);
      }),
    roleBotScopeSet: (payload: unknown) =>
      call((service) => {
        const patch = z
          .object({
            roleId: z.string().min(1),
            expectedRevision: roleRevisionSchema,
            scope: z.discriminatedUnion('kind', [
              z.object({ kind: z.literal('all') }).strict(),
              z
                .object({
                  kind: z.literal('selected'),
                  botSlugs: z.string().min(1).array(),
                  expectedEditableBotsRevision: z.string().regex(/^[a-f0-9]{64}$/u),
                })
                .strict(),
            ]),
          })
          .strict()
          .parse(payload);
        return service.botRoleAccess.setScope(human, patch);
      }),
    botVisibility: (payload: unknown) =>
      call((service) =>
        service.bots.view(human, z.object({ slug: z.string() }).parse(payload).slug),
      ),
    botVisibilitySet: (payload: unknown) =>
      call((service) => {
        const p = z
          .object({
            slug: z.string(),
            visibility: botVisibilitySchema,
            confirm: z.boolean().optional(),
          })
          .strict()
          .parse(payload);
        return service.setBotVisibility(human, p.slug, p.visibility, p.confirm);
      }),
    botSwitches: (payload: unknown) =>
      call((service) => {
        const { slug, ...patch } = z
          .object({
            slug: z.string(),
            proactiveDms: z.boolean().optional(),
            joinPrincipalChannels: z.boolean().optional(),
            speakerContext: z.boolean().optional(),
          })
          .strict()
          .parse(payload);
        return service.bots.switches(human, slug, {
          ...(patch.proactiveDms === undefined ? {} : { proactiveDms: patch.proactiveDms }),
          ...(patch.joinPrincipalChannels === undefined
            ? {}
            : { joinPrincipalChannels: patch.joinPrincipalChannels }),
          ...(patch.speakerContext === undefined ? {} : { speakerContext: patch.speakerContext }),
        });
      }),
    reachableBots: (_payload: unknown) => call((service) => service.bots.reachable(human)),
    botProactiveOptOut: (payload: unknown) =>
      call((service) => {
        const p = z.object({ slug: z.string(), optOut: z.boolean() }).strict().parse(payload);
        return service.bots.optOut(human, p.slug, p.optOut);
      }),
    memberPermissions: (payload: unknown) =>
      call((service) => {
        const p = z
          .object({ humanId: z.string().optional(), username: z.string().optional() })
          .strict()
          .parse(payload);
        const id =
          p.humanId ?? (p.username ? service.memberByUsername(p.username)?.humanId : human.humanId);
        if (!id) throw new TeamError('member-not-found');
        return service.roles.effective(human, id);
      }),
    roleConflicts: (payload: unknown) =>
      call((service) => {
        const p = z
          .object({ humanId: z.string().optional(), username: z.string().optional() })
          .strict()
          .parse(payload);
        const id =
          p.humanId ?? (p.username ? service.memberByUsername(p.username)?.humanId : undefined);
        if (!id) throw new TeamError('member-not-found');
        return service.speakerPolicy.conflicts(human, id);
      }),
    speakerPolicy: (payload: unknown) =>
      call((service) => {
        const p = z
          .object({ humanId: z.string().optional(), topic: z.string().optional() })
          .strict()
          .parse(payload);
        if (p.humanId && p.humanId !== human.humanId)
          service.roles.require(human, 'members.manage', 'roles.manage');
        return service.speakerPolicy.forHuman(p.humanId ?? human.humanId, p.topic);
      }),
    privateObjects: (payload: unknown) =>
      call((service) => service.privateAccess.objects(human, payload)),
    privateContentOpen: (payload: unknown) =>
      call((service) => service.privateAccess.open(human, payload)),
    privateContentPage: (payload: unknown) =>
      call((service) => service.privateAccess.page(human, payload)),
    auditLog: (payload: unknown) => call((service) => service.privateAccess.log(human, payload)),
    auditVerify: (_payload: unknown) => call((service) => service.privateAccess.verify(human)),
    spaceAudienceDirectory: (_payload: unknown) =>
      call((service) => service.spaceAudienceDirectory(human)),
    spaces: (_payload: unknown) => call((service) => service.spaces.list(human)),
    spaceCreate: (payload: unknown) =>
      call((service) => {
        const { name, audience } = z
          .object({ name: z.string(), audience: spaceAudienceSchema })
          .strict()
          .parse(payload);
        return service.spaces.create(human, name, audience);
      }),
    spaceUpdate: (payload: unknown) =>
      call((service) => {
        const { spaceId, ...patch } = z
          .object({
            spaceId: z.string(),
            name: z.string().optional(),
            audience: spaceAudienceSchema.optional(),
          })
          .strict()
          .parse(payload);
        return service.spaces.update(human, spaceId, {
          ...(patch.name === undefined ? {} : { name: patch.name }),
          ...(patch.audience === undefined ? {} : { audience: patch.audience }),
        });
      }),
    spaceDelete: (payload: unknown) =>
      call((service) => {
        const { spaceId, confirm } = z
          .object({ spaceId: z.string(), confirm: z.literal(true) })
          .strict()
          .parse(payload);
        return service.spaces.delete(human, spaceId, confirm);
      }),
    teamMode: (_payload: unknown) => call((service) => service.modeStatus(human)),
    teamMemberEnginePolicySet: (payload: unknown) =>
      call((service) =>
        service.setMemberEnginePolicy(
          human,
          z.object({ allowed: z.boolean() }).strict().parse(payload).allowed,
        ),
      ),
    teamModeSet: (payload: unknown) =>
      call((service) =>
        service.setMode(human, z.object({ enabled: z.boolean() }).parse(payload).enabled),
      ),
    teamMemberSettingsSet: (payload: unknown) =>
      call((service) => {
        const { inviteLifetimeMinutes, defaultRoleId } = memberSettingsPatchSchema.parse(payload);
        return service.setMemberSettings(human, {
          ...(inviteLifetimeMinutes === undefined ? {} : { inviteLifetimeMinutes }),
          ...(defaultRoleId === undefined ? {} : { defaultRoleId }),
        });
      }),
    ownerPasswordSignIn: (_payload: unknown) =>
      call((service) => service.ownerPasswordSignIn(human)),
    ownerPasswordSignInSet: (payload: unknown) =>
      call((service) =>
        service.ownerPasswordSignInSet(
          human,
          z
            .object({
              enabled: z.boolean(),
              username: z.string().max(32).optional(),
              password: z.string().max(1024).optional(),
            })
            .strict()
            .parse(payload),
        ),
      ),
    teamOwnerPasswordSet: (payload: unknown) =>
      call((service) => {
        const { password, current, signOutOthers } = z
          .object({
            password: z.string().max(1024),
            current: z.string().max(1024).optional(),
            signOutOthers: z.boolean().optional(),
          })
          .parse(payload);
        return service.setOwnerPassword(human, password, current, {
          ...(signOutOthers === undefined ? {} : { signOutOthers }),
          ...(currentOwnerDeviceId === undefined ? {} : { currentDeviceId: currentOwnerDeviceId }),
        });
      }),
    teamInsecureHttpSet: (payload: unknown) =>
      call((service) =>
        service.setInsecureHttp(human, z.object({ allowed: z.boolean() }).parse(payload).allowed),
      ),
    permissionCatalog: (_payload: unknown) =>
      call(() => PERMISSION_CATALOG.map((entry) => ({ ...entry }))),
    modelsAllowed: (_payload: unknown) => call((service) => service.roles.modelsAllowed(human)),
    roles: (_payload: unknown) => call((service) => service.roles.list(human)),
    roleCreate: (payload: unknown) =>
      call((service) => {
        const { name, permissions, denied, models, policy } = z
          .object({
            name: z.string(),
            permissions: z.array(z.string()),
            denied: z.array(z.string()).optional(),
            models: roleModelsSchema.optional(),
            policy: rolePolicySchema.optional(),
          })
          .parse(payload);
        return service.roles.create(human, name, permissions, models, policy, denied);
      }),
    roleUpdate: (payload: unknown) =>
      call((service) => {
        const { roleId, ...patch } = z
          .object({
            roleId: z.string(),
            expectedRevision: roleRevisionSchema.optional(),
            name: z.string().optional(),
            permissions: z.array(z.string()).optional(),
            denied: z.array(z.string()).optional(),
            models: roleModelsSchema.optional(),
            policy: rolePolicySchema.optional(),
          })
          .parse(payload);
        return service.roles.update(human, roleId, {
          ...(patch.expectedRevision === undefined
            ? {}
            : { expectedRevision: patch.expectedRevision }),
          ...(patch.denied === undefined ? {} : { denied: patch.denied }),
          ...(patch.policy === undefined ? {} : { policy: patch.policy }),
          ...(patch.models === undefined ? {} : { models: patch.models }),
          ...(patch.name === undefined ? {} : { name: patch.name }),
          ...(patch.permissions === undefined ? {} : { permissions: patch.permissions }),
        });
      }),
    roleDelete: (payload: unknown) =>
      call((service) =>
        service.roles.delete(human, z.object({ roleId: z.string() }).parse(payload).roleId),
      ),
    memberRolesSet: (payload: unknown) =>
      call((service) => {
        const { humanId, roleIds } = z
          .object({ humanId: z.string(), roleIds: z.array(z.string()) })
          .parse(payload);
        return service.roles.set(human, humanId, roleIds);
      }),
    memberDevices: (payload: unknown, currentGrantId?: string) =>
      call((service) =>
        service.memberDevices(
          human,
          z.object({ humanId: z.string() }).parse(payload).humanId,
          currentGrantId,
        ),
      ),
    memberDeviceRevoke: (payload: unknown) =>
      call((service) => {
        const { humanId, grantId } = z
          .object({ humanId: z.string(), grantId: z.string() })
          .parse(payload);
        return service.memberDeviceRevoke(human, humanId, grantId);
      }),
    ownerTransfer: (payload: unknown) =>
      call((service) => {
        const { humanId, password } = z
          .object({ humanId: z.string(), password: z.string().max(1024) })
          .parse(payload);
        return service.transferOwner(human, humanId, password);
      }),
    members: (_payload: unknown) => call((service) => service.members(human)),
    memberCreate: (payload: unknown) =>
      call((service) => {
        const { username, displayName, roleIds } = z
          .object({
            username: z.string(),
            displayName: z.string(),
            roleIds: z.array(z.string()).optional(),
          })
          .parse(payload);
        return service.createMember(human, username, displayName, roleIds);
      }),
    memberInvitation: (payload: unknown) =>
      call((service) =>
        service.invitation(human, z.object({ humanId: z.string().min(1) }).parse(payload).humanId),
      ),
    memberPairingOffer: (_payload: unknown) => call((service) => service.pairingOffer(human)),
    memberPasswordReset: (payload: unknown) =>
      call((service) =>
        service.resetPassword(
          human,
          z.object({ humanId: z.string().min(1) }).parse(payload).humanId,
        ),
      ),
    memberPasswordChange: (payload: unknown) =>
      call((service) => {
        const { current, next, signOutOthers } = z
          .object({
            current: z.string().max(1024),
            next: z.string().max(1024),
            signOutOthers: z.boolean().optional(),
          })
          .parse(payload);
        return service.changePassword(human, current, next, signOutOthers);
      }),
    memberDeactivate: (payload: unknown) =>
      call((service) =>
        service.deactivate(human, z.object({ humanId: z.string().min(1) }).parse(payload).humanId),
      ),
    memberReactivate: (payload: unknown) =>
      call((service) =>
        service.reactivate(human, z.object({ humanId: z.string().min(1) }).parse(payload).humanId),
      ),
    memberTransferPreview: (payload: unknown) =>
      call((service) =>
        service.transferPreview(
          human,
          z.object({ humanId: z.string().min(1) }).parse(payload).humanId,
        ),
      ),
    memberTransfer: (payload: unknown) =>
      call((service) => {
        const { humanId, toHumanId } = z
          .object({ humanId: z.string().min(1), toHumanId: z.string().min(1) })
          .parse(payload);
        return service.transfer(human, humanId, toHumanId);
      }),
    memberPurgePreview: (payload: unknown) =>
      call((service) =>
        service.purgePreview(
          human,
          z.object({ humanId: z.string().min(1) }).parse(payload).humanId,
        ),
      ),
    memberPurgeConfirm: (payload: unknown) =>
      call((service) => {
        const { humanId, token, username } = z
          .object({ humanId: z.string().min(1), token: z.string().max(1024), username: z.string() })
          .parse(payload);
        return service.purgeConfirm(human, humanId, token, username);
      }),
    channelRoleDirectory: (payload: unknown) =>
      call((service) =>
        service.channelAccess.roleDirectory(
          human,
          z.object({ channelId: z.string().min(1) }).parse(payload).channelId,
        ),
      ),
    channelBotSettings: (payload: unknown) =>
      call((service) => {
        const p = z
          .union([
            z.strictObject({ channelId: z.string().min(1) }),
            z.strictObject({
              channelId: z.string().min(1),
              botSlug: z.string().min(1),
              change: channelBotChangeSchema,
            }),
          ])
          .parse(payload);
        return 'change' in p
          ? service.channelBots.change(human, p.channelId, p.botSlug, p.change)
          : service.channelBots.view(human, p.channelId);
      }),
    channelVisibilitySet: (payload: unknown) =>
      call((service) => {
        const { channelId, visibility } = z
          .object({ channelId: z.string().min(1), visibility: channelVisibilitySchema })
          .parse(payload);
        return service.channelAccess.visibilitySet(human, channelId, visibility);
      }),
    channelAdminsSet: (payload: unknown) =>
      call((service) => {
        const { channelId, humanIds } = z
          .object({ channelId: z.string().min(1), humanIds: z.array(z.string()).max(1000) })
          .parse(payload);
        return service.channelAccess.adminsSet(human, channelId, humanIds);
      }),
    channelPolicySet: (payload: unknown) =>
      call((service) => {
        const { channelId, policy, expectedRevision } = z
          .object({
            channelId: z.string().min(1),
            policy: channelPolicyWriteSchema,
            expectedRevision: channelPolicyRevisionSchema.optional(),
          })
          .parse(payload);
        return service.channelAccess.policySet(
          human,
          channelId,
          policy.policy,
          expectedRevision,
          policy.hasApprovalRules,
        );
      }),
    teamDirectory: (_payload: unknown) => call((service) => service.channelAccess.directory(human)),
    humanDm: (payload: unknown) =>
      call((service) =>
        service.channelAccess.dm(
          human,
          z.object({ humanId: z.string().min(1) }).parse(payload).humanId,
        ),
      ),
    humanDmByUsername: (payload: unknown) =>
      call((service) => {
        service.roles.require(human, 'dm.humans');
        const { username } = z.object({ username: z.string().min(1) }).parse(payload);
        const target = service.memberByUsername(username);
        if (!target) throw new TeamError('member-not-found');
        return service.channelAccess.dm(human, target.humanId);
      }),
    channelMemberCandidates: (payload: unknown) =>
      call((service) => {
        const { channelId, query } = z
          .object({ channelId: z.string().min(1), query: z.string().max(200).default('') })
          .parse(payload);
        return service.channelAccess.memberCandidates(human, channelId, query);
      }),
    channelHumanAdd: (payload: unknown) =>
      call((service) => {
        const { channelId, humanId } = z
          .object({ channelId: z.string().min(1), humanId: z.string().min(1) })
          .parse(payload);
        return service.channelAccess.addMember(human, channelId, humanId);
      }),
    channelHumanRemovalPreview: (payload: unknown) =>
      call((service) => {
        const { channelId, humanId } = channelHumanSchema.parse(payload);
        return service.channelAccess.removalPreview(human, channelId, humanId);
      }),
    channelHumanRemove: (payload: unknown) =>
      call((service) => {
        const { channelId, humanId, operationKey } = channelHumanSchema
          .extend({
            operationKey: z
              .string()
              .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/u)
              .optional(),
          })
          .parse(payload);
        return service.channelAccess.removeMember(human, channelId, humanId, operationKey);
      }),
    channelDescriptionSet: (payload: unknown) =>
      call((service) => {
        const { channelId, description } = z
          .object({ channelId: z.string().min(1), description: z.string().max(4096) })
          .parse(payload);
        return service.channelAccess.descriptionSet(human, channelId, description);
      }),
    channelPublicSet: (payload: unknown) =>
      call((service) => {
        const input = z
          .object({ channelId: z.string().min(1), public: z.boolean() })
          .parse(payload);
        return service.setPublic(human, input.channelId, input.public);
      }),
  };
}
export type TeamBridgeMethods = ReturnType<typeof createTeamBridge>;

import { rolePolicySchema } from './bot-contract.js';
import { z } from 'zod';

export const PERMISSION_CATALOG = [
  { id: 'members.manage', group: 'members' },
  { id: 'roles.manage', group: 'members' },
  { id: 'team.settings', group: 'members' },
  { id: 'channels.create', group: 'channels' },
  {
    id: 'channels.manageAll',
    group: 'channels',
    description:
      'Manage public and role-visible Channels. Private Channel content requires membership or an audited private view.',
  },
  { id: 'dm.humans', group: 'channels' },
  { id: 'bots.createPrivate', group: 'bots' },
  { id: 'bots.createPublic', group: 'bots' },
  { id: 'bots.manageAll', group: 'bots' },
  { id: 'bots.manageGrants', group: 'bots' },
  { id: 'models.use', group: 'compute' },
  { id: 'models.configure', group: 'compute' },
  { id: 'modelSources.manage', group: 'compute' },
  { id: 'im.bind', group: 'bots' },
  { id: 'workspaces.manageShared', group: 'compute' },
  { id: 'workspaces.createFolder', group: 'compute' },
  { id: 'approvals.opaqueTools', group: 'oversight' },
  { id: 'approvals.reviewer', group: 'oversight' },
  { id: 'usage.view', group: 'oversight' },
  { id: 'audit.view', group: 'oversight' },
  { id: 'privateContent.view', group: 'oversight' },
] as const;
export type HostPermission = (typeof PERMISSION_CATALOG)[number]['id'];
export const ALL_PERMISSIONS = PERMISSION_CATALOG.map(({ id }) => id);
export function ownerGrantedPermission(id: string): boolean {
  return (
    id === 'privateContent.view' ||
    id === 'modelSources.manage' ||
    id === 'bots.manageGrants' ||
    id === 'approvals.reviewer'
  );
}
export const ADMIN_PERMISSIONS = ALL_PERMISSIONS.filter((id) => !ownerGrantedPermission(id));
export const MEMBER_PERMISSIONS: HostPermission[] = ['dm.humans'];
const engineAccounts = z
  .array(z.string().regex(/^[^/\s]+$/u))
  .max(10000)
  .default([])
  .transform((accounts) => [...new Set(accounts)].sort());

export const roleModelsSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('all'), engineAccounts }),
  z.object({
    kind: z.literal('only'),
    engineAccounts,
    providers: z
      .array(z.string().regex(/^[^/\s]+$/u))
      .max(10000)
      .default([])
      .transform((providers) => [...new Set(providers)].sort()),
    routes: z
      .array(z.string().regex(/^[^/\s]+\/[^\s]+$/u))
      .max(10000)
      .transform((routes) => [...new Set(routes)].sort()),
  }),
]);
export type RoleModels = z.infer<typeof roleModelsSchema>;
export type RoleModelsInput = z.input<typeof roleModelsSchema>;
export type ModelsAllowed =
  | { all: true; engineAccounts?: string[] }
  | { all: false; providers: string[]; routes: string[]; engineAccounts: string[] };

export function allowsEngineAccount(allowed: ModelsAllowed, accountId: string): boolean {
  return allowed.engineAccounts?.includes(accountId) ?? allowed.all;
}

export function allowsModel(
  allowed: ModelsAllowed,
  route: { provider: string; model: string },
): boolean {
  return (
    allowed.all ||
    allowed.providers.includes(route.provider) ||
    allowed.routes.includes(`${route.provider}/${route.model}`)
  );
}

export const roleRevisionSchema = z.number().int().positive();

export const roleSchema = z.object({
  roleId: z.string(),
  name: z.string(),
  builtin: z.enum(['admin', 'member']).nullable(),
  permissions: z.string().transform((value) => z.array(z.string()).parse(JSON.parse(value))),
  denied: z.string().transform((value) => z.array(z.string()).parse(JSON.parse(value))),
  models: z.string().transform((value) => roleModelsSchema.parse(JSON.parse(value))),
  policy: z.string().transform((v) => rolePolicySchema.parse(JSON.parse(v))),
  policyRevision: z.number().int().positive(),
  revision: roleRevisionSchema,
  allPublicBots: z.coerce.boolean(),
  memberCount: z.number().int().nonnegative(),
});
export type HostRole = z.infer<typeof roleSchema>;

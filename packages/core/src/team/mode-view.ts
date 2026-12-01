import type { TeamMemberSettings } from '@botharness/host-protocol/team-member-settings';
import type { WireMemberEnginePolicy } from '@botharness/host-protocol/wire';
import type { ConfinementStatus } from '../execution/linux-confinement.js';
import type { ModelsAllowed } from '../team-policy/permissions.js';

export interface TeamModeView {
  isolation: 'trial' | 'enforced';
  memberEnginePolicy?: WireMemberEnginePolicy;
  confinement?: ConfinementStatus;
  enabled: boolean;
  privateAccessNotice?: true;
  activeMembers: number;
  suspendedMembers?: number;
  ownerPasswordSet: boolean;
  insecureHttpAllowed: boolean;
  memberUrls: string[];
  memberSettings: TeamMemberSettings;
  viewer: {
    humanId: string;
    kind: 'owner' | 'member';
    displayName: string;
    mustChangePassword: boolean;
    models: ModelsAllowed;
    permissions: string[];
    roleIds: string[];
    owner: boolean;
  };
}

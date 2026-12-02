import { humanContext, type HumanContext } from '../humans/context.js';
import type { TeamMember } from './member-auth.js';
import type { TeamModeView } from './mode-view.js';
import type { TeamRoles } from './roles.js';

type Viewer = TeamModeView['viewer'];

export function teamViewer(
  human: HumanContext,
  member: TeamMember,
  roles: Pick<TeamRoles, 'permissions' | 'modelsAllowed'>,
  identity: () => { displayName: string },
): Viewer {
  return {
    humanId: member.humanId,
    kind: member.owner ? 'owner' : 'member',
    displayName: member.owner ? identity().displayName : member.displayName,
    mustChangePassword: member.mustChangePassword,
    permissions: roles.permissions(human),
    models: member.owner ? { all: true } : roles.modelsAllowed(human),
    roleIds: member.roleIds,
    owner: member.owner,
  };
}

export class ViewerAccessWatch {
  private readonly listeners = new Set<(humanIds: ReadonlySet<string>) => void>();
  private readonly stamps = new Map<string, string>();

  constructor(
    private readonly member: (humanId: string) => TeamMember | undefined,
    private readonly viewer: (human: HumanContext, member: TeamMember) => Viewer,
  ) {}

  on(listener: (humanIds: ReadonlySet<string>) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  seen(viewer: Viewer): void {
    this.stamps.set(viewer.humanId, JSON.stringify(viewer));
  }

  check(): void {
    if (this.listeners.size === 0) return;
    const changed = new Set<string>();
    for (const [humanId, stamp] of this.stamps) {
      const next = this.stamp(humanId);
      if (next === stamp) continue;
      changed.add(humanId);
      if (next === undefined) this.stamps.delete(humanId);
      else this.stamps.set(humanId, next);
    }
    if (changed.size > 0) for (const listener of this.listeners) listener(changed);
  }

  private stamp(humanId: string): string | undefined {
    const member = this.member(humanId);
    if (member === undefined) return undefined;
    if (member.status !== 'active') return member.status;
    return JSON.stringify(this.viewer(humanContext(humanId), member));
  }
}

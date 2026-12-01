import { pinnedTabIcon } from '../../ui/design/tokens';
import { attachedBars } from '../../ui/surface/system-surface';

export function avatarIconLift(): number {
  return attachedBars() ? pinnedTabIcon.attachedLift * 2 : 0;
}

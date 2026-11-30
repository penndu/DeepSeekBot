import { iosMajor } from '../../ui/platform-version';
import { pinnedTabIcon } from '../../ui/design/tokens';

export function avatarIconLift(): number {
  const ios = iosMajor();
  return ios > 0 && ios < 26 ? pinnedTabIcon.attachedLift * 2 : 0;
}

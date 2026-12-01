import { navigationBar, space } from '../design/tokens';
import { attachedBars, systemGlass } from '../surface/system-surface';

export function tabIconDrop(): number {
  return attachedBars() ? navigationBar.attachedHeight / 2 - navigationBar.attachedIconCentre : 0;
}

export function systemTabBarTop(safeBottom: number): number {
  return systemGlass()
    ? navigationBar.height + Math.max(safeBottom, space.x4)
    : navigationBar.attachedHeight + safeBottom;
}

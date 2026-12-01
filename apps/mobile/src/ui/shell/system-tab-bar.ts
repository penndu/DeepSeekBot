import { navigationBar, space } from '../design/tokens';
import { systemGlass } from '../surface/system-surface';

export function systemTabBarTop(safeBottom: number): number {
  return systemGlass()
    ? navigationBar.height + Math.max(safeBottom, space.x4)
    : navigationBar.attachedHeight + safeBottom;
}

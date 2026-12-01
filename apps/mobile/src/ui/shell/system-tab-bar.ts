import { navigationBar, space } from '../design/tokens';
import { iosMajor } from '../platform-version';

export function floatingTabBar(): boolean {
  return iosMajor() >= 26;
}

export function tabIconDrop(): number {
  return iosMajor() > 0 && !floatingTabBar()
    ? navigationBar.attachedHeight / 2 - navigationBar.attachedIconCentre
    : 0;
}

export function systemTabBarTop(safeBottom: number): number {
  return floatingTabBar()
    ? navigationBar.height + Math.max(safeBottom, space.x4)
    : navigationBar.attachedHeight + safeBottom;
}

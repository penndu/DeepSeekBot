import type { ReactNode } from 'react';

export { SessionDrawerSurface as SessionDrawer } from './session-drawer-surface';

export function SessionDrawerOverlay({ children }: { children: ReactNode }) {
  return children;
}

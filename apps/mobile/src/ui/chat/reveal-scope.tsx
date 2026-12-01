import { useMemo, type ReactNode } from 'react';

import { RevealContext, type RevealTarget } from './reveal-context';

export function RevealScope({
  top,
  inverted,
  reveal,
  children,
}: {
  top: number;
  inverted: boolean;
  reveal(delta: number): void;
  children: ReactNode;
}) {
  const target = useMemo<RevealTarget>(
    () => ({ top, reveal: (delta) => reveal(inverted ? -delta : delta) }),
    [top, inverted, reveal],
  );
  return <RevealContext.Provider value={target}>{children}</RevealContext.Provider>;
}

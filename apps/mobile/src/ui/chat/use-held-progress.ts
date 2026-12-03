import { useCallback, useState } from 'react';

import { progressFeedback } from '../design/tokens';

export function useHeldProgress() {
  const [held, setHeld] = useState(false);
  const hold = useCallback((work: Promise<unknown>) => {
    setHeld(true);
    const shown = new Promise((resolve) => setTimeout(resolve, progressFeedback.minimum));
    void Promise.allSettled([work, shown]).then(() => setHeld(false));
  }, []);
  return [held, hold] as const;
}

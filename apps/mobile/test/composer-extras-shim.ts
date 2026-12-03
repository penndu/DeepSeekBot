import { useCallback, useState } from 'react';
import { emptyComposerExtras, type ComposerExtras } from '../src/host/composer-drafts';

export function useComposerExtras() {
  const [value, setValue] = useState<ComposerExtras>(emptyComposerExtras);
  const update = useCallback(
    (next: (current: ComposerExtras) => ComposerExtras) => setValue(next),
    [],
  );
  return [value, update] as const;
}

import { useCallback, useSyncExternalStore } from 'react';
import type { createSourceDrafts } from './source-drafts';
import {
  emptyComposerExtras,
  type ComposerExtras,
  type createComposerDrafts,
} from './composer-drafts';

export function createDraftHooks(
  sourceDrafts: ReturnType<typeof createSourceDrafts>,
  composerDrafts: ReturnType<typeof createComposerDrafts>,
) {
  function useSourceDraft(key: string) {
    const value = useSyncExternalStore(
      sourceDrafts.subscribe,
      useCallback(() => sourceDrafts.get(key), [key]),
    );
    const setValue = useCallback((next: string) => sourceDrafts.set(key, next), [key]);
    const persistence = useSyncExternalStore(sourceDrafts.subscribe, sourceDrafts.getPersistence);
    const read = useCallback(() => sourceDrafts.get(key), [key]);
    const take = useCallback((sent?: string) => sourceDrafts.take(key, sent), [key]);
    return [
      value,
      setValue,
      { ...persistence, retry: sourceDrafts.retrySave, read, take },
    ] as const;
  }
  function useComposerExtras(key: string) {
    const value = useSyncExternalStore(
      sourceDrafts.subscribe,
      useCallback(() => composerDrafts.get(key), [key]),
    );
    const update = useCallback(
      (next: (current: ComposerExtras) => ComposerExtras) =>
        composerDrafts.set(key, next(composerDrafts.get(key))),
      [key],
    );
    return [value, update] as const;
  }
  function useSavedDraft(key: string | undefined) {
    const text = useSyncExternalStore(
      sourceDrafts.subscribe,
      useCallback(() => (key === undefined ? '' : sourceDrafts.get(key)), [key]),
    );
    const extras = useSyncExternalStore(
      sourceDrafts.subscribe,
      useCallback(() => (key === undefined ? emptyComposerExtras : composerDrafts.get(key)), [key]),
    );
    return { text, extras };
  }
  return { useSourceDraft, useComposerExtras, useSavedDraft };
}

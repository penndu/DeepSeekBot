import { createSourceDrafts } from '../src/host/source-drafts';
import { createComposerDrafts, keepFileReference } from '../src/host/composer-drafts';
import { createDraftHooks } from '../src/host/draft-hooks';

let clock = 0;
export const sourceDrafts = createSourceDrafts(
  { read: async () => ({}), write() {} },
  { now: () => (clock += 60_000) },
);
export const composerDrafts = createComposerDrafts(sourceDrafts, {
  keep: keepFileReference,
  restore: (file) => ({ id: file.uri, ...file, read: async () => new Blob() }),
  sweep() {},
});
export const { useSourceDraft, useComposerExtras, useSavedDraft } = createDraftHooks(
  sourceDrafts,
  composerDrafts,
);

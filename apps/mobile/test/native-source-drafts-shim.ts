import { createSourceDrafts } from '../src/host/source-drafts';
import { createComposerDrafts } from '../src/host/composer-drafts';
import { createDraftHooks } from '../src/host/draft-hooks';

let clock = 0;
export const sourceDrafts = createSourceDrafts(
  { read: async () => ({}), write() {} },
  { now: () => (clock += 60_000) },
);
export const composerDrafts = createComposerDrafts(sourceDrafts, (file) => ({
  id: file.uri,
  ...file,
  read: async () => new Blob(),
}));
export const { useSourceDraft, useComposerExtras, useSavedDraft } = createDraftHooks(
  sourceDrafts,
  composerDrafts,
);

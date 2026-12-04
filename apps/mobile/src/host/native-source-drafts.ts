import { File, Paths } from 'expo-file-system';
import { createSourceDrafts } from './source-drafts';
import { createComposerDrafts } from './composer-drafts';
import { createDraftHooks } from './draft-hooks';
import { draftFiles } from './native-draft-files';
const file = () => new File(Paths.document, 'deepseekbot-unsent-text.json');
export const sourceDrafts = createSourceDrafts({
  async read() {
    const f = file();
    return f.exists ? JSON.parse(await f.text()) : {};
  },
  write(value) {
    file().writeSync(JSON.stringify(value));
  },
});
export const composerDrafts = createComposerDrafts(sourceDrafts, draftFiles);
void sourceDrafts.ready.then(() => {
  if (sourceDrafts.getPersistence().loaded) composerDrafts.sweepFiles();
});
export const { useSourceDraft, useComposerExtras, useSavedDraft } = createDraftHooks(
  sourceDrafts,
  composerDrafts,
);

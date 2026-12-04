import { File, Paths } from 'expo-file-system';
import { createSourceDrafts } from './source-drafts';
import { createComposerDrafts, type SavedFile } from './composer-drafts';
import { createDraftHooks } from './draft-hooks';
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
let restored = 0;
function restoreFile(saved: SavedFile) {
  if (saved.uri.startsWith('file:')) {
    try {
      if (!new File(saved.uri).exists) return undefined;
    } catch {
      return undefined;
    }
  }
  restored += 1;
  return {
    id: `draft-${restored}`,
    ...saved,
    read: async () => (await fetch(saved.uri)).blob(),
  };
}
export const composerDrafts = createComposerDrafts(sourceDrafts, restoreFile);
export const { useSourceDraft, useComposerExtras, useSavedDraft } = createDraftHooks(
  sourceDrafts,
  composerDrafts,
);

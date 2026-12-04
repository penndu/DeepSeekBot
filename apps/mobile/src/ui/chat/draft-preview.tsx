import type { ComposerExtras } from '../../host/composer-drafts';
import { useSavedDraft } from '../../host/native-source-drafts';
import { hostDraftKey } from '../../host/source-drafts';
import { useDesignTheme } from '../design/theme';
import { InlineText } from '../primitives/text';
import { useStrings, type t } from '../strings';

type DraftCopy = (typeof t)['draftPreview'];

export const conversationDraftKey = (
  row: { kind: 'bot'; bot: { slug: string } } | { kind: 'channel'; channel: { id: string } },
  hostId: string,
) =>
  row.kind === 'bot'
    ? hostDraftKey(hostId, 'dm', row.bot.slug)
    : hostDraftKey(hostId, 'channel', row.channel.id);

export const sessionDraftKey = (hostId: string, sessionId: string) =>
  hostDraftKey(hostId, 'session', sessionId);

export function draftPreviewText(
  text: string,
  extras: ComposerExtras,
  copy: DraftCopy,
): string | undefined {
  const body = text.replace(/\s+/gu, ' ').trim();
  if (body !== '') return body;
  const file = extras.files[0];
  if (file !== undefined) return file.kind === 'image' ? copy.image : copy.file;
  return extras.reply === undefined ? undefined : copy.reply;
}

export function useDraftPreview(key: string | undefined): string | undefined {
  const copy = useStrings().draftPreview;
  const { text, extras } = useSavedDraft(key);
  return draftPreviewText(text, extras, copy);
}

export const spokenDraft = (draft: string, copy: DraftCopy) => `${copy.marker} ${draft}`;

export function DraftMarker() {
  const theme = useDesignTheme();
  const copy = useStrings().draftPreview;
  return (
    <InlineText testID="draft-marker" style={{ color: theme.color.danger }}>
      {`${copy.marker} `}
    </InlineText>
  );
}

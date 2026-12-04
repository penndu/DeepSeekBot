import { sessionPlaceName } from '@botharness/host-client/ui/design/folder-look';
import { View } from 'react-native';
import type { HostClient } from '@botharness/host-client/client';
import { turnTargetLabel } from '@botharness/host-client/turn-target';
import { hostColorInk, type HostColorId } from '@botharness/host-client/ui/design/host-look';
import { Pressable } from '../../ui/primitives/press';
import { BotPortrait } from '../../ui/bot-avatar';
import { ModelTargetIcon } from '../../ui/chat/model-target-icon';
import { RowStatusGlyph } from '../../ui/chat/row-status-glyph';
import { useHostLook } from '../../host/native-host-look';
import { HostGlyph } from '../../ui/shell/host-tile';
import { pressTint, useDesignTheme } from '../../ui/design/theme';
import { radius, rowFill, rowGlyph, space } from '../../ui/design/tokens';
import { clampScaledIconSize } from '../../ui/design/scaled-icon-size';
import { showActionMenu } from '../../ui/primitives/app-dialog';
import { Text } from '../../ui/primitives/text';
import { useStrings } from '../../ui/strings';
import { SessionFolderAvatar } from './session-folder-avatar';
import {
  DraftMarker,
  sessionDraftKey,
  spokenDraft,
  useDraftPreview,
} from '../../ui/chat/draft-preview';
import type { SessionQueryRow } from './session-query-model';

export type SessionRowStatus = 'working' | 'needs-you' | 'done';

const HOST_STATUS = { 'needs-you': 'needs-you', running: 'working', idle: 'done' } as const;

export function sessionRowStatus(
  row: Pick<SessionQueryRow, 'running' | 'waiting' | 'status' | 'attention'>,
): SessionRowStatus {
  if (row.attention !== undefined) return 'needs-you';
  if (row.status !== undefined) return HOST_STATUS[row.status];
  return row.waiting === true ? 'needs-you' : row.running ? 'working' : 'done';
}

export function SessionDrawerRow({
  row,
  client,
  folderColor,
  showHost,
  selected,
  now = Date.now(),
  onPress,
  onFolderLook,
}: {
  row: SessionQueryRow;
  client: HostClient | undefined;
  folderColor?: HostColorId | undefined;
  showHost: boolean;
  selected: boolean;
  now?: number;
  onPress(): void;
  onFolderLook?: (() => void) | undefined;
}) {
  const strings = useStrings();
  const t = strings.hostSessions;
  const theme = useDesignTheme();
  const look = useHostLook(row.hostId);
  const title = row.title ?? (row.source.kind === 'bot' ? row.source.displayName : t.untitled);
  const status = sessionRowStatus(row);
  const draft = useDraftPreview(sessionDraftKey(row.hostId, row.sessionId));
  const statusText = { working: t.running, 'needs-you': t.waiting, done: t.done }[status];
  const placeName = sessionPlaceName(row);
  const place = [showHost ? row.hostName : undefined, placeName, row.project?.worktree].filter(
    (part): part is string => part !== undefined && part !== '',
  );
  const minutes = Math.max(0, Math.floor((now - (row.lastPromptAt ?? row.updatedAt)) / 60_000));
  const when = strings.ago(minutes);
  const target =
    row.currentTarget ??
    (row.model === undefined ? undefined : ({ kind: 'dsh', ...row.model } as const));
  const model = target === undefined ? undefined : turnTargetLabel(target);
  const hostColor = look.color ?? 'blue';
  const badge = Math.round(clampScaledIconSize(theme.touch, theme.fontScale, theme.touch * 1.5));
  const avatar = Math.round(badge / 2);
  const metaIcon = Math.round(theme.type.meta.line * theme.fontScale);
  const statusIcon = Math.round(rowGlyph.size * theme.fontScale);
  const statusLine = (
    <View
      testID={`session-status-${row.sessionId}`}
      accessibilityLabel={statusText}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.x2 }}
    >
      <RowStatusGlyph status={status} size={statusIcon} />
      <Text variant="meta" tone="subtle" numberOfLines={1}>
        {when}
      </Text>
    </View>
  );
  const modelIcon =
    model === undefined ? null : (
      <View testID={`session-model-${row.sessionId}`}>
        <ModelTargetIcon target={model} size={metaIcon} color={theme.color.muted} />
      </View>
    );
  const body = (onLongPress?: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        title,
        ...place,
        row.source.kind === 'bot' ? row.source.displayName : undefined,
        draft === undefined ? undefined : spokenDraft(draft, strings.draftPreview),
        statusText,
        when,
        model?.short,
        model?.external ? strings.routingGroup.externalEngine : undefined,
      ]
        .filter(Boolean)
        .join(', ')}
      accessibilityState={{ selected }}
      testID={`host-session-${row.sessionId}`}
      onPress={onPress}
      {...(onLongPress === undefined ? {} : { onLongPress })}
      android_ripple={{ color: pressTint(theme.color.fg) }}
      style={({ pressed }) => ({
        minHeight: theme.touch,
        borderRadius: radius.md,
        padding: space.x3,
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: space.x3,
        backgroundColor: pressed || selected ? theme.layer.raised.inset : undefined,
      })}
    >
      <View accessible={false} style={{ width: badge, height: badge }}>
        <SessionFolderAvatar
          testID={`session-monogram-${row.sessionId}`}
          folderName={placeName}
          colorId={folderColor}
          look={row.folderLook}
          client={client}
          size={badge}
          corner={radius.md}
        />
        {row.source.kind === 'bot' ? (
          <View
            testID={`session-bot-${row.sessionId}`}
            style={{
              position: 'absolute',
              right: -space.x1,
              bottom: -space.x1,
            }}
          >
            <BotPortrait
              size={avatar}
              bot={{
                slug: row.source.botSlug,
                displayName: row.source.displayName,
                ...(row.source.appearance === undefined
                  ? {}
                  : { appearance: row.source.appearance }),
                ...(row.source.avatarSeed === undefined
                  ? {}
                  : { avatarSeed: row.source.avatarSeed }),
                ...(row.source.avatar === undefined
                  ? {}
                  : row.source.avatar.startsWith('/')
                    ? client === undefined
                      ? {}
                      : { avatarSource: client.resource(row.source.avatar) }
                    : { avatarUrl: row.source.avatar }),
              }}
            />
          </View>
        ) : null}
      </View>
      <View style={{ ...rowFill, minWidth: 0, gap: space.x1 }}>
        <View
          testID={`session-title-line-${row.sessionId}`}
          style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.x3 }}
        >
          <Text strong numberOfLines={2} ellipsizeMode="tail" style={{ ...rowFill, minWidth: 0 }}>
            {title}
          </Text>
          {theme.largeText ? null : statusLine}
        </View>
        <View
          testID={`session-place-line-${row.sessionId}`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.x3, minWidth: 0 }}
        >
          <View
            testID={`session-place-${row.sessionId}`}
            style={{
              ...rowFill,
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.x2,
              minWidth: 0,
            }}
          >
            <View testID={`session-host-mark-${row.sessionId}`}>
              <HostGlyph
                icon={look.icon}
                size={metaIcon}
                color={hostColorInk(theme.scheme, theme.color, hostColor)}
              />
            </View>
            <Text
              variant="meta"
              tone="muted"
              numberOfLines={1}
              ellipsizeMode="tail"
              style={{ ...rowFill, minWidth: 0 }}
            >
              {place.length === 0 ? row.hostName : place.join(' · ')}
            </Text>
          </View>
          {theme.largeText ? null : modelIcon}
        </View>
        {draft === undefined ? null : (
          <Text
            testID={`session-draft-${row.sessionId}`}
            variant="meta"
            tone="muted"
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            <DraftMarker />
            {draft}
          </Text>
        )}
        {theme.largeText ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.x3 }}>
            {statusLine}
            {modelIcon}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
  if (onFolderLook === undefined) return body();
  return body(() =>
    showActionMenu(placeName ?? title, [
      { text: t.folderLook, icon: 'folder', onPress: onFolderLook },
    ]),
  );
}

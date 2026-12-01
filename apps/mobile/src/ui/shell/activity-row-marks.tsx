import type { RosterBot } from '@botharness/host-client/client';
import { DEFAULT_HOST_LOOK, hostColorInk } from '@botharness/host-client/ui/design/host-look';
import { View } from 'react-native';
import type { ActivityItem as HumanAttentionItem } from '../../host/activity-sources';
import { BotAvatar } from '../bot-avatar';
import { CONVERSATION_AVATAR } from '../chat/avatar-slot';
import { GroupMark } from '../chat/group-mark';
import { useDesignTheme } from '../design/theme';
import { radius, space } from '../design/tokens';
import { Text } from '../primitives/text';
import { activityAvatar } from './activity-avatar';
import { NativeSessionMark, nativeSessionOf } from './activity-native';
import { HostGlyph } from './host-tile';

export function ActivityEnvironment({ item }: { item: HumanAttentionItem }) {
  const theme = useDesignTheme();
  const source = item.activitySource;
  if (!source) return null;
  const look = source.look ?? DEFAULT_HOST_LOOK;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.x1, flexShrink: 1 }}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <HostGlyph
          icon={look.icon}
          size={theme.type.meta.size * theme.fontScale}
          color={hostColorInk(theme.scheme, theme.color, look.color)}
        />
      </View>
      <Text
        variant="meta"
        tone="muted"
        numberOfLines={theme.largeText ? undefined : 1}
        style={{ flexShrink: 1 }}
      >
        {source.label}
      </Text>
    </View>
  );
}

export function ActivityAvatar({
  item,
  bot,
  size,
}: {
  item: HumanAttentionItem;
  bot: RosterBot | undefined;
  size: number;
}) {
  const corner = size >= CONVERSATION_AVATAR ? radius.md : radius.sm;
  const native = nativeSessionOf(item);
  if (native !== undefined)
    return (
      <NativeSessionMark
        native={native}
        client={item.activitySource?.client}
        size={size}
        corner={corner}
      />
    );
  const avatar = activityAvatar(item, bot);
  if (avatar.kind === 'bot')
    return <BotAvatar bot={avatar.bot} size={size} corner={corner} ring={false} />;
  return (
    <GroupMark
      avatar={avatar.kind === 'group' ? avatar.avatar : undefined}
      initial={avatar.kind === 'initial' ? avatar.initial : '#'}
      size={size}
      corner={corner}
      variant={size >= CONVERSATION_AVATAR ? 'title' : 'body'}
      strong={false}
    />
  );
}

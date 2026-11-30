import { MessageMenuHeader } from './message-turn-targets';
import { Pressable } from '../primitives/press';
import { RowIcon } from '../primitives/row-icon';
import { Fragment, useRef, useState, type ReactNode } from 'react';
import { Modal, Platform, ScrollView, View, useWindowDimensions } from 'react-native';
import Animated, { withSpring, type EntryExitAnimationFunction } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  MENU_REACTIONS,
  reactedByMe,
  type ConversationMessage,
  type MessageAttachment,
} from '@botharness/host-client/conversation';
import { spring } from '../design/motion';
import { clampScaledIconSize } from '../design/scaled-icon-size';
import { edge, radius, space } from '../design/tokens';
import { glassShadow, useDesignTheme, type DesignTheme } from '../design/theme';
import { Text } from '../primitives/text';
import { ChevronRightIcon, CopyIcon, ShareIcon } from '../shell/icons';
import { useStrings } from '../strings';
import { BubbleBody } from './message-bubble';
import { MessageAttachmentPicker } from './message-attachment-picker';
import { placeMenu, type Rect } from './menu-placement';
import {
  actionId,
  dismissQueue,
  menuLabel,
  menuReactions,
  menuTime,
  messageMenuActions,
  runAction,
  type MessageActionsProps,
  type MessageMenuAction,
  type MessageMenuTarget,
} from './message-sheet';

export {
  dismissQueue,
  menuTime,
  messageMenuActions,
  type ActivityMenuLink,
  type MessageMenuAction,
  type MessageMenuTarget,
} from './message-sheet';

function menuRowHeight(theme: DesignTheme) {
  return Math.max(theme.touch, theme.type.body.line * theme.fontScale + space.x3 * 2);
}

export function menuSizes(theme: DesignTheme, rows: number, reactions: boolean) {
  return {
    bar: reactions ? theme.touch + space.x2 * 2 : 0,
    menu:
      theme.type.meta.line +
      space.x4 +
      space.x2 +
      rows * menuRowHeight(theme) +
      Math.max(0, rows - 1) * edge.hairline,
    menuWidth: theme.touch * 5,
    islandWidth:
      MENU_REACTIONS.length * theme.touch + (MENU_REACTIONS.length - 1) * space.x1 + space.x2 * 2,
  };
}

function sideOffset(anchor: Rect, human: boolean, width: number, screen: number) {
  const left = human ? anchor.x + anchor.width - width : anchor.x;
  return Math.min(Math.max(left, space.x4), screen - space.x4 - width);
}

const POP: EntryExitAnimationFunction = () => {
  'worklet';
  return {
    initialValues: { opacity: 0, transform: [{ scale: 0.9 }] },
    animations: {
      opacity: withSpring(1, spring.effects.fast),
      transform: [{ scale: withSpring(1, spring.spatial.fast) }],
    },
  };
};

function Pop({
  from,
  style,
  children,
}: {
  from: 'top' | 'bottom';
  style: object;
  children: ReactNode;
}) {
  return (
    <Animated.View entering={POP} style={[style, { transformOrigin: from }]}>
      {children}
    </Animated.View>
  );
}

function ReactionIsland({
  message,
  onReact,
}: {
  message: ConversationMessage;
  onReact(emoji: string, active: boolean): void;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const mine = new Set((message.reactions ?? []).filter(reactedByMe).map((r) => r.emoji));
  const fill = Platform.OS === 'android' ? theme.layer.raised : theme.layer.sheet;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityLabel={t.reactions}
      contentContainerStyle={{ padding: space.x2, gap: space.x1 }}
    >
      {MENU_REACTIONS.map((emoji) => {
        const picked = mine.has(emoji);
        return (
          <Pressable
            key={emoji}
            accessibilityRole="button"
            accessibilityLabel={picked ? t.unreact(emoji) : t.react(emoji)}
            accessibilityState={{ selected: picked }}
            onPress={() => onReact(emoji, !picked)}
            style={({ pressed }) => ({
              width: theme.touch,
              height: theme.touch,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: radius.round,
              backgroundColor: picked ? fill.chosen : pressed ? fill.pressed : fill.fill,
            })}
          >
            <Text variant="title">{emoji}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function ActionIcon({
  action,
  color,
  size,
}: {
  action: MessageMenuAction;
  color: string;
  size: number;
}) {
  return action.key === 'feedback' ||
    action.key === 'select' ||
    action.key === 'download' ||
    action.key === 'attachments' ? (
    <RowIcon
      name={action.key === 'attachments' ? 'download' : action.key}
      color={color}
      size={size}
    />
  ) : action.key === 'open' ? (
    <ChevronRightIcon color={color} size={size} />
  ) : action.key === 'copy' || action.key === 'select-copy' ? (
    <CopyIcon color={color} size={size} />
  ) : (
    <ShareIcon color={color} size={size} />
  );
}

export function MessageActions({
  target,
  catalog,
  readOnly = false,
  onClose,
  onReact,
  onCopy,
  onShareText,
  onShareAttachment,
  onSelectCopy,
}: MessageActionsProps) {
  const queue = useRef(dismissQueue(Platform.OS)).current;
  const [attachments, setAttachments] = useState<MessageAttachment[]>();
  return (
    <>
      <Modal
        visible={target !== undefined}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={onClose}
        onDismiss={queue.flush}
      >
        {target === undefined ? null : (
          <MessageMenu
            key={target.message.id}
            target={target}
            catalog={catalog}
            readOnly={readOnly}
            onClose={onClose}
            onReact={onReact}
            onCopy={onCopy}
            onSelectCopy={
              onSelectCopy === undefined
                ? undefined
                : (message) => queue.after(() => onSelectCopy(message))
            }
            onShareText={(text) => queue.after(() => onShareText(text))}
            onShareAttachment={(attachment) => queue.after(() => onShareAttachment?.(attachment))}
            onOpen={() => queue.after(() => target.activity?.onOpen?.())}
            onChooseAttachments={(files) => queue.after(() => setAttachments(files))}
          />
        )}
      </Modal>
      {attachments === undefined ? null : (
        <MessageAttachmentPicker
          attachments={attachments}
          onClose={() => setAttachments(undefined)}
          onShare={(attachment) => onShareAttachment?.(attachment)}
        />
      )}
    </>
  );
}

function MessageMenu({
  target,
  catalog,
  readOnly,
  onClose,
  onReact,
  onCopy,
  onShareText,
  onShareAttachment,
  onOpen,
  onSelectCopy,
  onChooseAttachments,
}: {
  target: MessageMenuTarget;
  catalog: MessageActionsProps['catalog'];
  readOnly: boolean;
  onClose(): void;
  onReact(message: ConversationMessage, emoji: string, active: boolean): void;
  onCopy(text: string): void;
  onSelectCopy?: ((message: ConversationMessage) => void) | undefined;
  onShareText(text: string): void;
  onShareAttachment(attachment: MessageAttachment): void;
  onOpen(): void;
  onChooseAttachments(attachments: MessageAttachment[]): void;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const insets = useSafeAreaInsets();
  const pressedIn = useRef(false);
  const { width: screen, height } = useWindowDimensions();
  const { message, anchor, group } = target;
  const [previewHeight, setPreviewHeight] = useState(anchor.height);
  const [menuHeight, setMenuHeight] = useState<number>();
  const activity = target.activity !== undefined;
  const previewAnchor = activity
    ? { ...anchor, x: space.x4, width: screen - space.x4 * 2, height: previewHeight }
    : anchor;
  const human = message.author === 'human';
  const actions = messageMenuActions(
    message,
    target.activity,
    target.actions !== undefined,
    onSelectCopy !== undefined,
    Platform.OS === 'android',
  );
  const reactions = menuReactions(target, readOnly);
  const time = menuTime(message.at, new Date());
  const hasMenu = time !== '' || actions.length > 0 || message.turnTargets !== undefined;
  const sizes = menuSizes(theme, actions.length, reactions);
  const top = insets.top + space.x3;
  const bottom = height - insets.bottom - space.x3;
  const maxMenuHeight = Math.max(theme.touch, bottom - top - sizes.bar - space.x3 * 2);
  const place = placeMenu({
    anchor: previewAnchor,
    top,
    bottom,
    bar: sizes.bar,
    menu: hasMenu ? Math.min(menuHeight ?? sizes.menu, maxMenuHeight) : 0,
    gap: space.x3,
  });
  const islandWidth = Math.min(sizes.islandWidth, screen - space.x4 * 2);
  const menuWidth = Math.min(
    message.turnTargets === undefined
      ? sizes.menuWidth
      : Math.max(sizes.menuWidth, sizes.islandWidth),
    screen - space.x4 * 2,
  );
  const android = Platform.OS === 'android';
  const card = {
    position: 'absolute' as const,
    ...(android
      ? { backgroundColor: theme.color.elevated }
      : { backgroundColor: theme.layer.sheet.fill, boxShadow: glassShadow(theme.scheme) }),
    overflow: 'hidden' as const,
  };
  const rowFill = android ? theme.layer.raised : theme.layer.sheet;
  return (
    <View style={{ flex: 1, backgroundColor: theme.scrim }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.cancel}
        onPressIn={() => {
          pressedIn.current = true;
        }}
        onPress={() => {
          if (pressedIn.current) onClose();
        }}
        onAccessibilityTap={onClose}
        style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
      />
      <View
        accessibilityViewIsModal
        accessibilityLabel={menuLabel(target)}
        onAccessibilityEscape={onClose}
        pointerEvents="box-none"
        style={{ flex: 1 }}
      >
        {reactions ? (
          <Pop
            from="bottom"
            style={{
              ...card,
              top: place.barTop,
              left: sideOffset(anchor, human, islandWidth, screen),
              width: islandWidth,
              height: sizes.bar,
              borderRadius: radius.round,
            }}
          >
            <ReactionIsland
              message={message}
              onReact={(emoji, active) => {
                onReact(message, emoji, active);
                onClose();
              }}
            />
          </Pop>
        ) : null}
        <View
          pointerEvents={activity ? 'auto' : 'none'}
          style={{
            position: 'absolute',
            top: place.bubbleTop,
            left: previewAnchor.x,
            width: previewAnchor.width,
          }}
        >
          {activity ? (
            <ScrollView
              style={{
                height: place.bubbleHeight,
                borderRadius: radius.lg,
                backgroundColor: theme.color.surface,
              }}
              contentContainerStyle={{ padding: space.x4 }}
              onContentSizeChange={(_width, contentHeight) => setPreviewHeight(contentHeight)}
            >
              <Text selectable>{message.body}</Text>
            </ScrollView>
          ) : (
            <BubbleBody
              message={message}
              group={group}
              fill={{ maxWidth: '100%', width: anchor.width, maxHeight: place.bubbleHeight }}
            />
          )}
        </View>
        {hasMenu ? (
          <Pop
            from="top"
            style={{
              ...card,
              top: place.menuTop,
              left: sideOffset(previewAnchor, human, menuWidth, screen),
              width: menuWidth,
              borderRadius: radius.lg,
            }}
          >
            <ScrollView
              style={{ maxHeight: maxMenuHeight }}
              onContentSizeChange={(_width, contentHeight) => setMenuHeight(contentHeight)}
            >
              {message.turnTargets !== undefined ? (
                <View
                  style={{
                    paddingHorizontal: space.x5,
                    paddingTop: space.x4,
                    paddingBottom: space.x2,
                  }}
                >
                  <MessageMenuHeader time={time} targets={message.turnTargets} catalog={catalog} />
                </View>
              ) : time === '' ? null : (
                <Text
                  testID="message-menu-time"
                  variant="meta"
                  tone="muted"
                  style={{
                    paddingHorizontal: space.x5,
                    paddingTop: space.x4,
                    paddingBottom: space.x2,
                  }}
                >
                  {time}
                </Text>
              )}
              {actions.map((action, index) => (
                <Fragment key={actionId(action)}>
                  {index === 0 ? null : (
                    <View
                      style={{
                        height: edge.hairline,
                        marginLeft: space.x5,
                        backgroundColor: rowFill.divider,
                      }}
                    />
                  )}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={action.label}
                    onPress={() => {
                      runAction(action, message, {
                        onCopy,
                        onSelectCopy,
                        onShareText,
                        onShareAttachment,
                        onChooseAttachments,
                        onOpen,
                        onFeedback: target.actions?.feedback,
                        onSelect: target.actions?.select,
                      });
                      onClose();
                    }}
                    style={({ pressed }) => ({
                      minHeight: theme.touch,
                      paddingVertical: space.x3,
                      flexDirection: android ? 'row-reverse' : 'row',
                      alignItems: 'center',
                      gap: space.x4,
                      paddingHorizontal: space.x5,
                      backgroundColor: pressed ? rowFill.pressed : rowFill.fill,
                    })}
                  >
                    <Text numberOfLines={theme.largeText ? undefined : 1} style={{ flex: 1 }}>
                      {action.label}
                    </Text>
                    <ActionIcon
                      action={action}
                      color={theme.color.fg}
                      size={clampScaledIconSize(
                        theme.type.title.line,
                        theme.fontScale,
                        theme.touch,
                      )}
                    />
                  </Pressable>
                </Fragment>
              ))}
            </ScrollView>
          </Pop>
        ) : null}
      </View>
    </View>
  );
}

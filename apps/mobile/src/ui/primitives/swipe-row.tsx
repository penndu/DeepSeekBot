import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Platform, View, type ColorValue } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Pressable } from './press';
import { haptic } from '../haptics';
import { useDesignTheme, type DesignTheme } from '../design/theme';
import { useMounted } from '../mounted';
import { spring } from '../design/motion';
import { contrast } from '../design/resolve-theme';
import { rowFill, space, swipeRow } from '../design/tokens';
import { ContextMenuArea, nativeContextMenu } from './context-menu';
import { showActionMenu } from './app-dialog';
import { settleSwipe, swipeActivation, swipeArmed, swipeOffset } from './swipe-row-model';
import { Text } from './text';

export type SwipeTone = 'accent' | 'pin' | 'read' | 'warning' | 'danger' | 'neutral';

export type SwipeAction = {
  key: string;
  label: string;
  tone: SwipeTone;
  icon(props: { color: ColorValue; size: number }): ReactNode;
  run(): void;
};

let openRow: (() => void) | undefined;

export function closeSwipeRow(): void {
  openRow?.();
}

function colors(theme: DesignTheme, tone: SwipeTone): { fill: string; ink: string } {
  if (tone === 'accent' || (tone === 'read' && Platform.OS !== 'android'))
    return { fill: theme.color.accent, ink: theme.color.onAccent };
  if (tone === 'danger') return { fill: theme.color.danger, ink: theme.color.onDanger };
  if (Platform.OS === 'android') {
    if (tone === 'pin') return theme.tone.emphasis;
    if (tone === 'read') return theme.tone.selected;
    if (tone === 'neutral') return theme.tone.field;
  }
  if (tone === 'warning' || tone === 'pin') {
    const fill = theme.color.warning;
    const [base, fg] = [theme.color.base, theme.color.fg];
    return { fill, ink: contrast(base, fill) > contrast(fg, fill) ? base : fg };
  }
  return { fill: theme.layer.canvas.inset, ink: theme.color.fg };
}

export function swipeActionProps(title: string, actions: readonly SwipeAction[]) {
  if (actions.length === 0) return {};
  return {
    ...(nativeContextMenu
      ? {}
      : {
          onLongPress: () => {
            haptic('menu');
            showActionMenu(
              title,
              actions.map((action) => ({
                text: action.label,
                icon: action.icon,
                onPress: action.run,
              })),
            );
          },
        }),
    accessibilityActions: actions.map((action) => ({ name: action.key, label: action.label })),
    onAccessibilityAction: (event: { nativeEvent: { actionName: string } }) =>
      actions.find((action) => action.key === event.nativeEvent.actionName)?.run(),
  };
}

export function SwipeRow({
  actions,
  children,
  testID,
  contextMenu = true,
  fullSwipe = true,
  passRightDrag = fullSwipe,
}: {
  actions: readonly SwipeAction[];
  children: ReactNode;
  testID?: string;
  contextMenu?: boolean;
  fullSwipe?: boolean;
  passRightDrag?: boolean;
}) {
  const theme = useDesignTheme();
  const reduced = useReducedMotion();
  const offset = useSharedValue(0);
  const start = useSharedValue(0);
  const width = useSharedValue(0);
  const armed = useSharedValue(false);
  const [open, setOpen] = useState(false);
  const [engaged, setEngaged] = useState(fullSwipe);
  const prepare = useMounted<unknown>(() => {
    if (engaged || typeof requestIdleCallback === 'undefined') return;
    const idle = requestIdleCallback(() => setEngaged(true));
    return () => cancelIdleCallback(idle);
  }, [engaged]);
  const reveal = swipeRow.actionWidth * actions.length;
  const iconSize = theme.type.body.line;
  const self = useRef<() => void>(() => undefined);

  const settleTo = useCallback(
    (to: number) => {
      'worklet';
      offset.value = reduced ? withTiming(to, { duration: 0 }) : withSpring(to, spring.release);
    },
    [offset, reduced],
  );
  const closed = useCallback(() => {
    setOpen(false);
    if (openRow === self.current) openRow = undefined;
  }, []);
  const close = useCallback(() => {
    settleTo(0);
    closed();
  }, [settleTo, closed]);
  self.current = close;

  const claim = useCallback(() => {
    setEngaged(true);
    if (openRow !== undefined && openRow !== self.current) openRow();
  }, []);
  const opened = useCallback(() => {
    setOpen(true);
    openRow = self.current;
  }, []);
  const run = useCallback(
    (action: SwipeAction | undefined, settle = false) => {
      if (action === undefined) return;
      if (settle) close();
      else closed();
      action.run();
    },
    [close, closed],
  );
  const runFirst = useCallback(() => {
    haptic('submit');
    run(actions[0]);
  }, [actions, run]);
  const crossed = useCallback(() => haptic('menu'), []);

  const pan = Gesture.Pan()
    .enabled(actions.length > 0)
    .activeOffsetX(swipeActivation(open, passRightDrag))
    .failOffsetY([-swipeRow.verticalFail, swipeRow.verticalFail])
    .onStart(() => {
      start.value = offset.value;
      runOnJS(claim)();
    })
    .onUpdate((event) => {
      const next = swipeOffset(start.value + event.translationX, reveal, width.value, fullSwipe);
      offset.value = next;
      const over = fullSwipe && swipeArmed(next, width.value);
      if (over !== armed.value) {
        armed.value = over;
        runOnJS(crossed)();
      }
    })
    .onEnd((event) => {
      armed.value = false;
      const settle = settleSwipe(offset.value, event.velocityX, reveal, width.value, fullSwipe);
      if (settle === 'full') {
        settleTo(-width.value);
        runOnJS(runFirst)();
      } else if (settle === 'open') {
        settleTo(-reveal);
        runOnJS(opened)();
      } else {
        settleTo(0);
        runOnJS(closed)();
      }
    });

  const contentStyle = useAnimatedStyle(() => ({ transform: [{ translateX: offset.value }] }));
  const stripStyle = useAnimatedStyle(() => ({ width: Math.max(0, -offset.value) }));
  const first = actions[0];
  return (
    <View
      ref={prepare}
      testID={testID}
      onLayout={(event) => {
        width.value = event.nativeEvent.layout.width;
      }}
      style={{ overflow: 'hidden' }}
    >
      {first === undefined ? null : (
        <Animated.View
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={[
            {
              position: 'absolute',
              top: 0,
              bottom: 0,
              right: 0,
              flexDirection: 'row-reverse',
              backgroundColor: colors(theme, first.tone).fill,
            },
            stripStyle,
          ]}
        >
          {(engaged ? actions : []).map((action, index) => {
            const { fill, ink } = colors(theme, action.tone);
            return (
              <Pressable
                key={action.key}
                testID={`swipe-action-${action.key}`}
                accessibilityLabel={action.label}
                onPress={() => run(action, true)}
                style={({ pressed }) => ({
                  ...(index === 0 ? { ...rowFill, minWidth: swipeRow.actionWidth } : {}),
                  width: index === 0 ? undefined : swipeRow.actionWidth,
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: space.x2,
                  paddingHorizontal: space.x2,
                  backgroundColor: fill,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                {action.icon({ color: ink, size: iconSize })}
                {theme.largeText ? null : (
                  <Text
                    variant="meta"
                    strong
                    numberOfLines={2}
                    style={{ color: ink, textAlign: 'center' }}
                  >
                    {action.label}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </Animated.View>
      )}
      <GestureDetector gesture={pan}>
        <Animated.View style={[{ backgroundColor: theme.color.base }, contentStyle]}>
          <ContextMenuArea
            actions={
              contextMenu
                ? actions.map((action) => ({
                    key: action.key,
                    label: action.label,
                    run: action.run,
                  }))
                : []
            }
          >
            {children}
          </ContextMenuArea>
          {open ? (
            <Pressable
              accessible={false}
              onPress={close}
              style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }}
            />
          ) : null}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

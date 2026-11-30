import {
  CircularProgressIndicator,
  Column,
  DropdownMenu,
  Host,
  Icon,
  IconButton,
  RNHostView,
  Row,
  Spacer,
  Surface,
  Text,
} from '@expo/ui/jetpack-compose';
import {
  fillMaxWidth,
  height as nativeHeight,
  padding,
  semantics,
  size,
  testID,
  weight,
  width,
} from '@expo/ui/jetpack-compose/modifiers';
import { View } from 'react-native';
import { use, useState } from 'react';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BotAvatar } from '../bot-avatar';
import { hostTheme } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { clampScaledIconSize } from '../design/scaled-icon-size';
import { cappedTextSize, headerLabelScaleCeiling } from '../design/capped-text';
import { composeIsland } from '../design/island-compose.android';
import { materialIconButton, materialMenu, radius, space } from '../design/tokens';
import { MaterialMenuGroup } from '../primitives/material-menu.android';
import { MenuIcon } from '../primitives/menu-icon';
import { MorphTitle } from './morph-title.android';
import { sessionMenuHeader, sessionPlaceLabel } from './session-place';
import { FolderIcon } from '../shell/icons';
import { HostGlyph } from '../shell/host-tile';
import { useStrings } from '../strings';
import type { ConversationTopBarProps } from './conversation-top-bar';
import { ChatHeaderSurface } from './chat-header-surface.android';
import { GroupMark } from './group-mark';
import { HeaderBotStack } from './header-bot-stack';
import { HistoryChromeContext } from './history-chrome-context';
export function ConversationTopBar({
  variant,
  title,
  subtitle,
  bot,
  activeBots = [],
  avatar,
  initial,
  connectionLabel,
  onBack,
  leading = 'back',
  onCompose,
  titleMenu,
  titlePending = false,
  place,
  onProfile,
  onCall,
  menu,
  onHeight,
  selection,
}: ConversationTopBarProps) {
  const theme = useDesignTheme();
  const insets = useSafeAreaInsets();
  const t = useStrings();
  const [height, setHeight] = useState(0);
  const history = use(HistoryChromeContext);
  const lift = history?.reduced ? 0 : height;
  const capsules = useAnimatedStyle(() => {
    const hidden = history?.hidden.value ?? 0;
    return { opacity: 1 - hidden, transform: [{ translateY: -hidden * lift }] };
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [titleMenuOpen, setTitleMenuOpen] = useState(false);
  const mark = materialIconButton.container;
  const status = connectionLabel ?? subtitle;
  const showStatus = status !== undefined && !theme.largeText;
  const labelScale = Math.min(theme.fontScale, headerLabelScaleCeiling);
  const metaLine = showStatus || place !== undefined ? theme.type.meta.line : 0;
  const islandHeight = Math.max(
    theme.touch,
    Math.ceil((theme.type.title.line + metaLine) * labelScale + space.x2 * 2),
  );
  const glyph = clampScaledIconSize(
    theme.type.meta.size,
    theme.fontScale,
    theme.type.meta.size * headerLabelScaleCeiling,
  );
  const placeRow =
    place === undefined ? null : (
      <Row
        verticalAlignment="center"
        horizontalArrangement={{ spacedBy: space.x3 }}
        modifiers={[testID('session-header-place')]}
      >
        <RNHostView modifiers={[size(glyph, glyph)]}>
          <View accessible={false} importantForAccessibility="no-hide-descendants">
            <HostGlyph icon={place.hostIcon} size={glyph} color={theme.color.muted} />
          </View>
        </RNHostView>
        {place.folder === undefined ? null : (
          <Row verticalAlignment="center" horizontalArrangement={{ spacedBy: space.x2 }}>
            <RNHostView modifiers={[size(glyph, glyph)]}>
              <View accessible={false} importantForAccessibility="no-hide-descendants">
                <FolderIcon color={theme.color.muted} size={glyph} />
              </View>
            </RNHostView>
            <Text
              color={theme.color.muted}
              style={{
                typography: 'bodySmall',
                fontSize: cappedTextSize(
                  theme.type.meta.size,
                  theme.fontScale,
                  headerLabelScaleCeiling,
                ),
                lineHeight: cappedTextSize(
                  theme.type.meta.line,
                  theme.fontScale,
                  headerLabelScaleCeiling,
                ),
              }}
              maxLines={1}
              overflow="ellipsis"
            >
              {place.folder}
            </Text>
          </Row>
        )}
      </Row>
    );
  const titleLabel = variant === 'session' ? sessionPlaceLabel(title, place) : title;
  const actionSize = theme.touch;
  const titleStyle = {
    typography: 'titleMedium',
    fontWeight: 'bold',
    fontSize: cappedTextSize(theme.type.title.size, theme.fontScale, headerLabelScaleCeiling),
    lineHeight: cappedTextSize(theme.type.title.line, theme.fontScale, headerLabelScaleCeiling),
  } as const;
  const action = (
    id: string,
    label: string,
    source: number,
    onClick: () => void,
    enabled = true,
  ) => (
    <IconButton
      onClick={onClick}
      enabled={enabled}
      colors={{ contentColor: theme.color.fg }}
      modifiers={[
        size(actionSize, actionSize),
        testID(id),
        semantics({ contentDescription: label }),
      ]}
    >
      <Icon source={source} size={materialIconButton.iconSize} />
    </IconButton>
  );
  const { surface: island, modifiers: islandLook } = composeIsland(theme, islandHeight);
  const { surface: actionIsland, modifiers: actionLook } = composeIsland(theme, actionSize);
  const identity = (widthModifier: ReturnType<typeof weight>, onClick?: () => void) => (
    <Surface
      {...island}
      {...(onClick === undefined ? {} : { onClick })}
      modifiers={[
        widthModifier,
        ...islandLook,
        testID('chat-identity'),
        semantics({
          contentDescription: [
            titleLabel,
            status,
            titleMenu === undefined ? undefined : t.sessionDetail.options,
          ]
            .filter(Boolean)
            .join(', '),
        }),
      ]}
    >
      <Row
        verticalAlignment="center"
        horizontalArrangement={{ spacedBy: space.x3 }}
        modifiers={[
          nativeHeight(islandHeight),
          padding(variant === 'session' ? space.x4 : space.x2, space.x2, space.x4, space.x2),
        ]}
      >
        {variant === 'session' ? null : (
          <RNHostView modifiers={[size(mark, mark)]}>
            <View accessible={false} importantForAccessibility="no-hide-descendants">
              {bot === undefined ? (
                <GroupMark
                  avatar={avatar}
                  {...(initial === undefined ? {} : { initial })}
                  size={mark}
                  corner={radius.round}
                />
              ) : (
                <BotAvatar bot={bot} size={mark} ring={false} />
              )}
            </View>
          </RNHostView>
        )}
        <Column modifiers={[weight(1)]}>
          <MorphTitle title={title} pending={titlePending} style={titleStyle} />
          {placeRow}
          {!showStatus ? null : (
            <Row verticalAlignment="center" horizontalArrangement={{ spacedBy: space.x2 }}>
              {activeBots.length === 0 ? null : (
                <RNHostView
                  modifiers={[
                    size(
                      theme.type.meta.line * Math.min(3, activeBots.length) -
                        space.x2 * (Math.min(3, activeBots.length) - 1),
                      theme.type.meta.line,
                    ),
                  ]}
                >
                  <HeaderBotStack bots={activeBots} size={theme.type.meta.line} />
                </RNHostView>
              )}
              <Text
                modifiers={[weight(1)]}
                color={theme.color.muted}
                style={{ typography: 'bodySmall' }}
                maxLines={1}
                overflow="ellipsis"
              >
                {status}
              </Text>
            </Row>
          )}
        </Column>
        {connectionLabel === undefined ? null : (
          <CircularProgressIndicator
            color={theme.color.accent}
            modifiers={[
              size(materialIconButton.iconSize, materialIconButton.iconSize),
              semantics({ contentDescription: connectionLabel }),
            ]}
          />
        )}
      </Row>
    </Surface>
  );
  return (
    <View
      testID="android-chat-header"
      pointerEvents="box-none"
      onLayout={(event) => {
        const next = event.nativeEvent.layout.height;
        setHeight(next);
        onHeight?.(next);
      }}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        paddingTop: insets.top,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
    >
      <ChatHeaderSurface
        height={height || insets.top + theme.touch + space.x3}
        solid={insets.top}
      />
      <Animated.View
        style={capsules}
        pointerEvents={history?.hiddenNow ? 'none' : 'box-none'}
        importantForAccessibility={history?.hiddenNow ? 'no-hide-descendants' : 'auto'}
      >
        <Host matchContents={{ vertical: true }} {...hostTheme(theme)} ignoreSafeAreaKeyboardInsets>
          {selection !== undefined ? (
            <Row
              verticalAlignment="center"
              horizontalArrangement={{ spacedBy: space.x2 }}
              modifiers={[fillMaxWidth(), padding(space.x3, space.x2, space.x3, space.x2)]}
            >
              <Surface {...actionIsland} modifiers={actionLook}>
                {action(
                  'chat-selection-close',
                  t.messageSelection.close,
                  require('../../../assets/header/close.xml'),
                  selection.onCancel,
                )}
              </Surface>
              <Surface {...island} modifiers={[...islandLook, testID('chat-selection-count')]}>
                <Row
                  verticalAlignment="center"
                  modifiers={[nativeHeight(islandHeight), padding(space.x5, 0, space.x5, 0)]}
                >
                  <Text style={titleStyle} maxLines={1} overflow="ellipsis">
                    {t.messageSelection.count(selection.count)}
                  </Text>
                </Row>
              </Surface>
              <Spacer modifiers={[weight(1)]} />
              <Surface
                {...actionIsland}
                modifiers={[...actionLook, testID('chat-selection-actions')]}
              >
                <Row verticalAlignment="center">
                  {action(
                    'chat-selection-copy',
                    t.copy,
                    require('../../../assets/row-icons/copy.xml'),
                    selection.onCopy,
                    selection.count > 0,
                  )}
                  {action(
                    'chat-selection-screenshot',
                    t.feedback.screenshot,
                    require('../../../assets/row-icons/share.xml'),
                    selection.onScreenshot,
                    selection.count > 0,
                  )}
                </Row>
              </Surface>
            </Row>
          ) : (
            <Row
              verticalAlignment="center"
              horizontalArrangement={{ spacedBy: space.x2 }}
              modifiers={[fillMaxWidth(), padding(space.x3, space.x2, space.x3, space.x2)]}
            >
              {leading === 'none' ? null : (
                <Surface {...actionIsland} modifiers={actionLook}>
                  {leading === 'drawer'
                    ? action(
                        'session-drawer-button',
                        t.hostSessions.openDrawer,
                        require('../../../assets/header/menu.xml'),
                        onBack,
                      )
                    : action(
                        'chat-back',
                        t.back,
                        require('../../../assets/header/arrow-back.xml'),
                        onBack,
                      )}
                </Surface>
              )}
              {titleMenu === undefined ? (
                identity(weight(1), onProfile)
              ) : (
                <DropdownMenu
                  expanded={titleMenuOpen}
                  onDismissRequest={() => setTitleMenuOpen(false)}
                  color="transparent"
                  shadowElevation={0}
                  modifiers={[weight(1)]}
                >
                  <DropdownMenu.Trigger>
                    {identity(fillMaxWidth(), () => setTitleMenuOpen(true))}
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Items>
                    <Column modifiers={[width(materialMenu.width)]}>
                      <MaterialMenuGroup
                        header={sessionMenuHeader(title, place)}
                        items={titleMenu.items.map((item) => ({
                          key: item.testID,
                          testID: item.testID,
                          label: item.label,
                          disabled: item.disabled === true,
                          destructive: item.destructive === true,
                          icon: (
                            <MenuIcon
                              icon={item.icon}
                              color={item.destructive ? theme.color.danger : theme.color.fg}
                              size={materialMenu.iconSize}
                            />
                          ),
                          onPress: () => {
                            setTitleMenuOpen(false);
                            item.run();
                          },
                        }))}
                      />
                    </Column>
                  </DropdownMenu.Items>
                </DropdownMenu>
              )}
              {onCompose === undefined ? null : (
                <Surface {...actionIsland} modifiers={actionLook}>
                  {action(
                    'session-new',
                    t.hostSessions.create,
                    require('../../../assets/header/edit.xml'),
                    onCompose,
                  )}
                </Surface>
              )}
              {menu !== undefined ? (
                <DropdownMenu
                  expanded={menuOpen}
                  onDismissRequest={() => setMenuOpen(false)}
                  color="transparent"
                  shadowElevation={0}
                >
                  <DropdownMenu.Trigger>
                    <Surface {...actionIsland} modifiers={actionLook}>
                      {action(
                        menu.testID,
                        menu.label,
                        require('../../../assets/header/more-vert.xml'),
                        () => setMenuOpen(true),
                      )}
                    </Surface>
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Items>
                    <Column modifiers={[width(materialMenu.width)]}>
                      <MaterialMenuGroup
                        items={menu.items.map((item) => ({
                          key: item.testID,
                          testID: item.testID,
                          label: item.label,
                          disabled: item.disabled === true,
                          destructive: item.destructive === true,
                          icon: (
                            <MenuIcon
                              icon={item.icon}
                              color={item.destructive ? theme.color.danger : theme.color.fg}
                              size={materialMenu.iconSize}
                            />
                          ),
                          onPress: () => {
                            setMenuOpen(false);
                            item.run();
                          },
                        }))}
                      />
                    </Column>
                  </DropdownMenu.Items>
                </DropdownMenu>
              ) : onCall === undefined && onProfile === undefined ? null : (
                <Surface
                  {...actionIsland}
                  modifiers={[...actionLook, testID('chat-action-island')]}
                >
                  <Row verticalAlignment="center">
                    {onCall === undefined
                      ? null
                      : action(
                          'chat-call-button',
                          t.call.button,
                          require('../../../assets/header/call.xml'),
                          onCall,
                        )}
                    {onProfile === undefined
                      ? null
                      : action(
                          'chat-profile-button',
                          t.openProfile,
                          require('../../../assets/header/more-vert.xml'),
                          onProfile,
                        )}
                  </Row>
                </Surface>
              )}
            </Row>
          )}
        </Host>
      </Animated.View>
    </View>
  );
}

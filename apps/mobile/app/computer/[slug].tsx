import { HostScope } from '../../src/host/host-scope';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { Pressable } from '../../src/ui/primitives/press';
import { TextInput } from '../../src/ui/primitives/system-text';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  AppState,
  Keyboard,
  Platform,
  ScrollView,
  View,
  type ViewInstance,
  type TextInputInstance,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { BrowserInput } from '@botharness/host-client/browser-viewer';
import {
  addedText,
  COMPUTER_KEYS,
  createComputerViewer,
  createPhoneComputerViewer,
  typedInputs,
  wheelInput,
  type ComputerModifier,
  type ComputerViewerState,
} from '@botharness/host-client/computer-viewer';
import { useHostSession, useHostSnapshot } from '../../src/host/host-session';
import { BrowserStage, type BrowserTouchMode } from '../../src/ui/chat/browser-stage';
import {
  ComputerDock,
  ComputerKeyBar,
  ComputerMousePad,
  type ComputerTool,
} from '../../src/ui/chat/computer-controls';
import { radius, rowFill, space } from '../../src/ui/design/tokens';
import { useDesignTheme } from '../../src/ui/design/theme';
import { Button } from '../../src/ui/primitives/button';
import { Text } from '../../src/ui/primitives/text';
import { viewerHeaderOptions } from '../../src/ui/shell/viewer-header';
import { useMounted } from '../../src/ui/mounted';
import { recordFeature } from '@botharness/host-client/telemetry/features';
import { useStrings } from '../../src/ui/strings';
import { LoadingIndicator } from '../../src/ui/primitives/loading-indicator';
import { LocalComputerScreen } from '../../src/ui/chat/local-computer-screen';
import { capsuleRadius } from '../../src/ui/design/large-text-fallback';

const idle: ComputerViewerState = { status: 'loading', control: false };

export default function ComputerScreen() {
  const { hostId } = useLocalSearchParams<{ hostId?: string }>();
  return (
    <HostScope value={hostId}>
      <LocalComputerScreen Legacy={LegacyComputerScreen} />
    </HostScope>
  );
}

function LegacyComputerScreen() {
  const t = useStrings();
  const { slug, hostId } = useLocalSearchParams<{ slug: string; hostId?: string }>();

  const router = useRouter();
  const theme = useDesignTheme();
  const insets = useSafeAreaInsets();
  const { client } = useHostSession(hostId);
  const snapshot = useHostSnapshot(client);
  const bot = snapshot.roster?.bots.find((entry) => entry.slug === slug);
  const viewer = useMemo(() => {
    if (client === undefined) return undefined;
    return Platform.OS === 'android'
      ? createPhoneComputerViewer(client)
      : createComputerViewer({ client });
  }, [client]);
  const state = useSyncExternalStore(
    (listener) => viewer?.subscribe(listener) ?? (() => {}),
    () => viewer?.getState() ?? idle,
  );
  const [mode, setMode] = useState<BrowserTouchMode>('trackpad');
  const [tool, setTool] = useState<ComputerTool>('mouse');
  const keyboard = useRef<TextInputInstance>(null);
  const typed = useRef('');
  const resetField = () => {
    keyboard.current?.clear();
    typed.current = '';
  };
  const [secret, setSecret] = useState(false);
  const [modifiers, setModifiers] = useState<readonly ComputerModifier[]>([]);
  const cursor = useSharedValue({ x: 0, y: 0 });
  const openKeyboard = (password: boolean) => {
    setSecret(password);
    void viewer?.hold(password);
    keyboard.current?.blur();
    setTimeout(() => keyboard.current?.focus(), 50);
  };
  const send = (input: BrowserInput | undefined) => {
    if (input !== undefined) void viewer?.send(input);
  };
  const chord = (key: string) => {
    send({ kind: 'key', key, modifiers: [...modifiers] });
    setModifiers([]);
  };
  const choose = (next: ComputerTool) => {
    if (next === 'keyboard') openKeyboard(secret);
    else {
      keyboard.current?.blur();
      void viewer?.hold(false);
    }
    if (next === 'mouse') setMode('trackpad');
    setTool(next);
  };

  const mount = useMounted<ViewInstance>(() => {
    if (AppState.currentState === null || AppState.currentState === 'active') viewer?.start();
    recordFeature('viewer:subpanel_open', { panel: 'computer' });
    const hidden = Keyboard.addListener('keyboardDidHide', () =>
      setTool((current) => (current === 'keyboard' ? 'mouse' : current)),
    );
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') viewer?.start();
      else if (viewer?.getState().explicit !== false) {
        keyboard.current?.blur();
        viewer?.stop();
      }
    });
    return () => {
      appState.remove();
      hidden.remove();
      viewer?.stop();
    };
  }, [viewer]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const revoked = state.status === 'refused' || snapshot.connection.status === 'refused';
  const message = revoked
    ? t.browserRevoked
    : state.status === 'not-running'
      ? t.computerNotRunning
      : state.status === 'unreachable' && state.frame === undefined
        ? t.computerUnreachable
        : undefined;
  const live = !revoked && state.frame !== undefined && message === undefined;
  const desktopNotice =
    state.noticeCode === undefined ? state.notice : t.computerDesktopUnavailable[state.noticeCode];
  const driving = live && state.control && state.releasing !== true;
  const explicit = state.explicit === true;
  const release = () => {
    keyboard.current?.blur();
    setTool('mouse');
    void viewer?.setControl(false);
  };
  const releaseButton = (
    <Button
      testID="computer-desktop-release"
      label={t.computerVideoRelease}
      disabled={state.busy === true}
      onPress={release}
    />
  );

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.layer.canvas.fill }}>
      <Stack.Screen
        options={viewerHeaderOptions({
          theme,
          title: t.computerTitle(bot?.displayName ?? slug ?? ''),
          status: live
            ? driving
              ? t.computerYouDriving
              : state.paused
                ? t.computerVideoBotsPaused
                : t.computerWatching
            : '',
          driving,
          closeLabel: t.computerClose,
          onClose: close,
          action:
            driving && !explicit
              ? {
                  key: 'hand-back',
                  label: t.computerHandBack,
                  symbol: { type: 'sfSymbol', name: 'hand.raised.slash' },
                  icon: 'hand-back',
                  onPress: release,
                }
              : undefined,
        })}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <View ref={mount} style={{ flex: 1 }}>
          {live ? (
            <BrowserStage
              frame={state.frame!}
              interactive={!explicit || driving}
              mode={mode}
              cursor={cursor}
              pointerShape="arrow"
              accessibilityLabel={explicit ? t.computerDesktopSurface : undefined}
              onInput={send}
              onWheel={(dragY, at) => send(wheelInput(dragY, at))}
            />
          ) : (
            <View
              style={{
                flex: 1,
                alignItems: 'center',
                justifyContent: 'center',
                padding: space.x6,
              }}
            >
              {message === undefined ? (
                <>
                  <LoadingIndicator color={theme.color.muted} />
                  <Text variant="support" tone="muted" style={{ marginTop: space.x4 }}>
                    {t.computerLoading}
                  </Text>
                </>
              ) : (
                <>
                  <Text
                    variant="support"
                    accessibilityRole="alert"
                    tone="muted"
                    style={{ textAlign: 'center' }}
                  >
                    {explicit && desktopNotice !== undefined ? desktopNotice : message}
                  </Text>
                  {explicit && !revoked ? (
                    <Button
                      testID="computer-desktop-reconnect"
                      label={t.computerDesktopReconnect}
                      onPress={() => {
                        viewer?.stop();
                        viewer?.start();
                      }}
                    />
                  ) : null}
                  {!revoked ? null : (
                    <View style={{ alignSelf: 'stretch', marginTop: space.x5 }}>
                      <Button
                        label={t.pairAgain}
                        tone="primary"
                        onPress={() => router.replace('/pair')}
                      />
                    </View>
                  )}
                </>
              )}
            </View>
          )}
        </View>

        {desktopNotice === undefined || !live ? null : (
          <ScrollView
            style={{ flexGrow: 0, maxHeight: '25%', backgroundColor: theme.color.warningSoft }}
            contentContainerStyle={{
              paddingHorizontal: space.x5,
              paddingVertical: space.x3,
            }}
          >
            <Text accessibilityLiveRegion="polite" variant="meta" tone="warning">
              {desktopNotice}
            </Text>
          </ScrollView>
        )}

        {explicit && live && state.releasing ? (
          <View style={{ padding: space.x5, paddingBottom: insets.bottom + space.x3 }}>
            {releaseButton}
          </View>
        ) : null}
        {explicit && live && !state.control ? (
          <View
            style={{ padding: space.x5, paddingBottom: insets.bottom + space.x3, gap: space.x3 }}
          >
            <Button
              testID="computer-desktop-takeover"
              label={t.computerDesktopTakeover}
              tone="primary"
              disabled={state.busy === true}
              onPress={() => void viewer?.setControl(true)}
            />
            {state.paused ? (
              <Button
                testID="computer-desktop-resume"
                label={t.computerVideoResume}
                disabled={state.busy === true}
                onPress={() => void viewer?.resume?.()}
              />
            ) : null}
          </View>
        ) : null}
        {!live || (explicit && !driving) ? null : (
          <View
            style={{
              paddingHorizontal: space.x5,
              paddingTop: space.x4,
              paddingBottom: tool === 'keyboard' ? space.x3 : insets.bottom + space.x3,
              gap: space.x4,
            }}
          >
            {explicit ? releaseButton : null}
            {tool === 'keyboard' ? (
              <ComputerKeyBar
                modifiers={modifiers}
                secret={secret}
                onModifier={(modifier) =>
                  setModifiers((current) =>
                    current.includes(modifier)
                      ? current.filter((entry) => entry !== modifier)
                      : [...current, modifier],
                  )
                }
                onKey={chord}
                onSecret={() => openKeyboard(!secret)}
                onHide={() => choose('mouse')}
              />
            ) : (
              <>
                {tool === 'mouse' && mode === 'trackpad' ? (
                  <ComputerMousePad
                    onClick={(button) =>
                      send({ kind: 'click', x: cursor.value.x, y: cursor.value.y, button })
                    }
                    onWheel={(dragY) => send(wheelInput(dragY, cursor.value))}
                  />
                ) : null}
                {tool === 'control' ? (
                  <View
                    accessibilityRole="radiogroup"
                    accessibilityLabel={t.computerTouchMode}
                    style={{
                      flexDirection: 'row',
                      padding: space.x2,
                      borderRadius: radius.round,
                      backgroundColor: theme.layer.raised.fill,
                    }}
                  >
                    {(['trackpad', 'direct'] as const).map((option) => (
                      <Pressable
                        key={option}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: mode === option }}
                        accessibilityLabel={
                          option === 'direct' ? t.browserDirect : t.browserTrackpad
                        }
                        onPress={() => setMode(option)}
                        style={{
                          ...rowFill,
                          minHeight: theme.touch - space.x3,
                          alignItems: 'center',
                          justifyContent: 'center',
                          borderRadius: capsuleRadius(theme.fontScale),
                          backgroundColor:
                            mode === option ? theme.layer.raised.selected : undefined,
                        }}
                      >
                        <Text variant="meta" strong={mode === option}>
                          {option === 'direct' ? t.browserDirect : t.browserTrackpad}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
                <ComputerDock tool={tool} onTool={choose} />
              </>
            )}
            <TextInput
              ref={keyboard}
              accessibilityLabel={t.browserTypeHere}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry={secret}
              textContentType={secret ? 'password' : 'none'}
              autoComplete={secret ? 'current-password' : 'off'}
              submitBehavior="submit"
              onFocus={resetField}
              onChangeText={(text) => {
                const added = addedText(typed.current, text);
                typed.current = text;
                if (added === '') return;
                for (const input of typedInputs(added, modifiers)) send(input);
                if (modifiers.length > 0) setModifiers([]);
                if (text.length > 200) resetField();
              }}
              onKeyPress={(event) => {
                if (event.nativeEvent.key === 'Backspace') chord(COMPUTER_KEYS.backspace);
              }}
              onSubmitEditing={() => {
                chord(COMPUTER_KEYS.enter);
                resetField();
              }}
              style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}
            />
          </View>
        )}
      </KeyboardAvoidingView>
    </GestureHandlerRootView>
  );
}

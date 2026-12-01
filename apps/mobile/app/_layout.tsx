import { useMounted } from '../src/ui/mounted';
import { watchRequestActivity } from '../src/host/native-live-activity';
import { useCallback, useState } from 'react';
import { Notice } from '../src/ui/request-parts';
import { DeviceAlertBanner } from '../src/ui/primitives/device-alert-banner';
import { useDeviceAlert } from '../src/ui/primitives/use-device-alert';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Platform, View, type ViewInstance } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import '../src/host/native-haptic-feedback';
import { registerPushResolveTask } from '../src/host/native-push-resolve';

import { usePushRouting } from '../src/host/push-routing';
import { hostDrawer } from '../src/ui/shell/host-drawer-state';
import { useWorkspaceNavigation } from '../src/ui/shell/native-workspace-navigation';
import { usePredictiveBack } from '../src/ui/shell/predictive-back';
import { StatisticsNotice } from '../src/ui/shell/statistics-notice';
import { BotCreationNotice } from '../src/ui/shell/bot-creation-notice';
import { ChannelCreationNotice } from '../src/ui/shell/channel-creation-notice';
import { cloudChannelRouteId } from '../src/ui/shell/cloud-channel-navigation';
import { KeyboardRoot } from '../src/ui/primitives/keyboard-frame';
import { AppDialogHost } from '../src/ui/primitives/app-dialog-host';
import { AppNoticeHost } from '../src/ui/primitives/app-notice-host';
import { noteTouch } from '../src/ui/primitives/touch-anchor';
import { sheetScreenOptions } from '../src/ui/primitives/sheet-screen';
import { statusBarOptions } from '../src/ui/shell/status-bar-options';
import { useSystemReducedMotion } from '../src/ui/primitives/use-system-reduced-motion';
import { profileScreenOptions } from '../src/ui/chat/profile-presentation';
import { CallSessionHost } from '../src/ui/chat/call-session-host';
import { swipeEntryListeners, swipeEntryOptions } from '../src/ui/shell/swipe-entry';
import { installMediaStore, runAutoCleanup } from '@botharness/host-client/media-cache';
import { nativeMediaStore } from '../src/host/native-media-store';
import { installPurgeTargets } from '../src/host/purge-caches';
import { installHostStoreOpener, retryHostStoreDeletes } from '../src/host/host-store';
import { nativeHostStoreOpener } from '../src/host/native-local-store';
import { nativePurgeTargets } from '../src/host/native-purge-targets';
import { nativeBackgroundCatchUp } from '../src/host/native-background-support';
import { HostAccentProvider } from '../src/ui/shell/host-accent-provider';
import { WindowSafeAreaProvider } from '../src/ui/shell/window-insets';
import { useDesignTheme } from '../src/ui/design/theme';
import { useStrings } from '../src/ui/strings';
import { useTheme } from '../src/ui/theme';
import { useNativeInterfacePreferences } from '../src/ui/native-interface-preferences';

registerPushResolveTask();

installMediaStore(nativeMediaStore);
installHostStoreOpener(nativeHostStoreOpener);
void retryHostStoreDeletes();
installPurgeTargets(nativePurgeTargets);
nativeBackgroundCatchUp?.scheduleBackgroundCatchUp();
setTimeout(() => {
  runAutoCleanup();
  setInterval(() => runAutoCleanup(), 24 * 60 * 60 * 1000);
}, 5000);

export const unstable_settings = { initialRouteName: '(tabs)' };

export default function RootLayout() {
  const preferences = useNativeInterfacePreferences();
  if (!preferences.loaded) return null;
  return (
    <HostAccentProvider>
      <RootNavigator />
    </HostAccentProvider>
  );
}

function RootNavigator() {
  const inlineAlert = useDeviceAlert('inline');
  const t = useStrings();
  const theme = useTheme();
  const design = useDesignTheme();
  const reducedMotion = useSystemReducedMotion();
  const [routingPending, setRoutingPending] = useState(false);
  const routing = usePushRouting(setRoutingPending, hostDrawer.captureChosenWorkspace);
  const workspace = useWorkspaceNavigation(hostDrawer.invalidateWorkspaceSources);
  const activity = useMounted(watchRequestActivity, []);
  const back = usePredictiveBack();
  const settingsPages: [string, string | undefined][] = [
    ['profile', t.accountProfile.title],
    ['profile-name', undefined],
    ['chat-name', undefined],
    ['profile-setup', undefined],
    ['uploaded-bots', t.accountProfile.uploads],
    ['usage', t.usage],
    ['model-providers', t.modelProviders.title],
    ['model-provider-account', t.modelProviders.account],
    ['voice', t.voiceSettings.title],
    ['models', t.modelConfig.title],
    ['model-preset-new', undefined],
    ['model-sub-choice', undefined],
    ['model-picker', undefined],
    ['model-preset', undefined],
    ['routing-group', undefined],
    ['prompts', t.prompts.title],
    ['im-apps', t.imApps.title],
    ['im-app', t.imApps.title],
    ['notifications', t.notifications],
    ['storage', t.storage.title],
    ['app-icon', t.appIcon],
    ['activity-count', t.activityCountSettings.title],
    ['tab-bar', t.tabBarSettings.title],
    ['pinned-conversation', t.tabBarSettings.pickerTitle],
    ['chat-background', t.chatBackground.global],
  ];
  const profileListeners = swipeEntryListeners(
    profileScreenOptions(design, reducedMotion).animation,
  );
  const stack = useCallback(
    (node: ViewInstance | null) => {
      workspace(node);
      activity(node);
      back(node);
    },
    [workspace, activity, back],
  );
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardRoot>
        <SafeAreaProvider>
          <View ref={routing} style={{ flex: 1 }} onTouchStart={noteTouch}>
            <StatusBar style={design.scheme === 'dark' ? 'light' : 'dark'} />
            <DeviceAlertBanner />
            {routingPending ? (
              <SafeAreaView edges={['top']}>
                <Notice tone="warning">{t.channelOpening}</Notice>
              </SafeAreaView>
            ) : null}
            <View ref={stack} testID="app-stack-content" style={{ flex: 1 }}>
              <WindowSafeAreaProvider>
                <Stack
                  screenOptions={{
                    ...statusBarOptions(design.scheme),
                    orientation: 'portrait',
                    headerStyle: { backgroundColor: theme.background },
                    headerTintColor: theme.ink,
                    headerShadowVisible: false,
                    headerBackButtonDisplayMode: 'minimal',
                    headerBackTitle: t.back,
                    contentStyle: { backgroundColor: theme.background },
                    unstable_nativeProps:
                      Platform.OS === 'android'
                        ? {
                            headerConfig: {
                              disableTopInsetApplication: Boolean(inlineAlert) || routingPending,
                            },
                          }
                        : {},
                  }}
                >
                  <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                  <Stack.Screen
                    name="(bot-creation)"
                    options={{ ...sheetScreenOptions(design), freezeOnBlur: true }}
                  />
                  <Stack.Screen name="create-channel" options={sheetScreenOptions(design)} />
                  <Stack.Screen
                    name="bot/[slug]"
                    options={({ route }) => ({
                      title: t.profile,
                      ...profileScreenOptions(design, reducedMotion),
                      ...swipeEntryOptions(route),
                    })}
                    listeners={profileListeners}
                  />
                  <Stack.Screen
                    name="channel-details"
                    options={({ route }) => ({
                      ...profileScreenOptions(design, reducedMotion),
                      ...swipeEntryOptions(route),
                    })}
                    listeners={profileListeners}
                  />
                  <Stack.Screen
                    name="group/[id]"
                    options={({ route }) => ({
                      title: t.groupInfo,
                      ...profileScreenOptions(design, reducedMotion),
                      ...swipeEntryOptions(route),
                    })}
                    listeners={profileListeners}
                  />
                  {settingsPages.map(([name, title]) => (
                    <Stack.Screen
                      key={name}
                      name={`settings/${name}`}
                      options={{
                        ...(title === undefined ? {} : { title }),
                        ...(name === 'profile-name' ||
                        name === 'chat-name' ||
                        name === 'profile-setup'
                          ? { headerShown: false }
                          : {}),
                        headerStyle: { backgroundColor: design.overlay.fill },
                        contentStyle: { backgroundColor: design.overlay.fill },
                      }}
                    />
                  ))}
                  <Stack.Screen
                    name="pair"
                    options={{
                      title: t.pairTitle,
                      ...sheetScreenOptions(design, true),
                    }}
                  />
                  <Stack.Screen
                    name="share"
                    options={{
                      title: t.share.title,
                      ...sheetScreenOptions(design, true),
                    }}
                  />
                  <Stack.Screen
                    name="private-input"
                    options={{
                      ...sheetScreenOptions(design, true),
                      title: t.privateInputOpen,
                    }}
                  />
                  <Stack.Screen name="inbox/[id]" options={{ title: t.inbox }} />
                  <Stack.Screen name="hidden-chats" options={{ title: t.hiddenChats.title }} />
                  <Stack.Screen
                    name="conversation-section"
                    options={{
                      ...sheetScreenOptions(design, true),
                      title: t.rowActions.section,
                      headerShown: Platform.OS !== 'android',
                    }}
                  />
                  <Stack.Screen
                    name="cloud-join"
                    options={{
                      title: t.cloudJoin.title,
                    }}
                  />
                  <Stack.Screen
                    name="cloud-services"
                    options={{
                      title: t.cloud.title,
                    }}
                  />
                  <Stack.Screen
                    name="cloud-organizations"
                    options={{
                      title: t.cloudOrganizations.title,
                    }}
                  />
                  <Stack.Screen
                    name="cloud-invitations"
                    options={{
                      title: t.cloudInvitations.title,
                    }}
                  />
                  <Stack.Screen
                    name="cloud-agents"
                    options={{
                      title: t.cloudAgents.title,
                    }}
                  />
                  <Stack.Screen
                    name="cloud-channels"
                    dangerouslySingular={cloudChannelRouteId}
                    options={{
                      title: t.cloudChannels.title,
                    }}
                  />
                  <Stack.Screen
                    name="message-feedback"
                    options={{ title: t.feedback.title, presentation: 'modal' }}
                  />
                  <Stack.Screen name="notifications" options={{ title: t.notifications }} />
                  <Stack.Screen
                    name="browser/[slug]"
                    options={{
                      title: t.profileBrowser,
                      presentation: 'fullScreenModal',
                      gestureEnabled: false,
                    }}
                  />
                  <Stack.Screen
                    name="call/[slug]"
                    options={{
                      title: t.call.title,
                      orientation: 'portrait',
                      presentation: 'fullScreenModal',
                      headerShown: false,
                      gestureEnabled: false,
                    }}
                  />
                  <Stack.Screen
                    name="computer/[slug]"
                    options={{
                      title: t.profileComputer,
                      orientation: Platform.OS === 'android' ? 'all' : 'portrait',
                      presentation: Platform.OS === 'ios' ? 'card' : 'fullScreenModal',
                      headerShown: false,
                      gestureEnabled: false,
                    }}
                  />
                  <Stack.Screen
                    name="host-look"
                    options={{
                      title: t.hostLook,
                      ...sheetScreenOptions(design, true),
                    }}
                  />
                  <Stack.Screen
                    name="folder-look"
                    options={{
                      title: t.hostSessions.folderLook,
                      ...sheetScreenOptions(design, true),
                    }}
                  />
                  <Stack.Screen
                    name="sign-in"
                    options={{ ...sheetScreenOptions(design, true), title: t.emailSignIn.title }}
                  />
                  <Stack.Screen
                    name="member-pairing"
                    options={{ title: t.memberPairing.title, ...sheetScreenOptions(design, true) }}
                  />
                  <Stack.Screen
                    name="environment"
                    options={{
                      ...sheetScreenOptions(design),
                      sheetAllowedDetents: [0.5, 1],
                      title: t.environmentSheet.title,
                    }}
                  />
                  <Stack.Screen
                    name="host-connection"
                    options={{
                      title: t.connectionRoutes.title,
                      ...sheetScreenOptions(design, true),
                    }}
                  />
                </Stack>
              </WindowSafeAreaProvider>
            </View>
            <CallSessionHost />
            <BotCreationNotice />
            <ChannelCreationNotice />
            <StatisticsNotice />
            <DeviceAlertBanner placement="overlay" />
            <AppNoticeHost />
            <AppDialogHost />
          </View>
        </SafeAreaProvider>
      </KeyboardRoot>
    </GestureHandlerRootView>
  );
}

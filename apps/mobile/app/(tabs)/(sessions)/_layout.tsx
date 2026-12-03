import { Stack } from 'expo-router';
import { Platform } from 'react-native';
import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router/react-navigation';
import { SessionDrawer } from '../../../src/features/sessions/session-drawer';
import { chatStackOptions } from '../../../src/ui/chat/chat-timeline-chrome';
import { useDesignTheme } from '../../../src/ui/design/theme';
import { useSessionNavigationStyle } from '../../../src/ui/interface-preferences';
import { sessionsStackOptions, TabStack } from '../../../src/ui/shell/tab-stack';

export const unstable_settings = { initialRouteName: 'sessions' };

export default function SessionsLayout() {
  const theme = useDesignTheme();
  const options = sessionsStackOptions(
    useSessionNavigationStyle(),
    chatStackOptions(theme.color.base),
    Platform.OS === 'android' ? 'android' : 'ios',
  );
  return (
    <ThemeProvider value={theme.scheme === 'dark' ? DarkTheme : DefaultTheme}>
      <SessionDrawer>
        <TabStack>
          <Stack.Screen name="sessions" options={options.root} />
          <Stack.Screen name="new-session" options={options.newSession} />
          <Stack.Screen
            name="session/[id]"
            options={options.session}
            {...(options.sessionSingular === undefined
              ? {}
              : { dangerouslySingular: options.sessionSingular })}
          />
        </TabStack>
      </SessionDrawer>
    </ThemeProvider>
  );
}

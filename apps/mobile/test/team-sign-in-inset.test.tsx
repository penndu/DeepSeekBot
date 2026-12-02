// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

const scroll = vi.hoisted(() => ({ content: undefined as unknown }));
vi.mock('react-native', async () => {
  const shim = await import('./react-native-shim');
  return {
    ...shim,
    useWindowDimensions: () => ({ width: 390, height: 844, scale: 3, fontScale: 2 }),
  };
});
vi.mock('react-native-keyboard-controller', async () => {
  const shim = await import('./keyboard-controller-shim');
  return {
    ...shim,
    KeyboardAwareScrollView: (props: { contentContainerStyle?: unknown; children?: ReactNode }) => {
      scroll.content = props.contentContainerStyle;
      return <div>{props.children}</div>;
    },
  };
});
vi.mock('react-native-reanimated', () => import('./reanimated-shim'));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 48, left: 0, right: 0 }),
}));
vi.mock('expo-haptics', () => import('./expo-haptics-shim'));
vi.mock('react-native-worklets', () => ({ scheduleOnRN: (callback: () => void) => callback() }));
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null, Circle: () => null }));
vi.mock('react-native-gesture-handler', () => import('./gesture-handler-shim'));
vi.mock('expo-symbols', () => ({ SymbolView: () => null }));
vi.mock('expo-constants', () => ({ default: { deviceName: 'Test phone' } }));
vi.mock('expo-router', () => ({
  useRouter: () => ({ dismissTo: vi.fn(), back: vi.fn() }),
  useLocalSearchParams: () => ({ i: 'invite' }),
  useFocusEffect: () => undefined,
  usePreventRemove: () => undefined,
}));
vi.mock('../src/host/host-session', () => ({ hostSession: { getState: () => ({ hosts: [] }) } }));
vi.mock('../src/host/native-carrier', () => ({ nativeCarrier: () => ({}) }));
vi.mock('../src/ui/chat/sheet', () => ({ SHEET_GROUP: 'sheet' }));
vi.mock('@botharness/host-client/pairing', () => ({ revokePairing: vi.fn() }));
vi.mock('@botharness/host-client/team-client', () => ({
  parseTeamInvitation: () => ({ ok: true, value: { host: { name: 'Studio' }, username: 'bob' } }),
  signInAgainInvitation: vi.fn(),
  signInTeamDevice: vi.fn(),
  changeTeamDevicePassword: vi.fn(),
}));
vi.mock('../src/host/native-conversation-filter', () => ({ conversationFilter: { set: vi.fn() } }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));
vi.mock('@botharness/host-client/password-sign-in', () => ({ discoverHostAddress: vi.fn() }));

import TeamSignInScreen from '../app/pair/team';
import { space } from '../src/ui/design/tokens';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

it('pads the end of team sign-in above the system bars at large text', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<TeamSignInScreen />));
  const style = Object.assign({}, ...[scroll.content].flat(Infinity));
  expect(style).toMatchObject({ paddingBottom: 48 + space.x5 });
  act(() => root.unmount());
  host.remove();
});

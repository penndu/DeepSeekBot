// @vitest-environment jsdom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { channelNavigationHarness } from './channel-navigation-harness';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { RosterBot, RosterChannel } from '@botharness/host-client/client';
import { ConversationScreen, type ChatPlace } from '../src/ui/chat/conversation-screen';
import { hostDraftKey } from '../src/host/source-drafts';
import { composerDrafts, sourceDrafts } from './native-source-drafts-shim';

const {
  state,
  visibility,
  navigation,
  mockReanimated,
  mockHostSession,
  mockNativeHeader,
  mockChatHeaderActions,
  mockSwipeOpen,
  mockConversationTopBar,
  mockHeaderChrome,
  mockKeyboardController,
  mockKeyboardFrame,
  mockMessageBubble,
  resetConversation,
} = await vi.hoisted(() => import('./conversation-navigation-mocks'));

let profileHistory = channelNavigationHarness();

vi.mock('../src/ui/chat/model-brand-icon', () => ({
  ModelBrandIcon: ({ brand }: { brand?: string }) => <span data-model-brand={brand} />,
}));

vi.mock('../src/host/native-host-look', () => ({
  useHostLook: () => ({ icon: { kind: 'symbol', id: 'desktop' } }),
}));

vi.mock('../src/ui/chat/skill-suggestions', () => ({ SkillSuggestions: () => null }));

vi.mock('../src/ui/chat/mark-read', () => ({ useMarkRead: () => visibility.read }));

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

vi.mock('expo-image', () => ({ Image: () => null }));

vi.mock('expo-sharing', () => ({ isAvailableAsync: vi.fn(), shareAsync: vi.fn() }));

vi.mock('react-native-view-shot', () => ({ captureRef: vi.fn(), releaseCapture: vi.fn() }));

vi.mock('react-native-svg', () => ({ default: () => null, Circle: () => null, Path: () => null }));

vi.mock('../src/ui/chat/delivery-sheet', () => ({ DeliverySheet: () => null }));

vi.mock('../src/ui/shell/recent-chats', () => ({
  chatHref: () => '',
  useRecentChat: () => visibility.recent,
}));

vi.mock('../src/host/native-source-drafts', () => import('./native-source-drafts-shim'));

vi.mock('../src/host/native-live-activity', () => ({
  useRequestActivity: () => ({ ready: true, busy: false, tracking: false }),
  requestActivitySession: { start: async () => {}, stop: async () => {} },
}));

vi.mock('expo-router', () => ({
  useNavigationContainerRef: () => profileHistory.navigation,
  useIsFocused: () => state.focused,
  usePreventRemove: () => {},
  Stack: {
    Screen: ({
      options,
    }: {
      options: {
        headerLeft?: () => ReactNode;
        headerRight?: () => ReactNode;
        headerTitle?: string | (() => ReactNode);
        headerBackVisible?: boolean;
        headerBlurEffect?: string;
        unstable_headerLeftItems?: () => Array<{
          type: string;
          element?: ReactNode;
          label?: string;
          onPress?: () => void;
        }>;
        unstable_headerRightItems?: () => Array<{
          type?: string;
          element?: ReactNode;
          label?: string;
          onPress?(): void;
        }>;
      };
    }) => (
      <header
        data-back-visible={String(options.headerBackVisible)}
        data-blur={options.headerBlurEffect ?? 'none'}
      >
        {options.unstable_headerLeftItems?.().map((item, index) => (
          <span key={index} data-item={item.type}>
            {item.type === 'button' ? (
              <button type="button" onClick={item.onPress}>
                {item.label}
              </button>
            ) : (
              item.element
            )}
          </span>
        )) ??
          options.headerLeft?.() ??
          null}
        <aside data-testid="trailing-header">
          {typeof options.headerTitle === 'function' ? options.headerTitle() : null}
          {options.unstable_headerRightItems?.().map((item, index) =>
            item.type === 'custom' ? (
              <span key={index}>{item.element}</span>
            ) : (
              <button type="button" key={index} onClick={item.onPress}>
                {item.label}
              </button>
            ),
          ) ?? options.headerRight?.()}
        </aside>
      </header>
    ),
  },
  useRouter: () => ({
    push: (href: { pathname: string; params?: object }) => {
      navigation.push(href);
      profileHistory.push(href.pathname.slice(1), href.params);
    },
    canGoBack: () => state.history.length > 1,
    back: () => state.history.pop(),
    replace: (href: string) => state.history.splice(-1, 1, href),
    dismissTo: (href: string) => {
      const index = state.history.lastIndexOf(href);
      if (index < 0) state.history.splice(-1, 1, href);
      else state.history.splice(index + 1);
    },
  }),
}));

vi.mock('react-native-gesture-handler', () => import('./gesture-handler-shim'));

vi.mock('react-native', async () => {
  const shim = await import('./react-native-shim');
  return { ...shim, KeyboardAvoidingView: shim.View };
});

vi.mock('react-native-reanimated', mockReanimated);

vi.mock('react-native-worklets', () => ({ scheduleOnRN: (callback: () => void) => callback() }));

vi.mock('../src/host/host-session', mockHostSession);

vi.mock('../src/host/share-attachment', () => ({ shareAttachment: vi.fn() }));

vi.mock('../src/host/native-dm-activity', () => ({ useHiddenDmActivity: () => [] }));

vi.mock('../src/host/native-message-display', () => ({
  useMessageDisplay: () => state.display,
}));

vi.mock('../src/host/native-send-jump', () => ({
  sendJumpPreferences: {
    getSnapshot: () => ({ enabled: false, loaded: true, storageError: false }),
  },
}));

vi.mock('../src/host/native-delivery-receipts', () => ({
  useDeliveryReceiptPreferences: () => ({
    enabled: state.receipts,
    loaded: true,
    storageError: false,
  }),
}));

vi.mock('../src/host/native-chat-background', () => ({
  useChatBackgrounds: () => undefined,
  chatBackgrounds: { resolve: () => ({ kind: 'default' }) },
  backgroundImageUri: (id: string) => id,
}));

vi.mock('../src/ui/chat/chat-background', () => ({ ChatBackground: () => null }));

vi.mock('../src/host/pick-files', () => ({ MAX_PICKED: 10, pickFiles: vi.fn() }));

vi.mock('../src/host/speech', () => ({
  useDictation: () => ({ state: { status: 'idle' }, mountRef: () => undefined }),
}));

vi.mock('../src/ui/surface/system-surface', async (original) => ({
  ...(await original<typeof import('../src/ui/surface/system-surface')>()),
  systemGlass: () => state.glassHeader,
}));
vi.mock('../src/ui/chat/native-header', mockNativeHeader);

vi.mock('../src/ui/chat/chat-header-actions', mockChatHeaderActions);

vi.mock('../src/ui/chat/bot-profile-screen', () => ({ BotProfileScreen: () => null }));

vi.mock('../src/ui/chat/group-profile-screen', () => ({ GroupProfileScreen: () => null }));

vi.mock('../src/ui/chat/channel-details-screen', () => ({ ChannelDetailsScreen: () => null }));

vi.mock('../src/ui/shell/swipe-open', mockSwipeOpen);

vi.mock('../src/ui/chat/conversation-top-bar', mockConversationTopBar);

vi.mock('../src/ui/chat/header-chrome', mockHeaderChrome);

vi.mock('../src/ui/primitives/keyboard-frame', mockKeyboardFrame);
vi.mock('react-native-keyboard-controller', mockKeyboardController);

vi.mock('../src/ui/chat/speaker-row', async () => {
  const { createContext } = await import('react');
  return {
    SpeakerStageContext: createContext(undefined),
    createSpeakerRegistry: () => ({ setGroups() {} }),
  };
});

vi.mock('../src/ui/chat/approval-card', () => ({ ApprovalCard: () => null }));

vi.mock('../src/ui/chat/grant-request-card', () => ({ GrantRequestCard: () => null }));

vi.mock('../src/ui/chat/private-input-card', () => ({ PrivateInputCard: () => null }));

vi.mock('../src/ui/chat/activity-row', () => ({ ActivityRow: () => null }));

vi.mock('../src/ui/chat/question-card', () => ({ QuestionCard: () => null }));

vi.mock('../src/ui/chat/channel-title', () => ({
  ChannelTitle: ({ channel, fallback }: { channel?: RosterChannel; fallback: string }) => (
    <span data-testid="channel-title">{channel?.name ?? fallback}</span>
  ),
}));

vi.mock('../src/ui/bot-avatar', () => ({ BotAvatar: () => null, BotPortrait: () => null }));

vi.mock('../src/ui/chat/composer', () => ({
  Composer: ({
    value,
    onChange,
    onSelection,
    above,
  }: import('react').ComponentProps<typeof import('../src/ui/chat/composer').Composer>) => (
    <div data-testid="composer-input">
      {above}
      <textarea
        data-testid="composer-text"
        value={value}
        onChange={(event) => {
          onChange(event.currentTarget.value);
          onSelection?.(event.currentTarget.value.length);
        }}
      />
      <button
        type="button"
        data-testid="composer-caret-end"
        onClick={() => onSelection?.(value.length)}
      />
    </div>
  ),
}));

vi.mock('../src/ui/chat/image-viewer', () => ({ ImageViewer: () => null }));

vi.mock('../src/ui/chat/jump-to-latest', () => ({ JumpToLatest: () => null }));

vi.mock('../src/ui/chat/pull-to-compose-hint', () => ({ PullToComposeHint: () => null }));

vi.mock('../src/ui/chat/clipboard-image', () => ({
  ClipboardImageOffer: () => null,
  useClipboardImage: () => ({ offered: false, used: () => {} }),
}));

vi.mock('expo-haptics', () => import('./expo-haptics-shim'));

vi.mock('../src/ui/chat/message-actions', () => ({ MessageActions: () => null }));

vi.mock('../src/ui/chat/message-bubble', mockMessageBubble);

vi.mock('../src/ui/chat/message-menu', () => ({ copyMessage: vi.fn(), shareText: vi.fn() }));

vi.mock('../src/ui/chat/mention-suggestions', () => ({
  MentionSuggestions: ({
    candidates,
  }: {
    candidates: readonly import('../src/ui/chat/mention-draft').MentionCandidate[];
  }) => (
    <ul data-testid="mention-suggestions">
      {candidates.map((candidate) => {
        const label = candidate.kind === 'bot' ? candidate.bot.displayName : candidate.label;
        return <li key={label}>{label}</li>;
      })}
    </ul>
  ),
}));

vi.mock('../src/ui/chat/working-status', () => ({
  WorkingStatus: ({ bots }: { bots: RosterBot[] }) =>
    bots.length ? <span data-testid="pending">pending</span> : null,
}));

vi.mock('../src/ui/chat/time-separator', () => ({ TimeSeparator: () => null }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | undefined;
let container: HTMLElement | undefined;

const place: ChatPlace = { kind: 'channel', channelId: 'group-a' };
const draftKey = hostDraftKey('computer_a', 'channel', 'group-a');

beforeEach(() => {
  resetConversation();
  state.host.roster.bots = [
    {
      slug: 'swipe',
      displayName: 'Swipe Test',
      state: 'idle',
      roles: [],
      computerAccess: false,
      browserAccess: false,
      paused: false,
    },
  ];
  state.host.roster.channels = [
    { id: 'group-a', name: 'Review group', members: ['swipe'], memberCount: 1 },
  ];
  sourceDrafts.removeWhere(() => true);
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = undefined;
});

async function render() {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(<ConversationScreen place={place} focus={undefined} />));
  return container;
}

const suggestions = (view: HTMLElement) =>
  view.querySelector('[data-testid="mention-suggestions"]');

it('keeps mention suggestions closed when a group draft with an open @ query is restored', async () => {
  sourceDrafts.set(draftKey, 'ask @Swi');
  const view = await render();
  await act(async () =>
    view.querySelector<HTMLButtonElement>('[data-testid="composer-caret-end"]')!.click(),
  );
  expect(view.querySelector<HTMLTextAreaElement>('[data-testid="composer-text"]')!.value).toBe(
    'ask @Swi',
  );
  expect(suggestions(view)).toBeNull();
});

it('keeps mention suggestions closed when a restored draft ends after a mention entity', async () => {
  sourceDrafts.set(draftKey, '@Swipe Test hi');
  composerDrafts.set(draftKey, {
    mentions: [{ botSlug: 'swipe', label: 'Swipe Test', start: 0, end: 11 }],
    skills: [],
    files: [],
    reply: undefined,
  });
  const view = await render();
  await act(async () =>
    view.querySelector<HTMLButtonElement>('[data-testid="composer-caret-end"]')!.click(),
  );
  expect(suggestions(view)).toBeNull();
});

it('opens mention suggestions when the user types an @ query', async () => {
  const view = await render();
  const input = view.querySelector<HTMLTextAreaElement>('[data-testid="composer-text"]')!;
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    setter.call(input, 'ask @Swi');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(suggestions(view)?.textContent).toContain('Swipe Test');
});

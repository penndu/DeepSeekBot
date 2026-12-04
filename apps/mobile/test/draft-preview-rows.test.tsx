// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null, Circle: () => null }));
vi.mock('expo-router', () => ({ Link: () => null }));
vi.mock('../src/host/native-source-drafts', () => import('./native-source-drafts-shim'));
vi.mock('../src/ui/bot-avatar', () => ({ BotAvatar: () => null, BotPortrait: () => null }));
vi.mock('../src/ui/chat/group-mark', () => ({ GroupMark: () => null }));
vi.mock('../src/ui/chat/model-brand-icon', () => ({ ModelBrandIcon: () => null }));
vi.mock('../src/ui/chat/row-status-glyph', () => ({ RowStatusGlyph: () => null }));
vi.mock('../src/ui/shell/host-tile', () => ({ HostGlyph: () => null }));
vi.mock('../src/ui/shell/icons', () => import('./shell-icons-shim'));
vi.mock('../src/ui/primitives/resource-image', () => ({ ResourceImage: () => null }));
vi.mock('../src/host/native-host-look', () => ({
  useHostLook: () => ({ icon: { kind: 'symbol', id: 'desktop' } }),
}));

import { ConversationRow } from '../src/ui/chat/conversation-row';
import { conversations } from '../src/ui/chat/conversations';
import { conversationDraftKey, sessionDraftKey } from '../src/ui/chat/draft-preview';
import { SessionDrawerRow } from '../src/features/sessions/session-drawer-row';
import type { SessionQueryRow } from '../src/features/sessions/session-query-model';
import { emptyComposerExtras } from '../src/host/composer-drafts';
import { composerDrafts, sourceDrafts } from './native-source-drafts-shim';
import { t } from '../src/ui/strings';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | undefined;
let host: HTMLDivElement | undefined;

beforeEach(() => {
  sourceDrafts.removeWhere(() => true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = undefined;
});

const [group] = conversations(
  {
    bots: [],
    channels: [
      {
        id: 'group-a',
        name: 'Review group',
        memberCount: 1,
        members: ['qa'],
        preview: 'Last reply',
        previewAt: '2026-12-04T08:00:00Z',
      },
    ],
  },
  [],
);
const groupKey = conversationDraftKey(
  group as Extract<typeof group, { kind: 'channel' }>,
  'computer_a',
);
const marker = t.draftPreview.marker;

function renderGroup() {
  act(() =>
    root!.render(
      <ConversationRow row={group!} now={new Date('2026-12-04T09:00:00Z')} draftKey={groupKey} />,
    ),
  );
  const row = host!.querySelector('button')!;
  return {
    marker: () => host!.querySelector('[data-testid="draft-marker"]'),
    text: () => row.textContent,
    label: () => row.getAttribute('aria-label'),
  };
}

describe('Chats row draft preview', () => {
  it('replaces the last message with the marked draft while one exists', () => {
    sourceDrafts.set(groupKey, 'Ship it\n tomorrow');
    const row = renderGroup();
    expect(row.marker()?.textContent).toBe(`${marker} `);
    expect(row.text()).toContain(`${marker} Ship it tomorrow`);
    expect(row.text()).not.toContain('Last reply');
    expect(row.label()).toContain(`${marker} Ship it tomorrow`);
  });

  it('follows the draft store live and falls back to the last message once sent', () => {
    const row = renderGroup();
    expect(row.marker()).toBeNull();
    expect(row.text()).toContain('Last reply');
    act(() => sourceDrafts.set(groupKey, 'first'));
    expect(row.text()).toContain(`${marker} first`);
    act(() => sourceDrafts.set(groupKey, 'first words'));
    expect(row.text()).toContain(`${marker} first words`);
    act(() => void sourceDrafts.take(groupKey));
    expect(row.marker()).toBeNull();
    expect(row.text()).toContain('Last reply');
  });

  it('marks attachment-only and reply-only drafts', () => {
    const row = renderGroup();
    act(() =>
      composerDrafts.set(groupKey, {
        ...emptyComposerExtras,
        files: [
          {
            id: 'a',
            kind: 'image',
            uri: 'file:///photo.png',
            name: 'photo.png',
            read: async () => new Blob(),
          },
        ],
      }),
    );
    expect(row.text()).toContain(`${marker} ${t.draftPreview.image}`);
    act(() =>
      composerDrafts.set(groupKey, {
        ...emptyComposerExtras,
        reply: {
          id: 'm1',
          at: '2026-12-04T08:00:00Z',
          author: 'bot',
          bot: 'qa',
          body: 'Earlier',
          attachments: [],
          delivery: 'committed',
        },
      }),
    );
    expect(row.text()).toContain(`${marker} ${t.draftPreview.reply}`);
    act(() => composerDrafts.set(groupKey, emptyComposerExtras));
    expect(row.marker()).toBeNull();
  });

  it('ignores a whitespace-only draft', () => {
    sourceDrafts.set(groupKey, '  \n ');
    const row = renderGroup();
    expect(row.marker()).toBeNull();
    expect(row.text()).toContain('Last reply');
  });
});

describe('Session drawer row draft preview', () => {
  const session = {
    sessionId: 'fresh',
    title: 'Fresh work',
    folderName: 'botharness',
    cwd: '/work/botharness',
    source: { kind: 'native' },
    running: false,
    lastPromptAt: 0,
    updatedAt: 0,
    hostId: 'computer_a',
    hostName: 'Studio',
  } as unknown as SessionQueryRow;
  const key = sessionDraftKey('computer_a', 'fresh');

  it('shows a marked draft line that follows the store and clears on send', () => {
    act(() =>
      root!.render(
        <SessionDrawerRow
          row={session}
          client={undefined}
          showHost={false}
          selected={false}
          now={0}
          onPress={() => {}}
        />,
      ),
    );
    const line = () => host!.querySelector('[data-testid="session-draft-fresh"]');
    expect(line()).toBeNull();
    act(() => sourceDrafts.set(key, 'Check the logs'));
    expect(line()?.textContent).toBe(`${marker} Check the logs`);
    expect(
      host!.querySelector('[data-testid="host-session-fresh"]')!.getAttribute('aria-label'),
    ).toContain(`${marker} Check the logs`);
    act(() => void sourceDrafts.take(key));
    expect(line()).toBeNull();
  });
});

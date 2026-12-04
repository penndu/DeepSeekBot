// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

const device = vi.hoisted(() => ({ os: 'android', scale: 1 }));
vi.mock('expo-router', () => ({
  Link: () => {
    throw new Error('Navigation is outside the conversation row layout fixture');
  },
}));
vi.mock('../src/host/native-source-drafts', () => import('./native-source-drafts-shim'));
vi.mock('react-native', async () => {
  const shim = await import('./react-native-shim');
  type Props = Record<string, unknown> & { children?: ReactNode };
  const attributes = (props: Props) => ({
    'aria-label': props.accessibilityLabel as string | undefined,
    'data-style': JSON.stringify(
      shim.StyleSheet.flatten(
        typeof props.style === 'function' ? props.style({ pressed: false }) : props.style,
      ),
    ),
  });
  return {
    ...shim,
    Platform: {
      get OS() {
        return device.os;
      },
    },
    useWindowDimensions: () => ({ width: 320, height: 844, scale: 3, fontScale: device.scale }),
    Dimensions: {
      get: () => ({ width: 320, height: 844, scale: 3, fontScale: device.scale }),
      addEventListener: (_event: string, _changed: () => void) => ({ remove() {} }),
    },
    View: (props: Props) => createElement('div', attributes(props), props.children),
    Pressable: (props: Props) =>
      createElement(
        'button',
        {
          ...attributes(props),
          onClick: () => (props.onPress as (() => void) | undefined)?.(),
        },
        props.children,
      ),
    Text: (props: Props) =>
      createElement(
        'span',
        {
          ...attributes(props),
          'data-lines': props.numberOfLines,
          'data-ellipsis': props.ellipsizeMode,
          'data-scaling': String(props.allowFontScaling),
          'data-maximum': props.maxFontSizeMultiplier,
          'data-fit': String(props.adjustsFontSizeToFit),
        },
        props.children,
      ),
  };
});
vi.mock('../src/ui/bot-avatar', () => ({ BotAvatar: () => null }));
vi.mock('../src/ui/chat/group-mark', () => ({ GroupMark: () => null }));
vi.mock('../src/ui/chat/row-status-glyph', () => ({
  RowStatusGlyph: ({ status }: { status: string }) =>
    status === 'none' ? null : createElement('i', { 'data-status': status }),
}));
vi.mock('../src/ui/shell/host-tile', () => ({ HostGlyph: () => createElement('i') }));
vi.mock('../src/ui/shell/icons', async () => ({
  ...(await import('./shell-icons-shim')),
  CloudIcon: () => createElement('i'),
  ComputerIcon: () => createElement('i'),
}));

import { View } from 'react-native';
import { ConversationRow, ConversationRowFrame } from '../src/ui/chat/conversation-row';
import { conversations, shortTime } from '../src/ui/chat/conversations';
import { useDesignTheme } from '../src/ui/design/theme';
import { rowFill } from '../src/ui/design/tokens';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | undefined;
let host: HTMLDivElement | undefined;
afterEach(() => {
  device.scale = 1;
  act(() => root?.unmount());
  host?.remove();
  root = undefined;
});

const title = 'HarborBot — a long conversation title with 中文';
const preview = '42 — the complete preview remains available when the visible text truncates';
const label = `${title}, ${preview}`;
const onPress = vi.fn();

function Fixture({
  time = '12:39',
  menu = false,
  sourceLabel,
}: {
  time?: string;
  menu?: boolean;
  sourceLabel?: string | undefined;
}) {
  const theme = useDesignTheme();
  return (
    <View style={{ width: 320, flexDirection: 'row' }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <ConversationRowFrame
          title={title}
          source="computer"
          sourceLabel={sourceLabel}
          label={label}
          preview={preview}
          time={time}
          status="working"
          avatar={null}
          onPress={onPress}
        />
      </View>
      {menu ? (
        <View accessibilityLabel="Reserved action target" style={{ width: theme.touch }} />
      ) : null}
    </View>
  );
}

function render(time = '12:39', menu = false, all = true) {
  if (!root) {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  }
  act(() =>
    root!.render(<Fixture time={time} menu={menu} sourceLabel={all ? 'Research' : undefined} />),
  );
  const text = (value: string) =>
    [...host!.querySelectorAll('span')].find((el) => el.textContent === value)!;
  return { view: host!, name: text(title), preview: text(preview), time: text(time) };
}

function style(element: Element): Record<string, unknown> {
  return JSON.parse(element.getAttribute('data-style') ?? '{}');
}

describe.each(['android', 'ios'])('Chats row layout contract on %s', (os) => {
  it.each([1, 1.3])('keeps two lines at scale %s, including beside an action target', (scale) => {
    device.os = os;
    device.scale = scale;
    for (const menu of [false, true]) {
      const row = render('12:39', menu);
      const source = row.name.parentElement!;
      const header = source.parentElement!;
      const content = header.parentElement!;
      expect(style(header)).toMatchObject({ flexDirection: 'row', alignItems: 'center' });
      expect(style(content)).toMatchObject({ ...rowFill, minWidth: 0 });
      expect(style(source)).toMatchObject({ ...rowFill, minWidth: 0 });
      expect(style(row.name)).toMatchObject({ ...rowFill, minWidth: 0 });
      expect(source.children).toHaveLength(1);
      expect(source.getAttribute('aria-label')).toContain(title);
      expect(row.name.dataset.ellipsis).toBe('tail');
      expect(row.time.parentElement).toBe(header);
      expect(style(row.time)).toMatchObject({ flexShrink: 0 });
      expect(content.children).toHaveLength(2);
      expect(row.preview.parentElement).toBe(content.children[1]);
      expect(row.preview.parentElement!.querySelector('[data-status="working"]')).not.toBeNull();
      for (const text of [row.name, row.time, row.preview]) {
        expect(text.dataset.lines).toBe(text === row.time ? undefined : '1');
        expect(text.dataset.scaling).not.toBe('false');
        expect(text.dataset.maximum).toBeUndefined();
        expect(text.dataset.fit).not.toBe('true');
      }
      expect(row.view.querySelector('button')!.getAttribute('aria-label')).toBe(label);
      const target = row.view.querySelector('[aria-label="Reserved action target"]');
      expect(target === null).toBe(!menu);
      if (target) expect(style(target).width).toBe(os === 'android' ? 48 : 44);
    }
  });

  it.each([2, 3.571])(
    'gives the name the row and moves the time to its own line at scale %s',
    (scale) => {
      device.os = os;
      device.scale = scale;
      for (const menu of [false, true]) {
        const row = render('12:39', menu);
        const source = row.name.parentElement!;
        const header = source.parentElement!;
        const content = header.parentElement!;
        expect(style(content)).toMatchObject({ ...rowFill, minWidth: 0 });
        expect(row.name.dataset.lines).toBe('2');
        expect(row.name.dataset.ellipsis).toBe('tail');
        expect(header.children).toHaveLength(1);
        expect(content.children).toHaveLength(3);
        expect(row.time.parentElement).toBe(content.children[1]);
        expect(style(content.children[1]!)).toMatchObject({
          flexDirection: 'row',
          flexWrap: 'wrap',
        });
        expect(row.preview.parentElement).toBe(content.children[2]);
        expect(row.preview.dataset.lines).toBe('1');
        for (const text of [row.name, row.time, row.preview]) {
          expect(text.dataset.scaling).not.toBe('false');
          expect(text.dataset.maximum).toBeUndefined();
          expect(text.dataset.fit).not.toBe('true');
        }
      }
    },
  );

  it.each([1, 2])(
    'omits the timestamp slot without adding an empty metadata line at scale %s',
    (scale) => {
      device.os = os;
      device.scale = scale;
      const row = render('');
      const header = row.name.parentElement!.parentElement!;
      expect(header.children).toHaveLength(1);
      expect(header.parentElement!.children).toHaveLength(2);
      expect(row.preview.parentElement).toBe(header.nextElementSibling);
      expect(row.view.textContent).not.toContain('12:39');
      onPress.mockClear();
      act(() => row.view.querySelector('button')!.click());
      expect(onPress).toHaveBeenCalledOnce();
    },
  );
});

it('moves the environment mark from the name to the avatar corner in the All view', () => {
  const row = render();
  const source = row.name.parentElement!;
  expect(source.getAttribute('aria-label')).toContain('Research');
  expect(source.querySelector('i')).toBeNull();
  expect(row.view.textContent).not.toContain('Research');
  const avatar = row.view.querySelector('button')!.children[0]!;
  const mark = avatar.querySelector('i:not([data-status])');
  expect(mark).not.toBeNull();
  expect(style(mark!.parentElement!.parentElement!)).toMatchObject({
    position: 'absolute',
    bottom: -2,
  });
});

it('shows no environment mark when one environment is selected', () => {
  const row = render('12:39', false, false);
  expect(row.view.querySelector('i:not([data-status])')).toBeNull();
});

describe.each(['android', 'ios'])('Empty conversation time on %s', (os) => {
  it.each(['dm', 'group'] as const)(
    'renders creation time then replaces it with the first message time for %s',
    (type) => {
      device.os = os;
      const createdAt = '2026-10-14T07:00:00.000Z';
      const messageAt = '2026-10-14T09:00:00.000Z';
      const now = new Date(messageAt);
      host = document.createElement('div');
      document.body.append(host);
      root = createRoot(host);
      for (const at of [undefined, messageAt]) {
        const preview = at === undefined ? {} : { preview: 'First reply', previewAt: at };
        const rows = conversations(
          {
            bots:
              type === 'dm'
                ? [
                    {
                      slug: 'qa',
                      displayName: 'QA Bot',
                      roles: [],
                      computerAccess: false,
                      browserAccess: false,
                      state: 'idle',
                      paused: false,
                      dmChannelId: 'qa-channel',
                      ...preview,
                    },
                  ]
                : [],
            channels:
              type === 'group'
                ? [
                    {
                      id: 'qa-channel',
                      name: 'QA group',
                      memberCount: 1,
                      members: ['qa'],
                      ...preview,
                    },
                  ]
                : [],
            activityChannels: [{ id: 'qa-channel', name: 'QA', type, members: ['qa'], createdAt }],
          },
          [],
        );
        act(() => root!.render(<ConversationRow row={rows[0]!} now={now} />));
        const time = shortTime(at ?? createdAt, now);
        const text = [...host.querySelectorAll('span')].find(
          (element) => element.textContent === time,
        );
        expect(text).toBeDefined();
        expect(style(text!)).toMatchObject({ flexShrink: 0 });
        expect(host.querySelector('button')!.getAttribute('aria-label')).toMatch(
          new RegExp(`, ${time}$`),
        );
        if (at !== undefined) expect(host.textContent).not.toContain(shortTime(createdAt, now));
      }
    },
  );
});

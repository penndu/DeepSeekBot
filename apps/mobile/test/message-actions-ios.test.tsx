import { renderToStaticMarkup } from 'react-dom/server';
import { createElement, type ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { ConversationMessage } from '@botharness/host-client/conversation';

const native = vi.hoisted(() => ({
  dismiss: () => {},
  actions: new Map<string, () => void>(),
}));
vi.mock('react-native-svg', () => ({
  default: ({ children }: { children: ReactNode }) => createElement('svg', null, children),
  Path: () => createElement('path'),
  SvgXml: () => createElement('svg'),
}));
vi.mock('react-native', () => ({
  Platform: { OS: 'ios', Version: '26.0' },
  PlatformColor: (name: string) => name,
  View: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
  useWindowDimensions: () => ({ height: 874 }),
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 62, bottom: 34 }),
}));
vi.mock('../src/ui/primitives/row-icon', () => ({ rowSymbol: () => ({ ios: 'doc.on.doc' }) }));
vi.mock('../src/ui/design/theme', () => ({
  useDesignTheme: () => ({
    scheme: 'light',
    touch: 44,
    color: { fg: 'black', muted: 'gray' },
    type: { title: { line: 24 } },
    overlay: { fill: 'white' },
    layer: { raised: { fill: 'white', chosen: 'gray' } },
  }),
}));
vi.mock('../src/ui/chat/message-sheet-text', () => ({ MessageSheetText: () => null }));
vi.mock('@expo/ui/swift-ui/modifiers', () => {
  const modifier = () => undefined;
  return {
    accessibilityAddTraits: modifier,
    accessibilityElement: modifier,
    accessibilityLabel: (label: string) => label,
    background: modifier,
    buttonStyle: modifier,
    contentShape: modifier,
    fixedSize: modifier,
    font: modifier,
    foregroundStyle: modifier,
    frame: modifier,
    imageScale: modifier,
    padding: modifier,
    buttonBorderShape: modifier,
    listRowBackground: modifier,
    listRowInsets: modifier,
    listRowSeparator: modifier,
    listSectionMargins: modifier,
    listStyle: modifier,
    presentationDetents: modifier,
    presentationDragIndicator: modifier,
    scrollContentBackground: modifier,
    onGeometryChange: modifier,
    shapes: { circle: modifier, roundedRectangle: modifier, rectangle: modifier },
  };
});
vi.mock('@expo/ui/swift-ui', () => {
  const View = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    BottomSheet: ({ children, onDismiss }: { children: ReactNode; onDismiss(): void }) => {
      native.dismiss = onDismiss;
      return <div>{children}</div>;
    },
    Button: ({
      children,
      modifiers,
      onPress,
    }: {
      children: ReactNode;
      modifiers: unknown[];
      onPress(): void;
    }) => {
      const label = modifiers.find((value): value is string => typeof value === 'string');
      if (label !== undefined) native.actions.set(label, onPress);
      return <button>{children}</button>;
    },
    Divider: View,
    Group: View,
    HStack: View,
    Host: View,
    Image: () => null,
    Label: ({ title }: { title: string }) => <span>{title}</span>,
    List: View,
    Section: ({ header, children }: { header?: ReactNode; children?: ReactNode }) => (
      <div>
        {header}
        {children}
      </div>
    ),
    RNHostView: View,
    ScrollView: View,
    Spacer: () => null,
    Text: View,
    VStack: View,
  };
});
const { MessageActions } = await import('../src/ui/chat/message-actions.ios');
const { t } = await import('../src/ui/strings');
const message: ConversationMessage = {
  id: 'synthetic',
  author: 'human',
  body: '  source\n```ts\nx()\n```\n',
  at: '2026-11-12T00:00:00Z',
  attachments: [],
  delivery: 'committed',
};
beforeEach(() => native.actions.clear());

it('opens the original message only after the iOS sheet dismisses, once', () => {
  const onClose = vi.fn();
  const onSelectCopy = vi.fn();
  const onCopy = vi.fn();
  renderToStaticMarkup(
    <MessageActions
      target={{
        message,
        anchor: { x: 0, y: 0, width: 1, height: 1 },
        group: { first: true, last: true },
      }}
      onClose={onClose}
      onSelectCopy={onSelectCopy}
      onCopy={onCopy}
      onReact={() => {}}
      onShareText={() => {}}
    />,
  );
  native.actions.get(t.selectCopy)?.();
  expect(onClose).toHaveBeenCalledOnce();
  expect(onSelectCopy).not.toHaveBeenCalled();
  expect(onCopy).not.toHaveBeenCalled();
  native.dismiss();
  native.dismiss();
  expect(onSelectCopy).toHaveBeenCalledExactlyOnceWith(message);
});

it('does not offer a source page when the caller cannot open one', () => {
  renderToStaticMarkup(
    <MessageActions
      target={{
        message,
        anchor: { x: 0, y: 0, width: 1, height: 1 },
        group: { first: true, last: true },
      }}
      onClose={() => {}}
      onCopy={() => {}}
      onReact={() => {}}
      onShareText={() => {}}
    />,
  );
  expect(native.actions.has(t.selectCopy)).toBe(false);
});

it('renders an older message date and time as readable sheet text', () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 13, 15));
  const at = new Date(2026, 10, 12, 9, 30);
  try {
    const html = renderToStaticMarkup(
      <MessageActions
        target={{
          message: { ...message, at: at.toISOString() },
          anchor: { x: 0, y: 0, width: 1, height: 1 },
          group: { first: true, last: true },
        }}
        onClose={() => {}}
        onReact={() => {}}
        onCopy={() => {}}
        onShareText={() => {}}
      />,
    );
    expect(html).toContain(
      new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }).format(at),
    );
  } finally {
    vi.useRealTimers();
  }
});

it('offers Reply in the iOS message menu and starts it after the sheet dismisses', () => {
  const onReply = vi.fn();
  const onClose = vi.fn();
  const target = {
    message,
    anchor: { x: 0, y: 0, width: 1, height: 1 },
    group: { first: true, last: true },
  };
  const markup = renderToStaticMarkup(
    <MessageActions
      target={target}
      onClose={onClose}
      onCopy={() => {}}
      onReact={() => {}}
      onShareText={() => {}}
      onReply={onReply}
    />,
  );
  expect(markup).toContain(t.reply.action);
  native.actions.get(t.reply.action)?.();
  expect(onClose).toHaveBeenCalledOnce();
  expect(onReply).not.toHaveBeenCalled();
  native.dismiss();
  expect(onReply).toHaveBeenCalledExactlyOnceWith(message);
});

it('leaves Reply out of the iOS menu when a reply cannot be composed or the message is not sent', () => {
  const target = (delivery: ConversationMessage['delivery']) => ({
    message: { ...message, delivery },
    anchor: { x: 0, y: 0, width: 1, height: 1 },
    group: { first: true, last: true },
  });
  const props = { onClose() {}, onCopy() {}, onReact() {}, onShareText() {} };
  expect(
    renderToStaticMarkup(<MessageActions target={target('committed')} {...props} />),
  ).not.toContain(t.reply.action);
  expect(
    renderToStaticMarkup(
      <MessageActions target={target('pending')} {...props} onReply={() => {}} />,
    ),
  ).not.toContain(t.reply.action);
});

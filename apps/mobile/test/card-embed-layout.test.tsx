// @vitest-environment jsdom
import { type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';
import { beforeEach, expect, it, vi } from 'vitest';
import Yoga, { type Node as YogaNode } from 'yoga-layout';

vi.mock('expo', () => ({ requireOptionalNativeModule: () => null }));
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null, SvgXml: () => null }));

const native = vi.hoisted(() => ({
  fontScale: 1,
  nodes: new Map<string, { style: ViewStyle & TextStyle; text: boolean; testID?: string }>(),
}));

vi.mock('react-native', async () => {
  const shim = await import('./react-native-shim');
  const flatten = (style: StyleProp<ViewStyle & TextStyle>): ViewStyle & TextStyle => {
    if (Array.isArray(style)) return Object.assign({}, ...style.map(flatten));
    if (typeof style === 'number') throw new Error('Registered styles need native resolution');
    return (style as (ViewStyle & TextStyle) | null | undefined) || {};
  };
  const host = (text: boolean) =>
    function NativeNode({
      children,
      style,
      testID,
    }: {
      children?: ReactNode;
      style?: StyleProp<ViewStyle & TextStyle> | ((state: { pressed: boolean }) => never);
      testID?: string;
    }) {
      const id = String(native.nodes.size);
      const resolved = typeof style === 'function' ? style({ pressed: false }) : style;
      native.nodes.set(id, {
        style: flatten(resolved),
        text,
        ...(testID === undefined ? {} : { testID }),
      });
      return <div data-layout={id}>{children}</div>;
    };
  const dimensions = () => ({ width: 390, height: 800, scale: 1, fontScale: native.fontScale });
  return {
    ...shim,
    View: host(false),
    Pressable: host(false),
    Text: host(true),
    Platform: { OS: 'android', select: (options: { android?: unknown }) => options.android },
    useWindowDimensions: dimensions,
    Dimensions: {
      get: dimensions,
      addEventListener: (_event: string, _changed: () => void) => ({ remove() {} }),
    },
  };
});

import { approvalContent } from '@botharness/host-client/requests';
import { ConnectorActionDetails } from '../src/ui/chat/connector-action-details';
import { requestScene, RequestSceneSubject } from '../src/ui/chat/request-scene';

beforeEach(() => {
  native.fontScale = 1;
  native.nodes.clear();
});

const GLYPH = 0.6;

function textNode(node: YogaNode, value: string, style: TextStyle) {
  const size = (style.fontSize ?? 16) * native.fontScale;
  const line = (style.lineHeight ?? size * 1.4) * native.fontScale;
  const natural = Array.from(value).length * size * GLYPH;
  node.setMeasureFunc((available, mode) => {
    const width =
      mode === Yoga.MEASURE_MODE_UNDEFINED
        ? natural
        : mode === Yoga.MEASURE_MODE_EXACTLY
          ? available
          : Math.min(available, natural);
    return { width, height: Math.ceil(natural / Math.max(size, width) - 1e-6) * line };
  });
}

function styled(node: YogaNode, style: ViewStyle & TextStyle) {
  if (typeof style.flex === 'number') node.setFlex(style.flex);
  if (typeof style.flexGrow === 'number') node.setFlexGrow(style.flexGrow);
  if (typeof style.flexShrink === 'number') node.setFlexShrink(style.flexShrink);
  if (typeof style.flexBasis === 'number') node.setFlexBasis(style.flexBasis);
  if (style.flexDirection === 'row') node.setFlexDirection(Yoga.FLEX_DIRECTION_ROW);
  if (style.alignItems === 'flex-start') node.setAlignItems(Yoga.ALIGN_FLEX_START);
  if (style.alignItems === 'center') node.setAlignItems(Yoga.ALIGN_CENTER);
  if (style.alignSelf === 'flex-start') node.setAlignSelf(Yoga.ALIGN_FLEX_START);
  if (typeof style.width === 'number') node.setWidth(style.width);
  if (typeof style.height === 'number') node.setHeight(style.height);
  if (typeof style.minWidth === 'number') node.setMinWidth(style.minWidth);
  if (typeof style.gap === 'number') node.setGap(Yoga.GUTTER_ALL, style.gap);
  if (typeof style.padding === 'number') node.setPadding(Yoga.EDGE_ALL, style.padding);
  if (typeof style.paddingHorizontal === 'number')
    node.setPadding(Yoga.EDGE_HORIZONTAL, style.paddingHorizontal);
  if (typeof style.paddingVertical === 'number')
    node.setPadding(Yoga.EDGE_VERTICAL, style.paddingVertical);
}

function hostedLayout(element: ReactElement, width: number) {
  native.nodes.clear();
  const container = document.createElement('div');
  container.innerHTML = renderToStaticMarkup(element);
  const config = Yoga.Config.create();
  config.setUseWebDefaults(false);
  config.setErrata(Yoga.ERRATA_ALL);
  const roots: YogaNode[] = [];
  const texts = new Map<string, { node: YogaNode; line: number }>();
  const build = (element: Element, parent: YogaNode | undefined) => {
    const entry = native.nodes.get(element.getAttribute('data-layout') ?? '');
    if (entry === undefined) throw new Error('Layout node was not captured');
    const node = Yoga.Node.create(config);
    if (parent === undefined) roots.push(node);
    else parent.insertChild(node, parent.getChildCount());
    styled(node, entry.style);
    if (entry.text) {
      textNode(node, element.textContent ?? '', entry.style);
      if (entry.testID !== undefined)
        texts.set(entry.testID, {
          node,
          line: (entry.style.lineHeight ?? 0) * native.fontScale,
        });
    } else {
      for (const child of element.children) build(child, node);
    }
  };
  for (const child of container.children) build(child, undefined);
  try {
    for (const root of roots) {
      root.setMinWidth(0);
      root.setMaxWidth(Number.POSITIVE_INFINITY);
      root.calculateLayout(undefined, undefined, Yoga.DIRECTION_LTR);
      root.setMinWidth(width);
      root.setMaxWidth(width);
      root.calculateLayout(width, undefined, Yoga.DIRECTION_LTR);
    }
    const right = (node: YogaNode): number => {
      let edge = node.getComputedLeft() + node.getComputedWidth();
      for (let parent = node.getParent(); parent !== null; parent = parent.getParent())
        edge += parent.getComputedLeft();
      return edge;
    };
    return new Map(
      [...texts].map(([id, { node, line }]) => [
        id,
        { right: right(node), lines: Math.round(node.getComputedHeight() / line) },
      ]),
    );
  } finally {
    for (const root of roots) root.freeRecursive();
    config.free();
  }
}

const mail = approvalContent({
  toolName: 'google_gmail_send',
  role: 'orchestrator',
  cwd: '/qa',
  input: '{}',
  connectorAction: {
    omitted: 0,
    actions: [
      {
        service: 'gmail',
        app: 'Gmail',
        action: 'Send email',
        verb: 'send-email',
        known: true,
        other: 0,
        fields: [
          { key: 'account', values: ['QA Gmail'] },
          { key: 'to', values: ['ann@example.com'] },
          { key: 'subject', values: ['Agenda'] },
          { key: 'body', values: ['Hi'] },
        ],
        mail: {
          other: 0,
          identity: 'qa-gmail-long-sender-address@example-qa-site.test',
          bodies: [{ parts: [{ text: 'Hi' }] }],
        },
      },
    ],
  },
})!;

const site = requestScene({
  toolName: 'browser_open',
  input: '{}',
  browserApproval: {
    target: 'container',
    profile: '',
    address: {
      scheme: 'https',
      host: 'a-very-long-subdomain.of.example-qa-site.test',
      registrable: 'example-qa-site.test',
      rest: '/address/bar/check/that/keeps/going/until/the/end/is/out/of/view',
    },
  },
})!;

const WIDTH = 300;

it.each([1, 2])('wraps the sender line inside a Compose card at font scale %s', (scale) => {
  native.fontScale = scale;
  const sender = hostedLayout(
    <ConnectorActionDetails summary={mail.connectorAction!} />,
    WIDTH,
  ).get('mail-account');
  expect(sender).toBeDefined();
  expect(sender!.right).toBeLessThanOrEqual(WIDTH);
  expect(sender!.lines).toBeGreaterThan(1);
});

it.each([1, 2])(
  'wraps the address host and path inside a Compose card at font scale %s',
  (scale) => {
    native.fontScale = scale;
    const texts = hostedLayout(<RequestSceneSubject scene={site} />, WIDTH);
    for (const id of ['scene-address', 'scene-path']) {
      const text = texts.get(id);
      expect(text, id).toBeDefined();
      expect(text!.right, id).toBeLessThanOrEqual(WIDTH);
      expect(text!.lines, id).toBeGreaterThan(1);
    }
  },
);

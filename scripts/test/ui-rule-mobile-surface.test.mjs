import { describe, expect, it } from 'vitest';
import { parseSource } from '../check-ui-rules.mjs';
import { mobileSystemSurface } from '../ui-rule-mobile-surface.mjs';

const found = (source, file = 'apps/mobile/src/ui/chat/example.ios.tsx') =>
  mobileSystemSurface(file, parseSource(source, file)).map(({ text }) => text);

describe('mobile system surface', () => {
  it('keeps the iOS version inside the surface module', () => {
    expect(found('const a = Number.parseInt(String(Platform.Version), 10) >= 26;')).toEqual([
      'Platform.Version',
    ]);
    expect(found("const a = Platform['Version'];")).toEqual(['Platform.Version']);
    expect(found('const { Version } = Platform;')).toEqual(['Platform.Version']);
    expect(found('const a = iosMajor() >= 26;')).toEqual(['iOS 26 check']);
    expect(found('const a = 26 > osVersion;')).toEqual(['iOS 26 check']);
    expect(found("import { iosMajor } from '../platform-version';")).toEqual(['import iosMajor']);
    const source = 'const a = Number(Platform.Version) >= 26;';
    expect(found(source, 'apps/mobile/src/ui/surface/system-surface.ts')).toEqual([]);
  });

  it('allows Android API levels and unrelated numbers', () => {
    expect(found("if (Platform.OS === 'android' && Number(Platform.Version) < 33) run();")).toEqual(
      [],
    );
    expect(found("const a = Platform.OS === 'android' ? Platform.Version : 0;")).toEqual([]);
    expect(found("const a = Platform.OS === 'android' ? 0 : Platform.Version;")).toEqual([
      'Platform.Version',
    ]);
    expect(found("const a = Platform.OS === 'ios' && Platform.Version;")).toEqual([
      'Platform.Version',
    ]);
    expect(found('const a = Platform.Version;', 'apps/mobile/src/ui/a.android.tsx')).toEqual([]);
    expect(found('const a = size >= 26;')).toEqual([]);
  });

  it('keeps glass and its fallback inside the surface module', () => {
    expect(found("import { glassEffect } from '@expo/ui/swift-ui/modifiers';")).toEqual([
      'import glassEffect',
    ]);
    expect(found("import { GlassView } from 'expo-glass-effect';")).toEqual(['import GlassView']);
    expect(found("const a = buttonStyle('glass');")).toEqual(["buttonStyle('glass')"]);
    expect(found("const a = buttonStyle(on ? 'glassProminent' : 'bordered');")).toEqual([
      "buttonStyle('glassProminent')",
    ]);
    expect(found("const a = [glassButton(on, 'plain'), buttonStyle('plain')];")).toEqual([]);
  });

  it('follows import aliases and rejects the removed helpers', () => {
    expect(
      found("import { Platform as RN } from 'react-native'; const a = parseInt(RN.Version) >= 26;"),
    ).toEqual(['Platform.Version']);
    expect(
      found("import { buttonStyle as style } from '@expo/ui'; const a = style('glass');"),
    ).toEqual(["buttonStyle('glass')"]);
    expect(found("import { glassHeader } from './header-kind';")).toEqual(['import glassHeader']);
  });

  it('rejects a clear bar or page set through JSX and allows other clear parts', () => {
    expect(found('const a = <NativeTabs backgroundColor="transparent" />;')).toEqual([
      'NativeTabs without disableTransparentOnScrollEdge',
      'NativeTabs backgroundColor transparent',
    ]);
    expect(
      found("const a = <Stack.Screen contentStyle={{ backgroundColor: 'transparent' }} />;"),
    ).toEqual(['contentStyle transparent']);
    expect(found('const a = <NativeTabs disableTransparentOnScrollEdge />;')).toEqual([]);
    expect(found('const a = <Row backgroundColor="transparent" />;')).toEqual([]);
    expect(
      found("const a = { headerStyle: { borderColor: 'transparent', backgroundColor: fill } };"),
    ).toEqual([]);
  });

  it('rejects a clear page or bar, primitives included', () => {
    const file = 'apps/mobile/src/ui/primitives/sheet-screen.tsx';
    const source = `const a = {
      contentStyle: { backgroundColor: 'transparent' },
      headerStyle: { backgroundColor: ios ? 'transparent' : fill },
      tabBarStyle: [{ backgroundColor: 'clear' }],
    };`;
    expect(found(source, file)).toEqual([
      'contentStyle transparent',
      'headerStyle transparent',
      'tabBarStyle clear',
    ]);
    expect(
      found("const a = { contentStyle: { backgroundColor: sheetFill('sheet', theme) } };"),
    ).toEqual([]);
  });
});

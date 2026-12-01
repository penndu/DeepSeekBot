import { Platform, PlatformColor, type ColorValue } from 'react-native';
import type { DesignTheme } from '../design/theme';
import { edge, radius } from '../design/tokens';

const LIQUID_GLASS = 26;

export type SheetSurface = 'sheet' | 'sheetModal';

function iosMajor(): number {
  if (Platform.OS !== 'ios') return 0;
  const major = Number.parseInt(String(Platform.Version), 10);
  return Number.isNaN(major) ? 0 : major;
}

export function systemGlass(): boolean {
  return iosMajor() >= LIQUID_GLASS;
}

export function attachedBars(): boolean {
  return Platform.OS === 'ios' && !systemGlass();
}

export function sheetFill(surface: 'sheet', theme: Pick<DesignTheme, 'overlay'>): string;
export function sheetFill(surface: 'sheetModal'): ColorValue;
export function sheetFill(
  surface: SheetSurface,
  theme?: Pick<DesignTheme, 'overlay'>,
): ColorValue | undefined {
  if (systemGlass()) return 'transparent';
  if (surface === 'sheet') return theme?.overlay.fill;
  return attachedBars() ? PlatformColor('systemBackground') : 'transparent';
}

export function floatingControl(theme: Pick<DesignTheme, 'layer'>) {
  if (systemGlass()) return {};
  return {
    borderRadius: radius.round,
    borderWidth: edge.hairline,
    borderColor: theme.layer.raised.edge,
    backgroundColor: theme.layer.raised.fill,
  };
}

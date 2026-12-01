import type { ViewStyle } from 'react-native';

export type PressRipple = 'bounded' | 'borderless' | 'none';

export type PressShape = { clip: boolean; borderless: boolean; radius?: number };

function covers(style: ViewStyle): boolean {
  if (style.position !== 'absolute') return false;
  if (style.inset === 0) return true;
  return [style.top, style.right, style.bottom, style.left].every((edge) => edge === 0);
}

export function pressRipple(style: ViewStyle, wanted?: PressRipple): PressShape | undefined {
  if (wanted === 'none') return undefined;
  if (wanted === undefined && covers(style)) return undefined;
  if (wanted === 'borderless' || style.overflow === 'visible') {
    const size = typeof style.width === 'number' ? style.width : style.height;
    return {
      clip: false,
      borderless: true,
      ...(typeof size === 'number' ? { radius: size / 2 } : {}),
    };
  }
  const rounded = [
    style.borderRadius,
    style.borderTopLeftRadius,
    style.borderTopRightRadius,
    style.borderBottomLeftRadius,
    style.borderBottomRightRadius,
  ].some((radius) => radius !== undefined && radius !== 0);
  return { clip: rounded && style.overflow === undefined, borderless: false };
}

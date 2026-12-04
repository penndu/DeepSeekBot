import { largeTextFallback, radius } from './tokens';

export function accessibilityTextSize(fontScale: number): boolean {
  return fontScale >= largeTextFallback.minScale;
}

export function capsuleRadius(fontScale: number): number {
  return accessibilityTextSize(fontScale) ? largeTextFallback.radius : radius.round;
}

export function cardButtonRadius(fontScale: number, platform: string): number {
  return platform === 'android' ? radius.round : capsuleRadius(fontScale);
}

export type CapsuleBorderShape =
  | { shape: 'capsule' }
  | { shape: 'roundedRectangle'; cornerRadius: number };

export function capsuleBorderShape(fontScale: number): CapsuleBorderShape {
  return accessibilityTextSize(fontScale)
    ? { shape: 'roundedRectangle', cornerRadius: largeTextFallback.radius }
    : { shape: 'capsule' };
}

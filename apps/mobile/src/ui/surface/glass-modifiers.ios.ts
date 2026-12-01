import { buttonStyle, glassEffect } from '@expo/ui/swift-ui/modifiers';

const BUTTON = {
  prominent: { glass: 'glassProminent', opaque: 'borderedProminent' },
  regular: { glass: 'glass', opaque: 'bordered' },
  plain: { glass: 'glass', opaque: 'plain' },
} as const;

type GlassShape =
  | { shape: 'circle' | 'capsule'; interactive?: boolean }
  | { shape: 'roundedRectangle'; cornerRadius: number };

export function glassButton(glass: boolean, kind: keyof typeof BUTTON) {
  return buttonStyle(BUTTON[kind][glass ? 'glass' : 'opaque']);
}

export function glassShape(glass: boolean, options: GlassShape) {
  if (!glass) return [];
  return [
    glassEffect({
      glass: {
        variant: 'regular',
        ...('interactive' in options && options.interactive ? { interactive: true } : {}),
      },
      shape: options.shape,
      ...('cornerRadius' in options ? { cornerRadius: options.cornerRadius } : {}),
    }),
  ];
}

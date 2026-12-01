import type { RefAttributes } from 'react';
import { type TextInstance, type TextProps } from 'react-native';
import { Text as NativeText } from './system-text';

import { variantRamp } from '../design/system-type';
import type { ColorRole } from '../design/resolve-theme';
import { useDesignTheme } from '../design/theme';
import type { TypeRoleName } from '../design/tokens';

export type TextVariant = TypeRoleName;

const STRONG: ReadonlySet<TextVariant> = new Set(['label', 'title', 'pageTitle', 'display']);

export type TextTone = ColorRole | 'mine';

export function InlineText(props: TextProps & RefAttributes<TextInstance>) {
  return <NativeText {...props} />;
}

export function Text({
  variant = 'body',
  tone = 'fg',
  strong = STRONG.has(variant),
  style,
  ...props
}: TextProps & { variant?: TextVariant; tone?: TextTone; strong?: boolean }) {
  const theme = useDesignTheme();
  const role = theme.type[variant];
  return (
    <NativeText
      dynamicTypeRamp={variantRamp[variant]}
      {...props}
      style={[
        {
          color:
            tone === 'mine'
              ? theme.tone.bubbleMine.ink
              : theme.color[tone === 'accent' ? 'accentText' : tone],
          fontSize: role.size,
          lineHeight: role.line,
          fontWeight: strong ? theme.weight.strong : theme.weight.regular,
        },
        style,
      ]}
    />
  );
}

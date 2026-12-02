import type { ColorValue } from 'react-native';
import { useDesignTheme } from '../design/theme';
import { SystemSymbol } from '../primitives/system-symbol';
import { attachedBars } from '../surface/system-surface';

const symbols = { more: 'ellipsis', call: 'phone' } as const;

export function hasBarSymbol(icon: string): icon is keyof typeof symbols {
  return attachedBars() && icon in symbols;
}

export function BarSymbol({ icon, color }: { icon: keyof typeof symbols; color: ColorValue }) {
  const theme = useDesignTheme();
  return <SystemSymbol name={symbols[icon]} color={color} size={theme.type.title.size} />;
}

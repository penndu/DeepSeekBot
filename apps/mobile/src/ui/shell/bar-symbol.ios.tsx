import type { ColorValue } from 'react-native';
import { useDesignTheme } from '../design/theme';
import { iosMajor } from '../platform-version';
import { SystemSymbol } from '../primitives/system-symbol';

const symbols = { more: 'ellipsis', call: 'phone' } as const;

export function hasBarSymbol(icon: string): icon is keyof typeof symbols {
  return iosMajor() < 26 && icon in symbols;
}

export function BarSymbol({ icon, color }: { icon: keyof typeof symbols; color: ColorValue }) {
  const theme = useDesignTheme();
  return <SystemSymbol name={symbols[icon]} color={color} size={theme.type.title.size} />;
}

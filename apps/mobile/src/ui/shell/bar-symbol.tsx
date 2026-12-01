import type { ColorValue } from 'react-native';

export function hasBarSymbol(_icon: string): _icon is 'more' | 'call' {
  return false;
}

export function BarSymbol(_props: { icon: 'more' | 'call'; color: ColorValue }) {
  return null;
}

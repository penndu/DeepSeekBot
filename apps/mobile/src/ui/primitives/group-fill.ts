import { createContext } from 'react';
import type { ColorValue } from 'react-native';

export const GroupFill = createContext<ColorValue | undefined>(undefined);

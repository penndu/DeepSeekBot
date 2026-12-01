import { Platform } from 'react-native';
import { attachedBars } from '../surface/system-surface';

export const floatingHeader = Platform.OS === 'android';

export const headerIslands = floatingHeader || attachedBars();

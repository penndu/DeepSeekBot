import { systemGlass } from '../surface/system-surface';

export const systemSegmented = {
  radius: systemGlass() ? 9999 : 9,
} as const;

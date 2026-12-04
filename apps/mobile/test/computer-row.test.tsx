import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('../src/ui/shell/icons', () => import('./shell-icons-shim'));
vi.mock('../src/ui/surface/liquid-glass', () => ({ useLiquidGlass: () => false }));
vi.mock('../src/ui/shell/host-tile', () => ({ HostTile: () => null }));

import { computerStatusDot } from '../src/ui/shell/computer-row';
import { resolveTheme } from '../src/ui/design/resolve-theme';

describe('computer identity rows', () => {
  it('uses green, yellow and red for online, checking and offline', () => {
    const theme = resolveTheme('light');
    expect(computerStatusDot(theme, 'online')).toBe(theme.color.success);
    expect(computerStatusDot(theme, 'checking')).toBe(theme.color.warning);
    expect(computerStatusDot(theme, 'offline')).toBe(theme.color.danger);
  });
});

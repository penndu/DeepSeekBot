import { expect, it, vi } from 'vitest';

vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('../src/ui/chat/sheet', () => ({ Sheet: () => null, SHEET_GROUP: 'group' }));
vi.mock('../src/ui/primitives/press', () => ({ Pressable: () => null }));
vi.mock('../src/ui/primitives/sheet-header', () => ({ SheetHeader: () => null }));
vi.mock('../src/ui/primitives/toggle', () => ({ Toggle: () => null }));
vi.mock('../src/ui/primitives/sheet-group-fill', () => ({ useSheetGroupFill: () => ({}) }));
vi.mock('../src/ui/primitives/system-list-sheet', () => ({ SystemListSheet: undefined }));
vi.mock('../src/ui/primitives/text', () => ({ Text: () => null }));
vi.mock('../src/ui/primitives/radio-mark', () => ({ RadioMark: () => null }));

import { DEFAULT_ACTIVITY, toggleActivitySource } from '../src/ui/shell/activity-filters';

it('maps two checkboxes to one source filter and keeps the last box on', () => {
  const bots = toggleActivitySource(DEFAULT_ACTIVITY, 'native');
  expect(bots.source).toBe('bot');
  expect(toggleActivitySource(bots, 'bot')).toBe(bots);
  expect(toggleActivitySource(bots, 'native').source).toBeUndefined();
  expect(toggleActivitySource(DEFAULT_ACTIVITY, 'bot').source).toBe('native');
});

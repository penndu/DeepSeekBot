import type { Conversation } from '../chat/conversations';
import { floatingToolbar } from '../design/tokens';
import type { TabMenuEntry } from './tab-menu-model';
import type { TabSlot } from './tab-slots';

export type NavigationDestination = {
  key: string;
  slot: TabSlot;
  focused: boolean;
  count: number;
  name: string;
  accessibilityLabel: string;
  conversation?: Conversation | undefined;
  onPress(): void;
  onLongPress(): void;
  menu?: readonly TabMenuEntry[] | undefined;
};

export function toolbarGap(width: number, count: number): number {
  if (count < 2) return 0;
  const { item, gap, margin, padding } = floatingToolbar;
  const room = width - 2 * (margin + padding) - item * count;
  return Math.max(0, Math.min(gap, Math.floor(room / (count - 1))));
}

export type TabSlots = { left: number; width: number; gap: number; count: number };

export function tabSlotCenter({ left, width, gap, count }: TabSlots, index: number): number {
  const slot = (width - gap * (count - 1)) / count;
  return left + index * (slot + gap) + slot / 2;
}

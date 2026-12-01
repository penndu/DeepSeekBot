import { expect, it, vi } from 'vitest';

import { conversationMenuEntries, SUBMENU_LIMIT } from '../src/ui/chat/conversation-menu-entries';
import type { ItemMenuAction } from '../src/ui/primitives/item-menu';
import { t } from '../src/ui/strings';

const move = (id: string | null, name: string): ItemMenuAction => ({
  key: `move:${id ?? 'none'}`,
  glyph: 'folder',
  label: `${t.deletion.move}: ${name}`,
  section: { id, name },
  run: vi.fn(),
});
const actions = (...moves: ItemMenuAction[]): ItemMenuAction[] => [
  { key: 'pin', glyph: 'pin', label: 'Pin', run: vi.fn() },
  { key: 'section', glyph: 'folder', label: t.deletion.move, run: vi.fn() },
  ...moves,
  { key: 'delete', glyph: 'delete', label: 'Delete', destructive: true, run: vi.fn() },
];

it('puts the sections of a chat into one submenu with the current one selected', () => {
  const entries = conversationMenuEntries(
    actions(move('s1', 'Work'), move(null, 'No section')),
    true,
    's1',
  );
  expect(entries.map(({ text, selected, submenu }) => [text, selected, submenu?.text])).toEqual([
    ['Pin', undefined, undefined],
    ['Work', true, t.deletion.move],
    ['No section', false, t.deletion.move],
    [t.conversationSection.create, undefined, t.deletion.move],
    ['Delete', undefined, undefined],
  ]);
  expect(entries.at(-1)?.style).toBe('destructive');
});

it('keeps the flat list where menus have no submenu', () => {
  const entries = conversationMenuEntries(actions(move('s1', 'Work')), false, null);
  expect(entries.map(({ text }) => text)).toEqual([
    'Pin',
    t.deletion.move,
    `${t.deletion.move}: Work`,
    'Delete',
  ]);
  expect(entries.some(({ submenu }) => submenu)).toBe(false);
});

it('leaves a long list of sections to the sheet', () => {
  const many = Array.from({ length: SUBMENU_LIMIT + 1 }, (_, i) => move(`s${i}`, `S${i}`));
  expect(conversationMenuEntries(actions(...many), true, null).map(({ text }) => text)).toEqual([
    'Pin',
    t.deletion.move,
    'Delete',
  ]);
});

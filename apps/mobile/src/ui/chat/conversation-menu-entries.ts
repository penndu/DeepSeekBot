import type { DialogAction } from '../primitives/dialog-state';
import type { ItemMenuAction } from '../primitives/item-menu';
import { t } from '../strings';

export const SUBMENU_LIMIT = 8;

type MenuEntry = DialogAction & { icon: NonNullable<DialogAction['icon']> };

export function conversationMenuEntries(
  actions: readonly ItemMenuAction[],
  nested: boolean,
  currentSection: string | null,
): MenuEntry[] {
  const entry = (action: ItemMenuAction): MenuEntry => ({
    text: action.label,
    icon: action.glyph,
    style: action.destructive ? 'destructive' : 'default',
    onPress: action.run,
  });
  const moves = actions.flatMap((action) =>
    action.section === undefined ? [] : [{ action, section: action.section }],
  );
  if (!nested || moves.length === 0) return actions.map(entry);
  const submenu = { key: 'section', text: t.deletion.move, icon: 'folder' as const };
  return actions.flatMap((action) => {
    if (action.section !== undefined) return [];
    if (action.key !== 'section' || moves.length > SUBMENU_LIMIT) return [entry(action)];
    return [
      ...moves.map(({ action: move, section }) => ({
        ...entry(move),
        text: section.name,
        selected: section.id === currentSection,
        submenu,
      })),
      { ...entry(action), text: t.conversationSection.create, submenu },
    ];
  });
}

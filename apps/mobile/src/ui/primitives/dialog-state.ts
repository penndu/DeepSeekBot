import type { ReactElement } from 'react';
import type { MenuGlyph } from './menu-icon';
import type { TouchAnchor } from './touch-anchor';

export type DialogAction = {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  icon?: MenuGlyph;
  group?: number;
  selected?: boolean;
  submenu?: { key: string; text: string; icon: MenuGlyph };
  onPress?: () => unknown;
};

export type DialogState = {
  id: number;
  title: string;
  message: string | undefined;
  actions: readonly DialogAction[];
  busy: number | undefined;
  error: string | undefined;
  presentation: 'dialog' | 'menu';
  avatar?: ReactElement | undefined;
  anchor?: TouchAnchor | undefined;
};

export function createDialogState() {
  let current: DialogState | undefined;
  let nextId = 0;
  const listeners = new Set<() => void>();
  const publish = (value: DialogState | undefined) => {
    current = value;
    for (const listener of listeners) listener();
  };
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => current,
    open(
      title: string,
      message: string | undefined,
      actions: readonly DialogAction[],
      presentation: DialogState['presentation'] = 'dialog',
      avatar?: ReactElement,
      anchor?: TouchAnchor,
    ) {
      publish({
        id: ++nextId,
        title,
        message,
        actions,
        busy: undefined,
        error: undefined,
        presentation,
        avatar,
        anchor,
      });
    },
    dismiss() {
      if (current?.busy === undefined) publish(undefined);
    },
    async choose(index: number, requestId: number) {
      const shown = current;
      const action = shown?.actions[index];
      if (!shown || shown.id !== requestId || !action || shown.busy !== undefined) return;
      if (action.style === 'cancel' || action.onPress === undefined) {
        publish(undefined);
        return;
      }
      publish({ ...shown, busy: index, error: undefined });
      try {
        const accepted = await action.onPress();
        if (current?.id === shown.id && accepted === false) {
          publish({ ...shown, busy: undefined, error: '' });
          return;
        }
        if (current?.id === shown.id) publish(undefined);
      } catch (failure) {
        if (current?.id === shown.id)
          publish({
            ...shown,
            busy: undefined,
            error: failure instanceof Error ? failure.message : String(failure),
          });
      }
    },
  };
}

export const appDialogs = createDialogState();

import { undoBar } from '../design/tokens';

export type AppNotice = { id: number; message: string };

export function createAppNotices(duration: number) {
  let current: AppNotice | undefined;
  let nextId = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  const publish = (value: AppNotice | undefined) => {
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
    show(message: string) {
      clearTimeout(timer);
      const id = ++nextId;
      publish({ id, message });
      timer = setTimeout(() => {
        if (current?.id === id) publish(undefined);
      }, duration);
    },
  };
}

export const appNotices = createAppNotices(undoBar.duration);

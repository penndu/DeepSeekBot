import { act } from 'react';
import { vi } from 'vitest';

export interface RosterWire {
  changed(): Promise<void>;
  attention(): Promise<void>;
}

export function stubRosterWire(): RosterWire {
  const streams = new Set<EventTarget>();
  class Events extends EventTarget {
    readyState = 1;
    constructor(readonly url: string) {
      super();
      streams.add(this);
    }
    close(): void {
      this.readyState = 2;
      streams.delete(this);
    }
  }
  vi.stubGlobal('EventSource', Events);
  const send = async (type: string, wait: number): Promise<void> => {
    if (streams.size === 0) throw new Error('Nothing is following the Host roster');
    await act(async () => {
      for (const stream of [...streams]) stream.dispatchEvent(new Event(type));
      await new Promise((resolve) => setTimeout(resolve, wait));
    });
    for (let i = 0; i < 10; i++) await act(async () => Promise.resolve());
  };
  return {
    changed: () => send('roster/changed', 40),
    attention: () => send('human-attention/changed', 1_100),
  };
}

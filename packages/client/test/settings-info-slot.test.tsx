// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
}));

import { SettingsRow, SettingsSection } from '../src/client/ds/settings-row.js';
import { ListCard, ListCardItem } from '../src/client/ds/list-card.js';

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

it.each(['section', 'row', 'list'])(
  'opens the %s info from the keyboard and by tap',
  async (slot) => {
    const onRow = vi.fn();
    const info = { label: 'About', text: 'Explained here' };
    await act(async () =>
      root.render(
        <SettingsSection title="Section" {...(slot === 'section' ? { info } : {})}>
          <SettingsRow title="Row" {...(slot === 'row' ? { info } : {})} />
          <ListCard>
            <ListCardItem
              title="Item"
              action={{ label: 'Open item', onClick: onRow }}
              {...(slot === 'list' ? { info } : {})}
            />
          </ListCard>
        </SettingsSection>,
      ),
    );
    const tip = document.querySelector<HTMLButtonElement>('[aria-label="About"]')!;
    const shown = () => document.querySelector('[role="tooltip"]')?.textContent;
    expect(shown()).toBeUndefined();
    await act(async () => tip.focus());
    expect(shown()).toBe('Explained here');
    expect(tip.getAttribute('aria-describedby')).toBe(
      document.querySelector('[role="tooltip"]')?.id,
    );
    await act(async () => {
      tip.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(shown()).toBeUndefined();
    await act(async () => tip.blur());
    await act(async () => tip.click());
    expect(shown()).toBe('Explained here');
    expect(tip.getAttribute('aria-expanded')).toBe('true');
    expect(onRow).not.toHaveBeenCalled();
    expect(document.querySelector('section')?.getAttribute('aria-labelledby')).toBe(
      document.querySelector('h3')?.id,
    );
  },
);

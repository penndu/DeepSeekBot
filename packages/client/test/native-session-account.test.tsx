// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { zhTranslate } from '../src/client/locale.js';
import { NativeSessionAccount } from '../src/client/native-session-account.js';

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

const rows = [
  {
    sessionId: 'engine',
    currentTarget: {
      kind: 'engine',
      engine: 'codex',
      account: 'ChatGPT pro',
      model: 'gpt-6.2-sol',
    },
    engine: { engine: 'codex', account: 'ChatGPT pro' },
  },
  {
    sessionId: 'native',
    currentTarget: { kind: 'dsh', provider: 'opencode-go', model: 'deepseek-v4.1-flash' },
  },
];

async function render(sessionId: string) {
  const readSessions = vi.fn(async () => rows) as never;
  await act(async () =>
    root.render(
      <NativeSessionAccount
        botSlug="ada"
        sessionId={sessionId}
        readSessions={readSessions}
        t={zhTranslate}
      />,
    ),
  );
}

it('names the engine and account of a Bot Session in the DSH Session header', async () => {
  await render('engine');
  const chip = host.querySelector('[data-session-meta-chip="engine-account"]');
  expect(chip?.textContent).toBe('Codex · ChatGPT Pro');
  expect(chip?.querySelector('[data-external-engine-badge]')).not.toBeNull();
});

it.each(['native', 'unknown'])('shows nothing for a %s Session', async (sessionId) => {
  await render(sessionId);
  expect(host.querySelector('[data-session-meta-chip]')).toBeNull();
});

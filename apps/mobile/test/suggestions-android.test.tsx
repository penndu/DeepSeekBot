// @vitest-environment jsdom
import { act, type ReactElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('react-native', async () => ({
  ...(await import('./react-native-shim')),
  Platform: { OS: 'android', select: (options: { android?: unknown }) => options.android },
}));
vi.mock('react-native-keyboard-controller', () => ({ useKeyboardState: () => 0 }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('../src/ui/bot-avatar', () => ({ BotAvatar: () => null }));
vi.mock('../src/ui/primitives/system-symbol', () => ({ SystemSymbol: () => null }));
vi.mock('../src/ui/chat/skill-owner', () => ({
  SkillOwnerMark: () => null,
  skillOwnerName: () => 'Studio',
}));
vi.mock('@expo/ui/jetpack-compose', async () => ({
  ...(await import('./compose-menu-shim')).components,
  Box: ({ children }: { children?: ReactNode }) => children ?? null,
}));
vi.mock(
  '@expo/ui/jetpack-compose/modifiers',
  async () => (await import('./compose-menu-shim')).modifiers,
);

import { MentionSuggestions } from '../src/ui/chat/mention-suggestions.android';
import { SkillSuggestions } from '../src/ui/chat/skill-suggestions.android';
import { t } from '../src/ui/strings';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root | undefined;
afterEach(() => act(() => root?.unmount()));

function mount(element: ReactElement) {
  const view = document.createElement('div');
  root = createRoot(view);
  act(() => root?.render(element));
  return view;
}
const items = (view: HTMLElement) => [...view.querySelectorAll<HTMLElement>('[data-menu-item]')];

it('offers Bots and everyone as native menu items', () => {
  const onChoose = vi.fn();
  const all = { kind: 'all', label: 'All Bots', preview: { recipients: [{}, {}] } } as never;
  const ada = { kind: 'bot', bot: { slug: 'ada', displayName: 'Ada' } } as never;
  const view = mount(<MentionSuggestions candidates={[all, ada]} onChoose={onChoose} />);
  expect(items(view).map((item) => item.getAttribute('aria-label'))).toEqual(['@All Bots', '@Ada']);
  expect(view.textContent).toContain(t.mentionAllHint(2));
  act(() => items(view)[1]!.click());
  expect(onChoose).toHaveBeenCalledWith(ada);
});

it('shows a skill with its owner and description', () => {
  const onChoose = vi.fn();
  const option = {
    name: 'review',
    description: 'Checks a change',
    owner: { kind: 'host' },
  } as never;
  const view = mount(<SkillSuggestions options={[option]} onChoose={onChoose} />);
  expect(items(view)[0]!.getAttribute('aria-label')).toBe(t.skillOption('review', 'Studio'));
  expect(view.textContent).toContain('/review · Studio');
  expect(view.textContent).toContain('Checks a change');
  act(() => items(view)[0]!.click());
  expect(onChoose).toHaveBeenCalledWith(option);
});

it('draws nothing without suggestions', () => {
  expect(mount(<MentionSuggestions candidates={[]} onChoose={vi.fn()} />).textContent).toBe('');
});

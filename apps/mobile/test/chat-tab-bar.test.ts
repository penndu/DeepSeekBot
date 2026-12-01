import { describe, expect, it } from 'vitest';
import { chatHidesTabBar, pushedOverRoot, type NavState } from '../src/ui/shell/chat-tab-bar';

const root = (tab: string, names: string[], index = names.length - 1): NavState => ({
  index: 0,
  routes: [
    {
      name: '__root',
      state: {
        index: 0,
        routes: [
          {
            name: '(tabs)',
            state: {
              index: 1,
              routes: [
                {
                  name: '(other)',
                  state: { index: 1, routes: [{ name: 'x' }, { name: 'dm/[slug]' }] },
                },
                { name: tab, state: { index, routes: names.map((name) => ({ name })) } },
              ],
            },
          },
        ],
      },
    },
  ],
});

describe('the tab bar in pushed Conversations and Sessions', () => {
  it.each([
    ['(home)', ['index', 'dm/[slug]']],
    ['(home)', ['index', 'channel/[id]']],
    ['(home)', ['index', 'session/[id]']],
    ['(home)', ['index', 'channel/[id]', 'dm/[slug]']],
    ['(sessions)', ['sessions', 'session/[id]']],
    ['(activity)', ['activity', 'activity/session/[id]']],
  ])('hides in %s %j only with the setting off', (tab, names) => {
    expect(chatHidesTabBar(root(tab, names), false)).toBe(true);
    expect(chatHidesTabBar(root(tab, names), true)).toBe(false);
  });

  it.each([
    ['(home)', ['index']],
    ['(pinned)', ['pinned']],
    ['(activity)', ['activity']],
    ['(sessions)', ['sessions']],
    ['(sessions)', ['session/[id]']],
    ['(sessions)', ['new-session']],
    ['(sessions)', ['sessions', 'new-session']],
  ])('always shows in %s %j', (tab, names) => {
    expect(chatHidesTabBar(root(tab, names), false)).toBe(false);
  });

  it('shows before the navigation state is known and without a tabs route', () => {
    expect(chatHidesTabBar(undefined, false)).toBe(false);
    expect(chatHidesTabBar({ routes: [{ name: 'pair' }] }, false)).toBe(false);
  });

  it('treats only the first route of a stack as its root', () => {
    const stack: NavState = {
      routes: [
        { key: 'a', name: 'index' },
        { key: 'b', name: 'dm/[slug]' },
      ],
    };
    expect(pushedOverRoot(stack, 'a')).toBe(false);
    expect(pushedOverRoot(stack, 'b')).toBe(true);
    expect(pushedOverRoot(stack, 'preloaded')).toBe(true);
  });
});

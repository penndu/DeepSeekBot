// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
}));

import { zhTranslate } from '../src/client/locale.js';
import { MessageReactionChips } from '../src/client/message-reactions.js';
import { reactedByMe, toggledReactions } from '@botharness/host-client/conversation-reactions';
import { OWNER_HUMAN_ID, SelfHumanContext } from '../src/client/self-human.js';
import type { ChannelReaction } from '../src/client/store.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const member = 'member-mia';
const mia = { kind: 'human' as const, id: member };
const owner = { kind: 'human' as const, id: OWNER_HUMAN_ID };
const reactions: ChannelReaction[] = [
  { emoji: '👍', actors: [mia] },
  { emoji: '🎉', actors: [owner] },
];

afterEach(() => {
  document.body.replaceChildren();
});

describe('reactions for a signed-in Team member', () => {
  it('presses only the chips the member reacted with', async () => {
    const onReact = vi.fn();
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    await act(async () =>
      root.render(
        <SelfHumanContext.Provider value={member}>
          <MessageReactionChips
            reactions={reactions}
            mine={false}
            names={(actor) => actor.id}
            onReact={onReact}
            t={zhTranslate}
          />
        </SelfHumanContext.Provider>,
      ),
    );
    const chip = (emoji: string) =>
      container.querySelector<HTMLButtonElement>(`[data-reaction="${emoji}"]`)!;
    expect(chip('👍').getAttribute('aria-pressed')).toBe('true');
    expect(chip('🎉').getAttribute('aria-pressed')).toBe('false');
    await act(async () => chip('👍').click());
    expect(onReact).toHaveBeenLastCalledWith('👍', false);
    await act(async () => chip('🎉').click());
    expect(onReact).toHaveBeenLastCalledWith('🎉', true);
    await act(async () => root.unmount());
  });

  it('matches the member, not the Owner', () => {
    expect(reactedByMe(reactions[0]!, member)).toBe(true);
    expect(reactedByMe(reactions[1]!, member)).toBe(false);
    expect(reactedByMe(reactions[1]!, OWNER_HUMAN_ID)).toBe(true);
  });

  it('toggles the member optimistically and leaves the Owner alone', () => {
    const shared: ChannelReaction[] = [{ emoji: '🎉', actors: [owner] }];
    expect(toggledReactions(shared, '🎉', true, member)).toEqual([
      { emoji: '🎉', actors: [owner, mia] },
    ]);
    expect(toggledReactions(shared, '🎉', false, member)).toEqual(shared);
    expect(toggledReactions([{ emoji: '🎉', actors: [owner, mia] }], '🎉', false, member)).toEqual(
      shared,
    );
  });
});

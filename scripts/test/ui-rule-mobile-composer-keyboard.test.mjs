import { describe, expect, it } from 'vitest';
import { compare, parseSource } from '../check-ui-rules.mjs';
import { mobileComposerKeyboard } from '../ui-rule-mobile-composer-keyboard.mjs';

const FILE = 'apps/mobile/src/features/example-screen.tsx';
const check = (source) => mobileComposerKeyboard(FILE, parseSource(source, FILE));
const lines = (found) => found.map(({ rule, text, line }) => [rule, text, line]);

describe('composer screens share the chat keyboard layout', () => {
  it('rejects a chat list or a Composer laid out by hand', () => {
    const found = check(`
      import { ChatList } from '../../ui/primitives/chat-list';
      import { Composer } from '../../ui/chat/composer';
      export const Screen = () => <>
        <ChatList data={[]} renderItem={() => null} />
        <Composer value="" />
      </>;
    `);
    expect(lines(found)).toEqual([
      ['composerKeyboard', 'ChatList', 5],
      ['composerKeyboard', 'Composer', 6],
    ]);
  });

  it('never accepts a baselined composer screen', () => {
    const found = check(`
      import { Composer } from '../../ui/chat/composer';
      export const Screen = () => <Composer value="" />;
    `);
    const baseline = { composerKeyboard: { [FILE]: ['Composer'] } };
    expect(compare(found, baseline).problems).toHaveLength(1);
  });

  it('accepts a list inside ChatKeyboardTimeline and a Composer inside a keyboard frame', () => {
    expect(
      check(`
        import { ChatList } from '../../ui/primitives/chat-list';
        import { Composer } from '../../ui/chat/composer';
        import { ChatKeyboardTimeline } from '../../ui/chat/chat-keyboard-timeline';
        import { ChatTimelineFrame } from '../../ui/chat/chat-timeline-chrome';
        function SessionComposer() {
          return <Composer value="" />;
        }
        export const Screen = () => (
          <ChatTimelineFrame composer={<SessionComposer />}>
            <ChatKeyboardTimeline list={(layout) => <ChatList {...layout} data={[]} />} />
          </ChatTimelineFrame>
        );
      `),
    ).toEqual([]);
  });
});

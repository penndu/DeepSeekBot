// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { createActions } from '../src/client/actions.js';
import { MessageGroupView } from '../src/client/features/channels/message-group-view.js';
import { zhTranslate } from '../src/client/locale.js';
import { SelfHumanContext } from '../src/client/self-human.js';
import { createStore, type ChannelMessage } from '../src/client/store.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () =>
  (await import('./support/channel-message-body-primitives.js')).mockMessagePrimitives(),
);

const viewer = 'viewer-1';
const other = 'other-1';
const body = '@Alex 滚动后回来还能找到这条消息。';

function message(id: string, humanId?: string): ChannelMessage {
  return {
    id,
    at: '2026-12-06T01:00:00.000Z',
    author: { kind: 'bot', slug: 'ada', displayName: 'Ada' },
    body,
    ...(humanId === undefined
      ? {}
      : { humanMentions: [{ humanId, label: 'Alex', start: 0, end: 5 }] }),
  };
}

it('marks just the incoming Group message addressed to the viewer, without focus or hover', () => {
  const container = document.createElement('div');
  container.innerHTML = renderToStaticMarkup(
    <SelfHumanContext.Provider value={viewer}>
      <MessageGroupView
        group={{
          key: 'other',
          messages: [message('other', other), message('mine', viewer), message('plain')],
        }}
        channelId="group"
        channelType="group"
        bots={[]}
        onContextMenu={() => {}}
        renderAvatarButton={({ avatar }) => avatar}
        renderFailedButton={() => <span />}
        onJumpReply={() => {}}
        actions={createActions(async () => ({ ok: true, value: null }), createStore())}
        resolvedGrantRequests={new Set()}
        toolApprovalDecisions={new Map()}
        userQuestionResolutions={new Map()}
        t={zhTranslate}
      />
    </SelfHumanContext.Provider>,
  );

  const row = (id: string) => container.querySelector(`[data-message-id="${id}"]`)?.textContent;
  expect(row('other')).toContain('@Alex');
  expect(row('other')).not.toContain('提及你');
  expect(row('plain')).toBeDefined();
  expect(row('plain')).not.toContain('提及你');
  expect(row('mine')).toContain('@Alex');
  expect(row('mine')).toContain('提及你');
});

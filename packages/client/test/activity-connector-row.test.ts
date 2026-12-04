import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
  ...(await import('./activity-list-test-controls.js')),
  MarkdownText: () => null,
  StateDot: () => null,
}));

import { createActions } from '../src/client/actions.js';
import { ActivityListView } from '../src/client/activity-list-view.js';
import { approvalSummaryText } from '../src/client/approval-text.js';
import { en, zhTranslate, type BotHarnessTranslate } from '../src/client/locale.js';
import { store, type HumanAttentionItem } from '../src/client/store.js';

const messages: Readonly<Record<string, string>> = en;
const english: BotHarnessTranslate = (key, params) =>
  Object.entries(params ?? {}).reduce(
    (value, [name, replacement]) => value.replaceAll(`{${name}}`, String(replacement)),
    messages[key] ?? key,
  );
const item = (tool: string): HumanAttentionItem => ({
  id: 'approval:1',
  kind: 'tool-approval',
  category: 'handled',
  botSlug: 'ada',
  channelId: 'dm-ada',
  channelName: 'Ada',
  messageId: 'm',
  createdAt: '2026-11-30T00:00:00Z',
  summary: '请求批准执行 ' + tool,
});

it.each([
  ['mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL', 'Asks to use an app', '请求使用一个应用'],
  ['google_gmail_send', 'Asks to use your Gmail', '请求使用你的 Gmail'],
  ['browser_open', 'Open a site', '打开网站'],
])('shows %s as a sentence in the Activity row', (tool, expected, chinese) => {
  const actions = createActions(async () => ({ ok: true, value: { items: [] } }), store);
  for (const [t, sentence] of [
    [english, expected],
    [zhTranslate, chinese],
  ] as const) {
    const markup = renderToStaticMarkup(
      createElement(ActivityListView, {
        actions,
        inboxOverride: {
          ...store.getSnapshot().activityList,
          status: 'ready',
          category: 'handled',
          items: [item(tool)],
        },
        t,
      }),
    );
    expect(markup).toContain(sentence);
    expect(markup).not.toContain(tool);
  }
});

it('keeps every other summary', () => {
  expect(approvalSummaryText(item('bash'), english)).toBe('请求批准执行 bash');
  expect(
    approvalSummaryText(
      { kind: 'channel-reply', summary: '请求批准执行 google_gmail_send' },
      english,
    ),
  ).toBe('请求批准执行 google_gmail_send');
});

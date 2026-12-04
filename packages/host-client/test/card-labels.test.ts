import { describe, expect, it } from 'vitest';

import type { ConnectorAction } from '@botharness/host-protocol/connector-action';
import { connectorActionRows, durationText } from '../src/shared/connector-action';
import { connectorActionName } from '../src/shared/connector-action-names';
import { connectorSceneView, plainChatText } from '../src/shared/connector-scene';
import { homeShortPath, toolDisplayName } from '../src/shared/host-place';

describe('host places', () => {
  it.each([
    ['/Users/vain/code/qa', '~/code/qa'],
    ['/home/vain', '~'],
    ['/root/work', '~/work'],
    ['C:\\Users\\vain\\qa', '~\\qa'],
    ['/mnt/c/Users/vain/qa', '~/qa'],
    ['/srv/app', '/srv/app'],
    ['/Users', '/Users'],
  ])('shows %s without the account name', (path, shown) => {
    expect(homeShortPath(path)).toBe(shown);
  });
});

describe('tool names', () => {
  it.each([
    ['mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL', 'Composio · Multi execute tool'],
    ['mcp__github__create_issue', 'Github · Create issue'],
    ['browser_open', 'Browser open'],
    ['bash', 'Bash'],
    ['deepseekbot memory-save', 'deepseekbot memory-save'],
  ])('names %s for people', (tool, name) => {
    expect(toolDisplayName(tool)).toBe(name);
  });
});

describe('durations', () => {
  it.each([
    ['1 h 30 min', 'zh-CN', '1 小时 30 分钟'],
    ['2 h', 'zh', '2 小时'],
    ['45 min', 'zh-Hans', '45 分钟'],
    ['1 h 30 min', 'en-US', '1 h 30 min'],
    ['an hour', 'zh', 'an hour'],
  ])('writes %s in %s', (value, locale, shown) => {
    expect(durationText(value, locale)).toBe(shown);
  });

  it('localizes the duration row of an event', () => {
    const action: ConnectorAction = {
      service: 'googlecalendar',
      app: 'Google Calendar',
      action: 'Create event',
      verb: 'create-event',
      other: 0,
      fields: [{ key: 'duration', values: ['1 h 30 min'] }],
    };
    expect(connectorActionRows(action, 'zh-CN')[0]!.values).toEqual(['1 小时 30 分钟']);
  });
});

describe('action names', () => {
  it('translates known Docs and Sheets actions and keeps the rest', () => {
    expect(connectorActionName('Create document', 'zh-CN')).toBe('创建文档');
    expect(connectorActionName('Batch update', 'zh')).toBe('批量更新');
    expect(connectorActionName('Batch update', 'en')).toBe('Batch update');
    expect(connectorActionName('Rotate widget', 'zh')).toBe('Rotate widget');
  });
});

describe('chat markup', () => {
  it.each([
    ['*Launch* moved to _Friday_', 'Launch moved to Friday'],
    ['**done** and ~~old~~ plan.', 'done and old plan.'],
    ['*_both_*', 'both'],
    ['file_name_here and 2 * 3 * 4', 'file_name_here and 2 * 3 * 4'],
    ['a*b*c', 'a*b*c'],
  ])('reads %s as %s', (text, plain) => {
    expect(plainChatText(text)).toBe(plain);
  });

  it('strips the markers from a chat message, but not from its links', () => {
    const view = connectorSceneView(
      {
        service: 'slack',
        app: 'Slack',
        action: 'Send message',
        other: 0,
        fields: [],
        scene: {
          kind: 'chat',
          other: 0,
          destination: 'name',
          facts: [{ key: 'to', values: ['#launch'] }],
          bodies: [
            {
              parts: [
                { text: 'Ship *today*: ' },
                { text: '*docs*', link: 'https://example.com/*docs*' },
              ],
            },
          ],
        },
      },
      'en',
    );
    expect(view?.kind === 'chat' ? view.body.parts : []).toEqual([
      { text: 'Ship today: ' },
      { text: '*docs*', link: 'https://example.com/*docs*' },
    ]);
  });
});

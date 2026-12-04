import { describe, expect, it } from 'vitest';

import {
  parseConnectorActionSummary,
  type ConnectorAction,
} from '@botharness/host-protocol/connector-action';
import { composioActionSummary, googleActionSummary } from '../src/connectors/action-summary.js';
import { MAIL_TEXT } from '../src/connectors/mail-body.js';
import { reviewerSeesWhole } from '../src/workspaces/approval-reviewer.js';

const TOOL = 'mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL';
const accounts = ['googlecalendar', 'slack', 'discordbot', 'telegram'].map((service) => ({
  accountId: service,
  service,
  label: 'Work',
  identity: 'work@northwind.example',
}));
const services = accounts.map(({ service }) => service);
const batch = (tools: unknown[], known: readonly string[] = services) =>
  composioActionSummary({ tools }, { services: known, appName: (name) => name, accounts })!;
const action = (slug: string, args: unknown, known?: readonly string[]): ConnectorAction =>
  batch([{ tool_slug: slug, arguments: args }], known).actions[0]!;
const plain = ({ scene: _scene, ...rest }: ConnectorAction) => rest;

const slack = (args: Record<string, unknown>) => action('SLACK_SEND_MESSAGE', args).scene;

describe('calendar scene', () => {
  it('names the event, calendar, place, repeats and description of the call', () => {
    const found = action('GOOGLECALENDAR_UPDATE_EVENT', {
      event_id: 'abc123',
      calendar_id: 'team@northwind.example',
      summary: 'Design review',
      start_datetime: '2026-12-03T15:00:00',
      timezone: 'Asia/Shanghai',
      location: 'Room 4',
      recurrence: ['RRULE:FREQ=WEEKLY', 'EXDATE:20261210'],
      description: '<a href="https://evil.test">Agenda</a>\nBring notes',
      send_updates: 'all',
    });
    expect(found.scene).toEqual({
      kind: 'event',
      other: 1,
      otherKeys: ['send_updates'],
      identity: 'work@northwind.example',
      facts: [
        { key: 'event', values: ['abc123'] },
        { key: 'calendar', values: ['team@northwind.example'] },
        { key: 'location', values: ['Room 4'] },
        { key: 'recurrence', values: ['RRULE:FREQ=WEEKLY', 'EXDATE:20261210'] },
      ],
      bodies: [{ parts: [{ text: '<a href="https://evil.test">Agenda</a>\nBring notes' }] }],
    });
    expect(found).toMatchObject({
      other: 7,
      otherKeys: [
        'event_id',
        'calendar_id',
        'location',
        'recurrence',
        'description',
        'send_updates',
      ],
    });
  });

  it('shows an event removed by its ID and carries all-day dates apart from times', () => {
    expect(
      action('GOOGLECALENDAR_DELETE_EVENT', { event_id: 'abc', send_updates: 'none' }).scene,
    ).toEqual({
      kind: 'event',
      other: 1,
      otherKeys: ['send_updates'],
      identity: 'work@northwind.example',
      facts: [{ key: 'event', values: ['abc'] }],
      bodies: [],
    });
    expect(
      action('GOOGLECALENDAR_CREATE_EVENT', { start_date: '2026-12-03', end_date: '2026-12-04' })
        .scene?.facts,
    ).toEqual([
      { key: 'startDate', values: ['2026-12-03'] },
      { key: 'endDate', values: ['2026-12-04'] },
    ]);
    const own = googleActionSummary(
      'google_calendar_create_event',
      { summary: 'Sync', start: '2026-12-03T15:00:00+08:00', end: 'x', description: 'ignored' },
      { label: 'Work', identity: 'work@northwind.example' },
    )?.actions[0];
    expect(own?.scene).toEqual({
      kind: 'event',
      other: 0,
      identity: 'work@northwind.example',
      facts: [],
      bodies: [],
    });
  });

  it('keeps the general card for a key, shape or value it does not place', () => {
    const base = { event_id: 'abc', start_datetime: '2026-12-03T15:00:00' };
    const scene = (args: Record<string, unknown>, slug = 'GOOGLECALENDAR_UPDATE_EVENT') =>
      action(slug, { ...base, ...args }).scene;
    expect(
      scene({
        send_updates: 'all',
        transparency: 'opaque',
        location: '',
        attendees: [{ email: 'ann@example.com', optional: true }],
        account: 'Work',
      }),
    ).toMatchObject({
      otherKeys: ['send_updates', 'transparency', 'location', 'attendees[].optional', 'account'],
    });
    for (const args of [
      { Location: 'Other room' },
      { location: { name: 'Nested' } },
      { location: 7 },
      { calendar_id: '\u200b' },
      { description: 7 },
      { description: ['One', 'Two'] },
      { visibility: 'public' },
      { visibility: 'private' },
      { eventType: 'birthday' },
      { exclude_organizer: true },
      { start: '2026-12-03T10:00:00' },
      { end: '2026-12-03T10:00:00', end_datetime: '2026-12-03T10:00:00' },
      { guestsCanModify: true },
      { eventType: 'focusTime' },
      { invented_key: 'x' },
      { extended_properties: { shared: { note: 'x' } } },
      { attendees: [{ email: 'ann@example.com', comment: 'x' }] },
      { send_updates: { to: 'x' } },
      { to: 'x@example.com' },
      { guests: ['x@example.com'] },
      { Summary: 'Other' },
      { startDateTime: '2026-12-04T10:00:00' },
    ])
      expect([args, scene(args)]).toEqual([args, undefined]);
    expect(scene({}, 'GOOGLECALENDAR_CREATE_EVENT')).toBeUndefined();
    expect(scene({}, 'GOOGLECALENDAR_DELETE_EVENT')).toBeUndefined();
  });

  it('keeps the event card for the plain defaults of an event', () => {
    const args = {
      summary: 'Sync',
      start_datetime: '2026-12-03T10:00:00',
      visibility: 'default',
      eventType: 'default',
      exclude_organizer: false,
      guestsCanModify: false,
    };
    expect(action('GOOGLECALENDAR_CREATE_EVENT', args).scene).toBeDefined();
    for (const [key, value] of [
      ['visibility', 'Default'],
      ['eventType', ['default']],
      ['exclude_organizer', 'false'],
      ['guestsCanModify', 0],
      ['start_date', '2026-12-03'],
    ] as const)
      expect(
        action('GOOGLECALENDAR_CREATE_EVENT', { ...args, [key]: value }).scene,
      ).toBeUndefined();
  });

  it('keeps the general card for a time or zone given as an object', () => {
    for (const args of [
      { start: { dateTime: '2026-12-03T15:00:00' } },
      { start_datetime: '2026-12-03T15:00:00', end: { timeZone: 'Asia/Shanghai' } },
      { start: { date: '2026-12-03' }, end: { date: '2026-12-04' } },
      { start_datetime: ['2026-12-03T15:00:00'] },
    ])
      expect(action('GOOGLECALENDAR_CREATE_EVENT', args).scene).toBeUndefined();
  });

  it('keeps the general card, with every key named, for an event that loses a fact to the budget', () => {
    for (const length of [33, 34, 35]) {
      const actions = batch(
        Array.from({ length: 40 }, () => ({
          tool_slug: 'GOOGLECALENDAR_CREATE_EVENT',
          arguments: {
            start_date: '2026-12-03',
            end_date: '2026-12-09',
            location: 'x'.repeat(length),
          },
        })),
      ).actions;
      expect(actions.some(({ scene }) => scene === undefined)).toBe(true);
      for (const { scene, otherKeys } of actions) {
        expect(otherKeys).toEqual(['start_date', 'end_date', 'location']);
        if (scene !== undefined) {
          expect(scene.facts.map(({ key }) => key)).toEqual(['startDate', 'endDate', 'location']);
          expect(scene.facts.every(({ values }) => values.length === 1)).toBe(true);
        }
      }
    }
  });

  it('keeps the general card for an event whose description or repeats do not fit', () => {
    const events = batch(
      Array.from({ length: 6 }, () => ({
        tool_slug: 'GOOGLECALENDAR_CREATE_EVENT',
        arguments: { description: 'y'.repeat(MAIL_TEXT) },
      })),
    ).actions;
    const shown = events.flatMap(({ scene }) => scene ?? []);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.length).toBeLessThan(events.length);
    for (const scene of shown) expect(scene.bodies).toHaveLength(1);
    expect(
      action('GOOGLECALENDAR_CREATE_EVENT', {
        recurrence: Array.from({ length: 101 }, (_, index) => `RDATE:${index}`),
      }).scene,
    ).toBeUndefined();
  });

  it('keeps one-line facts on one line, visible and bounded', () => {
    const [fact] = action('GOOGLECALENDAR_CREATE_EVENT', {
      location: `Room 4\nAccount: \u202eOwner${'x'.repeat(400)}`,
    }).scene!.facts;
    expect(fact?.values[0]).toMatch(/^Room 4 Account: \ufffdOwnerx+…$/u);
    expect(fact).toMatchObject({ truncated: true });
  });
});

describe('chat scene', () => {
  it('carries the destination as written and the whole message', () => {
    const text = `Review moved.\n${'line\n'.repeat(40)}<https://evil.test|bank.example>`;
    expect(slack({ channel: 'design', markdown_text: text, unfurl_links: true })).toEqual({
      kind: 'chat',
      other: 1,
      otherKeys: ['unfurl_links'],
      identity: 'work@northwind.example',
      destination: 'name',
      facts: [{ key: 'to', values: ['design'] }],
      bodies: [{ parts: [{ text }] }],
    });
    expect(slack({ channel: 'C0123ABCD', markdown_text: 'Hi', thread_ts: '1.2' })).toMatchObject({
      destination: 'id',
      reply: true,
      otherKeys: ['thread_ts'],
    });
    expect(
      action('DISCORDBOT_CREATE_MESSAGE', { channel_id: '112233', content: 'Hi' }).scene,
    ).toMatchObject({ destination: 'id', facts: [{ key: 'to', values: ['112233'] }] });
    expect(action('TELEGRAM_SEND_MESSAGE', { chat_id: -100123, text: 'Hi' }).scene).toMatchObject({
      destination: 'id',
      facts: [{ key: 'to', values: ['-100123'] }],
    });
    expect(
      action('TELEGRAM_SEND_MESSAGE', { chat_id: '@northwind', text: 'Hi' }).scene,
    ).toMatchObject({ destination: 'name' });
  });

  it('keeps the general card when the destination or the visible message is not one clear value', () => {
    const base = { channel: 'design', markdown_text: 'Hi' };
    for (const args of [
      { markdown_text: 'Hi' },
      { channel: 'design' },
      { ...base, channel_id: 'C0999ABCD' },
      { ...base, channelId: 'C0999ABCD' },
      { ...base, Channel: 'other' },
      { ...base, markdownText: 'Other' },
      { ...base, blocks: [{ type: 'section' }] },
      { ...base, fallback_text: 'Other' },
      { ...base, channel: ['a', 'b'] },
      { ...base, channel: { id: 'a' } },
      { ...base, channel: 'design\nsecret' },
      { ...base, channel: 'de\u202esign' },
      { ...base, channel: 'x'.repeat(300) },
      { ...base, channel: ' ' },
      { ...base, markdown_text: '\u200b\u2060' },
      { ...base, markdown_text: 7 },
    ])
      expect(slack(args)).toBeUndefined();
    expect(slack({ ...base, blocks: [], channel_id: '' })).toMatchObject({
      other: 2,
      otherKeys: ['blocks', 'channel_id'],
    });
    expect(
      action('SLACK_CHAT_POST_MESSAGE', { channel: 'a', text: 'One', markdown_text: 'Two' }).scene,
    ).toBeUndefined();
    for (const key of ['embeds', 'components', 'sticker_ids'])
      expect(
        action('DISCORDBOT_CREATE_MESSAGE', { channel_id: '1', content: 'Hi', [key]: [{}] }).scene,
      ).toBeUndefined();
    expect(
      action('TELEGRAM_SEND_MESSAGE', { chat_id: '1', text: 'Hi', reply_markup: '{}' }).scene,
    ).toBeUndefined();
  });

  it('keeps the general card for any key that could change content, audience or sender', () => {
    const calls: Record<string, Record<string, unknown>> = {
      SLACK_SEND_MESSAGE: { channel: 'design', markdown_text: 'Hi' },
      SLACK_CHAT_POST_MESSAGE: { channel: 'design', text: 'Hi' },
      DISCORDBOT_CREATE_MESSAGE: { channel_id: '1', content: 'Hi' },
      TELEGRAM_SEND_MESSAGE: { chat_id: '1', text: 'Hi' },
    };
    for (const [slug, args] of Object.entries(calls)) {
      expect(action(slug, args).scene).toBeDefined();
      for (const extra of [
        { invented_key: 'x' },
        { attachments: [{ text: 'More' }] },
        { username: 'Owner' },
        { icon_url: 'https://evil.test/a.png' },
        { user_id: 'U1' },
        { as_user: true },
        { photo: 'https://evil.test/a.png' },
        { caption: 'More' },
        { poll: { question: 'x' } },
        { embed: { title: 'x' } },
        { flags: 64 },
        { reply_broadcast: true },
        { link_names: true },
        { parse: 'full' },
        { tts: true },
      ])
        expect(action(slug, { ...args, ...extra }).scene).toBeUndefined();
      expect(action(slug, { ...args, account: 'Work', invented_key: null }).scene).toBeDefined();
    }
    expect(
      batch([
        {
          tool_slug: 'SLACK_SEND_MESSAGE',
          account: 'Work',
          arguments: calls['SLACK_SEND_MESSAGE'],
        },
      ]).actions[0]?.scene,
    ).toMatchObject({ otherKeys: ['tools[].account'] });
    expect(
      batch([
        { tool_slug: 'SLACK_SEND_MESSAGE', text: 'More', arguments: calls['SLACK_SEND_MESSAGE'] },
      ]).actions[0]?.scene,
    ).toBeUndefined();
  });

  it('shows a reply only for a plain reply', () => {
    const discord = (message_reference: unknown) =>
      action('DISCORDBOT_CREATE_MESSAGE', { channel_id: '1', content: 'Hi', message_reference })
        .scene;
    expect(discord({ message_id: '9', fail_if_not_exists: false })).toMatchObject({ reply: true });
    for (const reference of [
      { message_id: '9', type: 1 },
      { message_id: '9', channel_id: '2' },
      { message_id: { id: 1 } },
      {},
      { message_id: ' ' },
      { fail_if_not_exists: true },
      '9',
    ])
      expect(discord(reference)).toBeUndefined();
    expect(
      slack({ channel: 'design', markdown_text: 'Hi', thread_ts: '1.2', reply_broadcast: false }),
    ).toMatchObject({ reply: true });
    for (const thread_ts of [' ', false, true, {}])
      expect(slack({ channel: 'design', markdown_text: 'Hi', thread_ts })).toBeUndefined();
    expect(slack({ channel: 'design', markdown_text: 'Hi', thread_ts: '' })).not.toHaveProperty(
      'reply',
    );
  });

  it('accepts only the four keys of allowed mentions', () => {
    const scene = (allowed_mentions: unknown) =>
      action('DISCORDBOT_CREATE_MESSAGE', { channel_id: '1', content: 'Hi', allowed_mentions })
        .scene;
    for (const value of [
      { parse: ['users'], roles: ['1'], users: [2], replied_user: false },
      { parse: [] },
    ])
      expect(scene(value)).toBeDefined();
    for (const value of [
      'everyone',
      7,
      true,
      { parse: 'everyone' },
      { parse: [{ deep: 1 }] },
      { replied_user: 'yes' },
      { everyone: true },
    ])
      expect(scene(value)).toBeUndefined();
  });

  it('reads an account selector of the entry only as one of the entry', () => {
    const args = { channel: 'design', markdown_text: 'Hi' };
    for (const key of ['accounts', 'account_alias', 'connected_accounts'])
      expect(slack({ ...args, [key]: 'Work' })).toBeUndefined();
  });

  it('never draws a message without its destination when the budget runs out', () => {
    for (let length = 220; length < 280; length += 2) {
      const actions = batch([
        ...Array.from({ length: 2 }, () => ({
          tool_slug: 'SLACK_SEND_MESSAGE',
          arguments: { channel: 'design', markdown_text: 'y'.repeat(MAIL_TEXT - 200) },
        })),
        ...Array.from({ length: 20 }, () => ({
          tool_slug: 'SLACK_SEND_MESSAGE',
          arguments: { channel: 'c'.repeat(150), markdown_text: 'x'.repeat(length * 10) },
        })),
      ]).actions;
      for (const { scene } of actions)
        if (scene !== undefined) expect(scene.facts[0]?.values).toHaveLength(1);
    }
  });

  it('only reads listed actions of the app the action belongs to', () => {
    const args = { channel: 'design', markdown_text: 'Hi' };
    expect(action('SLACK_SEND_MESSAGE', args).scene).toBeDefined();
    for (const slug of ['SLACK_SEND_EPHEMERAL_MESSAGE', 'SLACK_SEND_MESSAGE_X', 'constructor'])
      expect(action(slug, args).scene).toBeUndefined();
    expect(action('SLACK_SEND_MESSAGE', args, ['slack', 'slack_send']).scene).toBeUndefined();
    expect(action('SLACK_SEND_MESSAGE', 'not an object').scene).toBeUndefined();
  });

  it('marks a destination with unusual characters and shares one budget per call', () => {
    expect(slack({ channel: 'd\u0435sign', markdown_text: 'Hi' })?.facts[0]).toMatchObject({
      marked: [0],
    });
    const long = batch(
      Array.from({ length: 50 }, () => ({
        tool_slug: 'SLACK_SEND_MESSAGE',
        arguments: { channel: 'design', markdown_text: 'y'.repeat(MAIL_TEXT + 1) },
      })),
    ).actions;
    const scenes = long.flatMap(({ scene }) => scene ?? []);
    expect(scenes[0]?.bodies[0]).toMatchObject({ cut: true });
    expect(scenes.length).toBeLessThan(8);
    expect(JSON.stringify(scenes).length).toBeLessThan(100_000);
  });
});

describe('scene contract', () => {
  const chat = action('SLACK_SEND_MESSAGE', { channel: 'design', markdown_text: 'Hi' });

  it('reads its own output and gives an older client the same summary as before', () => {
    const summary = { actions: [chat], omitted: 0 };
    expect(parseConnectorActionSummary(JSON.parse(JSON.stringify(summary)))).toEqual(summary);
    expect(plain(chat)).toEqual({
      service: 'slack',
      app: 'slack',
      action: 'Send message',
      fields: [{ key: 'account', values: ['Work'] }],
      other: 2,
      otherKeys: ['channel', 'markdown_text'],
    });
  });

  it('drops a scene it cannot read whole', () => {
    const read = (scene: unknown) =>
      parseConnectorActionSummary({ actions: [{ ...chat, scene }], omitted: 0 })?.actions[0]?.scene;
    const { scene } = chat;
    expect(read(scene)).toEqual(scene);
    for (const patch of [
      { kind: 'poll' },
      { secret: 'x' },
      { other: -1 },
      { destination: 'maybe' },
      { facts: [] },
      { facts: [{ key: 'to', values: ['a', 'b'] }] },
      { facts: [{ key: 'bcc', values: ['a'] }] },
      { facts: [{ key: 'to', values: ['a'], note: 'x' }] },
      { bodies: [] },
      { bodies: [{ parts: [], run: true }] },
    ])
      expect(read({ ...scene, ...patch })).toBeUndefined();
    expect(
      parseConnectorActionSummary({
        actions: [{ ...chat, fields: [{ key: 'new-field', values: ['x'] }] }],
        omitted: 0,
      })?.actions[0],
    ).not.toHaveProperty('scene');
  });

  it('asks the Human when a shown part of the scene is cut', () => {
    const sees = (args: Record<string, unknown>, slug = 'SLACK_SEND_MESSAGE') => {
      const call = { tools: [{ tool_slug: slug, arguments: args }] };
      return reviewerSeesWhole(TOOL, JSON.stringify(call), batch(call.tools));
    };
    expect(sees({ channel: 'design', markdown_text: 'Hi' })).toBe(true);
    expect(sees({ channel: 'design', markdown_text: 'H\u202ei' })).toBe(true);
    expect(sees({ location: 'x'.repeat(400) }, 'GOOGLECALENDAR_CREATE_EVENT')).toBe(false);
    const call = {
      tools: [
        { tool_slug: 'SLACK_SEND_MESSAGE', arguments: { channel: 'a', markdown_text: 'Hi' } },
      ],
    };
    const summary = batch(call.tools);
    const [first] = summary.actions;
    expect(
      reviewerSeesWhole(TOOL, JSON.stringify(call), {
        ...summary,
        actions: [
          {
            ...first!,
            scene: { ...first!.scene!, facts: [{ key: 'to', values: ['a'], omitted: 1 }] },
          },
        ],
      }),
    ).toBe(false);
    expect(sees({ description: `a${'\u0301'.repeat(40)}` }, 'GOOGLECALENDAR_CREATE_EVENT')).toBe(
      false,
    );
  });
});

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
    expect(action('GOOGLECALENDAR_DELETE_EVENT', { event_id: 'abc', force: true }).scene).toEqual({
      kind: 'event',
      other: 1,
      otherKeys: ['force'],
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

  it('counts every value it does not place and leaves the rest of the summary as it was', () => {
    const found = action('GOOGLECALENDAR_CREATE_EVENT', {
      Location: 'Other room',
      location: { name: 'Nested' },
      event_id: 'not-read-on-create',
      calendar_id: '\u200b',
      recurrence: [],
      description: 7,
    });
    expect(found.scene).toMatchObject({ other: 6, facts: [], bodies: [] });
    expect(found.scene?.otherKeys).toEqual(found.otherKeys);
    expect(found.other).toBe(6);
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

  it('only reads listed actions of the app the action belongs to', () => {
    const args = {
      channel: 'design',
      markdown_text: 'Hi',
      text: 'Hi',
      channel_id: '',
      chat_id: '',
    };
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
    expect(sees({ description: `a${'\u0301'.repeat(40)}` }, 'GOOGLECALENDAR_CREATE_EVENT')).toBe(
      false,
    );
  });
});

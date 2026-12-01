import type { ConnectorSceneFactKey } from '@botharness/host-protocol/connector-scene';

export type ScenePlain = Readonly<Record<string, (value: unknown) => boolean>>;

export interface EventSpec {
  kind: 'event';
  service: string;
  facts: Readonly<Partial<Record<string, ConnectorSceneFactKey>>>;
  read: readonly string[];
  body?: string;
  plain: ScenePlain;
}

export interface ChatSpec {
  kind: 'chat';
  service: string;
  to: readonly string[];
  text: readonly string[];
  reply: string;
  plain: ScenePlain;
  id: RegExp;
}

const ANY = /^/u;
const SLACK_ID = /^[CDGUW][A-Z0-9]{7,}$/u;

const scalar = (value: unknown): boolean =>
  typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
const off = (value: unknown): boolean => value === false;

const REPLY_KEYS: ReadonlySet<string> = new Set(['message_id', 'fail_if_not_exists']);
const reply = (value: unknown): boolean =>
  typeof value === 'object' &&
  value !== null &&
  Object.entries(value).every(([name, part]) => REPLY_KEYS.has(name) && scalar(part));
const mentions = (value: unknown): boolean => typeof value === 'object';

const EVENT_FACTS = {
  calendar_id: 'calendar',
  location: 'location',
  recurrence: 'recurrence',
} as const;
const EVENT_READ = [
  'summary',
  'start',
  'start_datetime',
  'end',
  'end_datetime',
  'timezone',
  'event_duration_hour',
  'event_duration_minutes',
  'attendees',
];
const EVENT_PLAIN = {
  send_updates: scalar,
  transparency: scalar,
  create_meeting_room: scalar,
  'attendees.optional': scalar,
};
const SLACK_PLAIN = {
  thread_ts: scalar,
  unfurl_links: scalar,
  unfurl_media: scalar,
  reply_broadcast: off,
};

export const SCENES: Readonly<Record<string, EventSpec | ChatSpec>> = {
  GOOGLECALENDAR_CREATE_EVENT: {
    kind: 'event',
    service: 'googlecalendar',
    facts: { ...EVENT_FACTS, start_date: 'startDate', end_date: 'endDate' },
    read: EVENT_READ,
    body: 'description',
    plain: EVENT_PLAIN,
  },
  GOOGLECALENDAR_UPDATE_EVENT: {
    kind: 'event',
    service: 'googlecalendar',
    facts: { ...EVENT_FACTS, event_id: 'event' },
    read: EVENT_READ,
    body: 'description',
    plain: EVENT_PLAIN,
  },
  GOOGLECALENDAR_DELETE_EVENT: {
    kind: 'event',
    service: 'googlecalendar',
    facts: { event_id: 'event', calendar_id: 'calendar' },
    read: [],
    plain: { send_updates: scalar, send_notifications: scalar },
  },
  SLACK_SEND_MESSAGE: {
    kind: 'chat',
    service: 'slack',
    to: ['channel', 'channel_id'],
    text: ['markdown_text'],
    reply: 'thread_ts',
    plain: SLACK_PLAIN,
    id: SLACK_ID,
  },
  SLACK_CHAT_POST_MESSAGE: {
    kind: 'chat',
    service: 'slack',
    to: ['channel', 'channel_id'],
    text: ['markdown_text', 'text'],
    reply: 'thread_ts',
    plain: { ...SLACK_PLAIN, mrkdwn: scalar, link_names: off },
    id: SLACK_ID,
  },
  DISCORDBOT_CREATE_MESSAGE: {
    kind: 'chat',
    service: 'discordbot',
    to: ['channel_id'],
    text: ['content'],
    reply: 'message_reference',
    plain: { message_reference: reply, allowed_mentions: mentions, tts: off },
    id: ANY,
  },
  TELEGRAM_SEND_MESSAGE: {
    kind: 'chat',
    service: 'telegram',
    to: ['chat_id'],
    text: ['text'],
    reply: 'reply_to_message_id',
    plain: {
      reply_to_message_id: scalar,
      parse_mode: scalar,
      disable_notification: scalar,
      disable_web_page_preview: scalar,
    },
    id: /^(?!@)/u,
  },
};

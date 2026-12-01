import type {
  ConnectorScene,
  ConnectorSceneFact,
  ConnectorSceneFactKey,
} from '@botharness/host-protocol/connector-scene';
import { CONNECTOR_SCENE_FACTS } from '@botharness/host-protocol/connector-scene';

import { normalized, record } from './action-args.js';
import { ActionOthers } from './action-others.js';
import { line, unusualAddress, VISIBLE } from './action-text.js';
import type { MailBudget } from './mail-body.js';
import { mailList, type ActionExtra, type Listed, type MailClaim } from './mail-fields.js';

const COLLECTED = 400;

interface EventSpec {
  kind: 'event';
  service: string;
  facts: Readonly<Partial<Record<string, ConnectorSceneFactKey>>>;
  body?: string;
}

interface ChatSpec {
  kind: 'chat';
  service: string;
  to: readonly string[];
  text: readonly string[];
  content: readonly string[];
  reply?: string;
  id: RegExp;
}

const ANY = /^/u;
const SLACK_ID = /^[CDGUW][A-Z0-9]{7,}$/u;

const EVENT_FACTS = {
  calendar_id: 'calendar',
  location: 'location',
  recurrence: 'recurrence',
} as const;

const SCENES: Readonly<Record<string, EventSpec | ChatSpec>> = {
  GOOGLECALENDAR_CREATE_EVENT: {
    kind: 'event',
    service: 'googlecalendar',
    facts: { ...EVENT_FACTS, start_date: 'startDate', end_date: 'endDate' },
    body: 'description',
  },
  GOOGLECALENDAR_UPDATE_EVENT: {
    kind: 'event',
    service: 'googlecalendar',
    facts: { ...EVENT_FACTS, event_id: 'event' },
    body: 'description',
  },
  GOOGLECALENDAR_DELETE_EVENT: {
    kind: 'event',
    service: 'googlecalendar',
    facts: { event_id: 'event', calendar_id: 'calendar' },
  },
  SLACK_SEND_MESSAGE: {
    kind: 'chat',
    service: 'slack',
    to: ['channel', 'channel_id'],
    text: ['markdown_text'],
    content: ['blocks', 'fallback_text'],
    reply: 'thread_ts',
    id: SLACK_ID,
  },
  SLACK_CHAT_POST_MESSAGE: {
    kind: 'chat',
    service: 'slack',
    to: ['channel', 'channel_id'],
    text: ['markdown_text', 'text'],
    content: ['blocks', 'attachments'],
    reply: 'thread_ts',
    id: SLACK_ID,
  },
  DISCORDBOT_CREATE_MESSAGE: {
    kind: 'chat',
    service: 'discordbot',
    to: ['channel_id'],
    text: ['content'],
    content: ['embeds', 'components', 'sticker_ids'],
    reply: 'message_reference',
    id: ANY,
  },
  TELEGRAM_SEND_MESSAGE: {
    kind: 'chat',
    service: 'telegram',
    to: ['chat_id'],
    text: ['text'],
    content: ['reply_markup'],
    reply: 'reply_to_message_id',
    id: /^(?!@)/u,
  },
};

function identityOf(identity: string | undefined): { identity?: string } {
  const shown = identity === undefined ? '' : line(identity).value;
  return VISIBLE.test(shown) ? { identity: shown } : {};
}

class EventFields implements ActionExtra {
  readonly others = new ActionOthers();
  readonly #found = new Map<ConnectorSceneFactKey, Listed[]>();
  readonly #bodies: string[] = [];

  constructor(
    private readonly spec: EventSpec,
    private readonly budget: MailBudget,
    private readonly identity: string | undefined,
  ) {}

  body(): void {}

  claim(name: string): MailClaim | undefined {
    if (name === this.spec.body)
      return {
        inside: () => undefined,
        take: (value) => {
          if (typeof value !== 'string' || value === '' || this.#bodies.length > 0) return false;
          this.#bodies.push(value);
          return true;
        },
      };
    const key = Object.hasOwn(this.spec.facts, name) ? this.spec.facts[name] : undefined;
    if (key === undefined) return undefined;
    return {
      inside: () => undefined,
      take: (value, source) => {
        if (typeof value !== 'string') return false;
        const listed = this.#found.get(key) ?? [];
        const shown = line(value);
        if (listed.length >= COLLECTED || !VISIBLE.test(shown.value)) return false;
        this.#found.set(key, [...listed, { ...shown, source }]);
        return true;
      },
    };
  }

  whole(input: Record<string, unknown>): void {
    for (const [name, value] of Object.entries(input)) {
      const claim = record(value) === undefined ? this.claim(name) : undefined;
      for (const part of Array.isArray(value) && value.length > 0 ? value : [value])
        if (record(part) !== undefined || Array.isArray(part) || claim?.take(part, name) !== true)
          this.others.all(part, name);
    }
  }

  list(): { scene?: ConnectorScene } {
    if (!this.budget.mail()) return {};
    const facts = CONNECTOR_SCENE_FACTS.flatMap((key): ConnectorSceneFact[] => {
      const found = this.#found.get(key);
      if (found === undefined) return [];
      const marks = key === 'event' || key === 'calendar' ? unusualAddress : () => false;
      return [{ key, ...mailList(this.budget, found, marks, false) }];
    });
    const bodies = this.#bodies.flatMap((raw) => {
      const body = this.budget.body(raw, 'text');
      if (body === undefined) this.others.add(this.spec.body ?? '');
      return body ?? [];
    });
    return {
      scene: {
        kind: 'event',
        ...this.others.list(),
        ...identityOf(this.identity),
        facts,
        bodies,
      },
    };
  }
}

const empty = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  value === '' ||
  (Array.isArray(value) && value.length === 0);

class ChatFields implements ActionExtra {
  readonly others = new ActionOthers();
  #input: Record<string, unknown> | undefined;

  constructor(
    private readonly spec: ChatSpec,
    private readonly budget: MailBudget,
    private readonly identity: string | undefined,
  ) {}

  body(): void {}

  claim(): undefined {
    return undefined;
  }

  whole(input: Record<string, unknown>): void {
    this.#input = input;
  }

  #only(input: Record<string, unknown>, names: readonly string[]): string | undefined {
    const held = names.filter((name) => !empty(input[name]));
    const value = held.length === 1 ? input[held[0]!] : undefined;
    if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value);
    return typeof value === 'string' ? value : undefined;
  }

  list(): { scene?: ConnectorScene } {
    const { spec, budget } = this;
    const input = this.#input;
    if (input === undefined) return {};
    const named = [...spec.to, ...spec.text, ...spec.content];
    const alike = new Set(named.map(normalized));
    const unclear = Object.keys(input).some(
      (name) => !named.includes(name) && alike.has(normalized(name)),
    );
    if (unclear || spec.content.some((name) => !empty(input[name]))) return {};
    const to = this.#only(input, spec.to);
    const textName = spec.text.find((name) => !empty(input[name]));
    const text = this.#only(input, spec.text);
    if (to === undefined || textName === undefined || text === undefined) return {};
    if (typeof input[textName] !== 'string') return {};
    const shown = line(to);
    if (shown.truncated || shown.value !== to || !VISIBLE.test(to) || !budget.mail()) return {};
    const facts = [
      {
        key: 'to' as const,
        ...mailList(
          budget,
          [{ ...shown, source: spec.to[0]! }],
          (value) => /[^ -~]/u.test(value),
          false,
        ),
      },
    ];
    const body = budget.body(text, 'text');
    if (body === undefined || body.blank === true || facts[0]?.values.length !== 1) return {};
    const toName = spec.to.find((name) => !empty(input[name]));
    for (const [name, value] of Object.entries(input))
      if (name !== toName && name !== textName) this.others.all(value, name);
    const replied = spec.reply !== undefined && !empty(input[spec.reply]);
    return {
      scene: {
        kind: 'chat',
        ...this.others.list(),
        ...identityOf(this.identity),
        ...(replied ? { reply: true as const } : {}),
        destination: spec.id.test(to) ? 'id' : 'name',
        facts,
        bodies: [body],
      },
    };
  }
}

export function sceneFields(
  slug: string,
  service: string,
  budget: MailBudget,
  identity: string | undefined,
): ActionExtra | undefined {
  const spec = Object.hasOwn(SCENES, slug) ? SCENES[slug] : undefined;
  if (spec === undefined || spec.service !== service) return undefined;
  return spec.kind === 'event'
    ? new EventFields(spec, budget, identity)
    : new ChatFields(spec, budget, identity);
}

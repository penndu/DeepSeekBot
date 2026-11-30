import type {
  ConnectorMail,
  ConnectorMailBody,
  ConnectorMailList,
} from '@botharness/host-protocol/connector-action';

import { normalized, record } from './action-args.js';
import { ActionOthers, keyName } from './action-others.js';
import { addresses, BODY_LENGTH, line, plainText, unusualAddress, VISIBLE } from './action-text.js';
import { mailBody, MAIL_TEXT, type MailFormat } from './mail-body.js';

const SUMMARY_TEXT = 64_000;
const VALUE_LIMIT = 100;
const BODY_LIMIT = 10;
const FILE_HEAD = 120;
const FILE_TAIL = 60;

export const MAIL_SLUGS: ReadonlySet<string> = new Set([
  'GMAIL_SEND_EMAIL',
  'GMAIL_CREATE_EMAIL_DRAFT',
  'GMAIL_REPLY_TO_THREAD',
]);

const FROM_KEY = /^(?:from|sender|sendas|sendfrom)(?:e?mail|address|alias|name)*$/u;
const ATTACHMENT_KEY = /^attachments?$/u;
const FILE_NAMES: ReadonlySet<string> = new Set(['name', 'filename']);
const MAILBOX_KEY = 'userid';
const FORMAT_KEY = 'ishtml';
const THREAD_KEY = 'threadid';

export class MailBudget {
  #left = SUMMARY_TEXT;

  body(raw: string, format: MailFormat): ConnectorMailBody {
    const limit = Math.max(BODY_LENGTH, Math.min(MAIL_TEXT, this.#left));
    const { body, used } = mailBody(raw, format, limit);
    this.#left -= used;
    return body;
  }
}

export interface MailClaim {
  inside(name: string): MailClaim | undefined;
  take(value: unknown, path: string): boolean;
}

interface Listed {
  value: string;
  source: string;
  truncated: boolean;
}

function fileName(value: string): { value: string; truncated: boolean } {
  const clean = plainText(value);
  const points = [...clean.value];
  return points.length <= FILE_HEAD + FILE_TAIL
    ? clean
    : {
        value: `${points.slice(0, FILE_HEAD).join('')}…${points.slice(-FILE_TAIL).join('')}`,
        truncated: true,
      };
}

function list(
  found: readonly Listed[],
  marks: (value: string) => boolean,
  label: (sources: readonly string[]) => boolean,
): ConnectorMailList {
  const listed = found.slice(0, VALUE_LIMIT);
  const omitted = found.length - listed.length;
  const marked = listed.flatMap(({ value }, index) => (marks(value) ? [index] : []));
  return {
    values: listed.map(({ value }) => value),
    ...(omitted === 0 ? {} : { omitted }),
    ...(found.some(({ truncated }) => truncated) ? { truncated: true as const } : {}),
    ...(marked.length === 0 ? {} : { marked }),
    ...(label(found.map(({ source }) => source))
      ? { labels: listed.map(({ source }) => keyName(source)) }
      : {}),
  };
}

export class MailFields {
  readonly others = new ActionOthers();
  readonly #budget: MailBudget;
  readonly #identity: string | undefined;
  readonly #bodies: { raw: string; path: string }[] = [];
  readonly #from: Listed[] = [];
  readonly #files: Listed[] = [];
  readonly #formats: unknown[] = [];
  #unnamed = 0;
  #reply: boolean;

  constructor(slug: string, budget: MailBudget, identity: string | undefined) {
    this.#budget = budget;
    this.#identity = identity;
    this.#reply = slug === 'GMAIL_REPLY_TO_THREAD';
  }

  body(raw: string, path: string): void {
    if (this.#bodies.length < BODY_LIMIT) this.#bodies.push({ raw, path });
    else this.others.add(path);
  }

  claim(name: string, value: unknown): MailClaim | undefined {
    const key = normalized(name);
    if (key === THREAD_KEY && typeof value === 'string' && value.trim() !== '') this.#reply = true;
    if (key === FORMAT_KEY) {
      this.#formats.push(value);
      return { inside: () => undefined, take: (leaf) => typeof leaf === 'boolean' };
    }
    if (FROM_KEY.test(key)) return this.#fromClaim;
    if (key === MAILBOX_KEY && typeof value === 'string' && value.includes('@'))
      return this.#fromClaim;
    if (!ATTACHMENT_KEY.test(key)) return undefined;
    for (const item of Array.isArray(value) ? value : [value]) {
      const row = record(item);
      if (
        row !== undefined &&
        !Object.entries(row).some(
          ([part, file]) => FILE_NAMES.has(normalized(part)) && typeof file === 'string',
        )
      )
        this.#unnamed++;
    }
    return {
      inside: (part) =>
        FILE_NAMES.has(normalized(part))
          ? { inside: () => undefined, take: this.#takeFile }
          : undefined,
      take: this.#takeFile,
    };
  }

  readonly #fromClaim: MailClaim = {
    inside: () => undefined,
    take: (value, path) => {
      if (typeof value !== 'string') return false;
      const people = addresses(value).filter((person) => person.value !== '');
      if (!people.some((person) => VISIBLE.test(person.value))) return false;
      for (const person of people) this.#from.push({ ...person, source: path });
      return true;
    },
  };

  readonly #takeFile = (value: unknown, path: string): boolean => {
    if (typeof value !== 'string') return false;
    const file = fileName(value);
    if (!VISIBLE.test(file.value)) return false;
    this.#files.push({ ...file, source: path });
    return true;
  };

  #format(): MailFormat {
    const formats = new Set(this.#formats);
    if (formats.size > 1) return 'source';
    const [format] = formats;
    if (format === true) return 'html';
    return format === undefined || format === false || format === null ? 'text' : 'source';
  }

  #bodyList(): ConnectorMailBody[] {
    const format = this.#format();
    const labelled = new Set(this.#bodies.map(({ path }) => path)).size > 1;
    return this.#bodies.map(({ raw, path }) => ({
      ...this.#budget.body(raw, format),
      ...(labelled || !/^(?:message_)?body$/u.test(path) ? { label: keyName(path) } : {}),
    }));
  }

  list(): ConnectorMail {
    const identity = this.#identity === undefined ? undefined : line(this.#identity).value;
    return {
      ...this.others.list(),
      ...(identity === undefined || !VISIBLE.test(identity) ? {} : { identity }),
      ...(this.#from.length === 0
        ? {}
        : {
            from: list(this.#from, unusualAddress, () => true),
          }),
      ...(this.#files.length === 0 && this.#unnamed === 0
        ? {}
        : {
            attachments: {
              ...list(
                this.#files,
                () => false,
                (sources) => new Set(sources.map((source) => source.split(/[.[]/u, 1)[0])).size > 1,
              ),
              ...(this.#unnamed === 0 ? {} : { unnamed: this.#unnamed }),
            },
          }),
      ...(this.#reply ? { reply: true as const } : {}),
      bodies: this.#bodyList(),
    };
  }
}

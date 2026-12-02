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
import { argumentSelector, entrySelector } from './policy.js';
import { SCENES, type ChatSpec, type EventSpec, type ScenePlain } from './scene-specs.js';

const COLLECTED = 400;
const ENTRY = 'tools[]';
const TIMES: ReadonlySet<string> = new Set([
  'start',
  'end',
  'startdatetime',
  'enddatetime',
  'timezone',
]);

const ONCE: readonly (readonly string[])[] = [
  ['start', 'start_datetime', 'start_date'],
  ['end', 'end_datetime', 'end_date'],
];

const empty = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  value === '' ||
  (Array.isArray(value) && value.length === 0);

function allowed(plain: ScenePlain, name: string, value: unknown): boolean {
  if (empty(value) || argumentSelector(name)) return true;
  return Object.hasOwn(plain, name) && plain[name]!(value);
}

class SceneOthers extends ActionOthers {
  readonly #plain: ScenePlain;
  complete = true;

  constructor(plain: ScenePlain) {
    super();
    this.#plain = plain;
  }

  override all(value: unknown, path: string): void {
    const nested = Array.isArray(value) || record(value) !== undefined;
    if (!nested && !this.#known(value, path.replaceAll('[]', ''))) this.complete = false;
    super.all(value, path);
  }

  #known(value: unknown, path: string): boolean {
    const entry = `${ENTRY.replace('[]', '')}.`;
    if (path.startsWith(entry) && entrySelector(path.slice(entry.length))) return true;
    return allowed(this.#plain, path, value);
  }
}

function identityOf(identity: string | undefined): { identity?: string } {
  const shown = identity === undefined ? '' : line(identity).value;
  return VISIBLE.test(shown) ? { identity: shown } : {};
}

class EventFields implements ActionExtra {
  readonly others: SceneOthers;
  readonly #found = new Map<ConnectorSceneFactKey, Listed[]>();
  #body: string | undefined;
  #unknown = false;

  constructor(
    private readonly spec: EventSpec,
    private readonly budget: MailBudget,
    private readonly identity: string | undefined,
  ) {
    this.others = new SceneOthers(spec.plain);
  }

  body(): void {}

  input(input: Record<string, unknown>): void {
    const { body, facts, plain, read } = this.spec;
    const twice = ONCE.some((names) => names.filter((name) => !empty(input[name])).length > 1);
    const unknown = Object.entries(input).some(([name, value]) => {
      if (TIMES.has(normalized(name)) && typeof value === 'object' && value !== null) return true;
      if (empty(value) || read.includes(name) || name === body || Object.hasOwn(facts, name))
        return false;
      return !allowed(plain, name, value);
    });
    this.#unknown = twice || unknown;
  }

  claim(name: string): MailClaim | undefined {
    if (name === this.spec.body)
      return {
        inside: () => undefined,
        take: (value) => {
          if (typeof value !== 'string' || value === '' || this.#body !== undefined) return false;
          this.#body = value;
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
      const claim = this.claim(name);
      for (const part of Array.isArray(value) && value.length > 0 ? value : [value])
        if (claim?.take(part, name) !== true) this.others.all(part, name);
    }
  }

  list(): { scene?: ConnectorScene } {
    if (this.#unknown || !this.others.complete || !this.budget.mail()) return {};
    const facts = CONNECTOR_SCENE_FACTS.flatMap((key): ConnectorSceneFact[] => {
      const found = this.#found.get(key);
      if (found === undefined) return [];
      const marks = key === 'event' || key === 'calendar' ? unusualAddress : () => false;
      return [{ key, ...mailList(this.budget, found, marks, false) }];
    });
    if (facts.some(({ omitted }) => omitted !== undefined)) return {};
    const body = this.#body === undefined ? undefined : this.budget.body(this.#body, 'text');
    if (this.#body !== undefined && body === undefined) return {};
    return {
      scene: {
        kind: 'event',
        ...this.others.list(),
        ...identityOf(this.identity),
        facts,
        bodies: body === undefined ? [] : [body],
      },
    };
  }
}

class ChatFields implements ActionExtra {
  readonly others: SceneOthers;
  #input: Record<string, unknown> | undefined;

  constructor(
    private readonly spec: ChatSpec,
    private readonly budget: MailBudget,
    private readonly identity: string | undefined,
  ) {
    this.others = new SceneOthers(spec.plain);
  }

  body(): void {}

  claim(): undefined {
    return undefined;
  }

  whole(input: Record<string, unknown>): void {
    this.#input = input;
  }

  #only(
    input: Record<string, unknown>,
    names: readonly string[],
  ): { name: string; value: unknown } | undefined {
    const [name, ...more] = names.filter((entry) => !empty(input[entry]));
    return name === undefined || more.length > 0 ? undefined : { name, value: input[name] };
  }

  list(): { scene?: ConnectorScene } {
    const { spec, budget } = this;
    const input = this.#input;
    if (input === undefined || !this.others.complete) return {};
    const target = this.#only(input, spec.to);
    const message = this.#only(input, spec.text);
    if (target === undefined || typeof message?.value !== 'string') return {};
    const to = Number.isSafeInteger(target.value) ? String(target.value) : target.value;
    if (typeof to !== 'string') return {};
    const rest = Object.entries(input).filter(
      ([name]) => name !== target.name && name !== message.name,
    );
    if (!rest.every(([name, value]) => allowed(spec.plain, name, value))) return {};
    const shown = line(to);
    if (shown.truncated || shown.value !== to || !VISIBLE.test(to) || !budget.mail()) return {};
    const marks = (value: string) => /[^ -~]/u.test(value);
    const listed = mailList(budget, [{ ...shown, source: target.name }], marks, false);
    const body = budget.body(message.value, 'text');
    if (body === undefined || body.blank === true || listed.values.length !== 1) return {};
    for (const [name, value] of rest) this.others.all(value, name);
    return {
      scene: {
        kind: 'chat',
        ...this.others.list(),
        ...identityOf(this.identity),
        ...(empty(input[spec.reply]) ? {} : { reply: true as const }),
        destination: spec.id.test(to) ? 'id' : 'name',
        facts: [{ key: 'to', ...listed }],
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

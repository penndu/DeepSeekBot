import { argumentSelector, entrySelector } from '../connectors/policy.js';
import { COMPOSIO_EXECUTE_TOOL } from '../kernel/composio-tool-effects.js';

const CONTROL = /[\p{Cc}\p{Zl}\p{Zp}]/u;
const TAG = /<[a-z!/?]/iu;
const NAME = /^[\w-]+$/u;

type Plain = 'always' | 'flagged' | 'never';

interface MailSpec {
  recipients: ReadonlySet<string>;
  sender?: string;
  flag: boolean;
  plain: Plain;
  addressed: boolean;
}

const RECIPIENTS = ['recipient_email', 'extra_recipients', 'cc', 'bcc'];
const OWN: MailSpec = {
  recipients: new Set(['to']),
  flag: false,
  plain: 'always',
  addressed: true,
};

const COMPOSIO: ReadonlyMap<string, MailSpec> = new Map([
  [
    'GMAIL_SEND_EMAIL',
    {
      recipients: new Set([...RECIPIENTS, 'to']),
      sender: 'from_email',
      flag: true,
      plain: 'flagged',
      addressed: true,
    },
  ],
  [
    'GMAIL_CREATE_EMAIL_DRAFT',
    { recipients: new Set(RECIPIENTS), flag: true, plain: 'never', addressed: false },
  ],
]);
const GOOGLE: ReadonlyMap<string, MailSpec> = new Map([
  ['google_gmail_send', OWN],
  ['google_gmail_draft', OWN],
]);
const DRAFT_SEND = 'GMAIL_SEND_DRAFT';

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function parse(input: string): Record<string, unknown> | undefined {
  try {
    return record(JSON.parse(input));
  } catch {
    return undefined;
  }
}

const oneLine = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '' && !CONTROL.test(value);

function address(value: unknown): boolean {
  return (
    oneLine(value) &&
    value.split(/[,;]/u).every((part) => part.includes('@') || part.trim() === 'me')
  );
}

function addresses(value: unknown): boolean {
  return Array.isArray(value) ? value.every(address) : address(value);
}

function wholeArguments(args: Record<string, unknown>, spec: MailSpec): boolean {
  const { body } = args;
  if (typeof body !== 'string') return false;
  if (spec.plain !== 'always' && TAG.test(body))
    if (spec.plain === 'never' || args['is_html'] !== false) return false;
  let addressed = false;
  const known = Object.entries(args).every(([name, value]) => {
    if (name === 'body') return true;
    if (name === 'subject') return value === '' || oneLine(value);
    if (spec.recipients.has(name)) {
      if (Array.isArray(value) && value.length === 0) return true;
      addressed = true;
      return addresses(value);
    }
    if (name === spec.sender) return address(value);
    if (name === 'is_html') return spec.flag && value === false;
    return NAME.test(name) && argumentSelector(name) && oneLine(value);
  });
  return known && (addressed || !spec.addressed);
}

export function reviewerMailSelectors(
  toolName: string,
  input: string,
  count: number,
): ReadonlySet<string> | undefined {
  const call = parse(input);
  if (call === undefined) return undefined;
  const own = GOOGLE.get(toolName);
  if (own !== undefined)
    return count === 1 && wholeArguments(call, own) ? new Set(Object.keys(call)) : undefined;
  const tools = call['tools'];
  if (toolName !== COMPOSIO_EXECUTE_TOOL || !Array.isArray(tools) || tools.length !== count)
    return undefined;
  const selectors = new Set<string>();
  for (const tool of tools as unknown[]) {
    const entry = record(tool);
    const args = record(entry?.['arguments']);
    const spec = COMPOSIO.get(String(entry?.['tool_slug']));
    if (entry === undefined || args === undefined || spec === undefined) return undefined;
    if (!wholeArguments(args, spec)) return undefined;
    for (const [name, value] of Object.entries(entry)) {
      if (name === 'tool_slug' || name === 'arguments') continue;
      if (!NAME.test(name) || !entrySelector(name) || !oneLine(value)) return undefined;
      selectors.add(`tools[].${name}`);
    }
    for (const name of Object.keys(args)) if (argumentSelector(name)) selectors.add(name);
  }
  return selectors;
}

export function sendsStoredDraft(toolName: string, input: string): boolean {
  if (toolName !== COMPOSIO_EXECUTE_TOOL) return false;
  const tools = parse(input)?.['tools'];
  return (
    !Array.isArray(tools) ||
    tools.some((tool: unknown) => String(record(tool)?.['tool_slug']).toUpperCase() === DRAFT_SEND)
  );
}

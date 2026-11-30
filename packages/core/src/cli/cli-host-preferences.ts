import { CliLiveError } from './cli-live-error.js';
import { asObject } from '../kernel/method-utils.js';

type Rpc = (method: string, payload: Record<string, unknown>) => Promise<unknown>;

export const HOST_PREFERENCE_COMMANDS = [
  {
    command: 'host-preferences',
    description: 'read the Host preferences you may change, with their revision',
  },
  {
    command: 'host-preferences-set',
    description:
      'change Host preferences in one write (--auto-accept-invites, --bot-hop-limit; Owner: --assignment-limit, --developer-mode, --show-bot-sessions, --show-review-sessions)',
  },
] as const;

type Command = (typeof HOST_PREFERENCE_COMMANDS)[number]['command'];

const FLAGS = {
  'auto-accept-invites': ['autoAcceptGroupInvites', 'switch'],
  'bot-hop-limit': ['botHopLimit', 'number'],
  'assignment-limit': ['assignmentConcurrencyLimit', 'number'],
  'developer-mode': ['developerMode', 'switch'],
  'show-bot-sessions': ['showBotSessions', 'switch'],
  'show-review-sessions': ['showApprovalReviewSessions', 'switch'],
} as const;

export type HostPreferenceValues = Partial<
  Record<keyof typeof FLAGS | 'expected-revision', string>
>;

export function isHostPreferenceCommand(command: string): command is Command {
  return HOST_PREFERENCE_COMMANDS.some((entry) => entry.command === command);
}

function usage(message: string): never {
  throw new CliLiveError('usage', message);
}

function wholeNumber(flag: string, text: string): number {
  if (!/^\d{1,9}$/u.test(text)) usage(`--${flag} needs a whole number.`);
  return Number(text);
}

export async function runHostPreferenceCommand(
  command: Command,
  rest: string[],
  values: HostPreferenceValues,
  connect: () => Promise<Rpc>,
): Promise<unknown> {
  if (rest.length !== 0) usage(`${command} takes no positional arguments.`);
  const patch: Record<string, boolean | number> = {};
  for (const flag of Object.keys(FLAGS) as (keyof typeof FLAGS)[]) {
    const text = values[flag];
    if (text === undefined) continue;
    const [field, kind] = FLAGS[flag];
    if (kind === 'number') patch[field] = wholeNumber(flag, text);
    else if (text === 'on' || text === 'off') patch[field] = text === 'on';
    else usage(`--${flag} needs on or off.`);
  }
  const reviewed = values['expected-revision'];
  if (command === 'host-preferences') {
    if (Object.keys(patch).length > 0 || reviewed !== undefined)
      usage('host-preferences only reads; use host-preferences-set to change.');
    return (await connect())('hostPreferences', {});
  }
  if (Object.keys(patch).length === 0) usage('host-preferences-set changes nothing.');
  const expected = reviewed === undefined ? undefined : wholeNumber('expected-revision', reviewed);
  const rpc = await connect();
  let expectedRevision: unknown = expected;
  if (expectedRevision === undefined) {
    expectedRevision = asObject(await rpc('hostPreferences', {}))['revision'];
  }
  return rpc('hostPreferencesSet', { input: { expectedRevision, patch } });
}

import { CliLiveError } from './cli-live-error.js';

const DOMAINS = {
  preferences: 'theme, locale, the Device Notification Preference and display preferences',
  layout: 'global layout, gap, members panel and one Channel workspace layout',
  shortcuts: 'navigation shortcut bindings',
  companions: 'Companion speech sound and retention per Companion',
  'dm-actions': 'visibility of Bot posts and Memory actions from elsewhere, keyed by Bot slug',
} as const;
type Domain = keyof typeof DOMAINS;

const PATCHES: Record<Domain, string> = {
  preferences:
    'any of {"locale":"<locale.available id>","notifications":{"enabled":true|false},"display":{...any field client-preferences-get lists under display}}; theme is written by appearance-set {"preference":"system|light|dark"}',
  layout:
    'any of {"global":{...},"rail":{...}} with keys from client-layout-get (global.column.heights sets panel ids to 120-4000 px or null), {"gap":0-16}, {"members":{"open":true|false,"ratio":0.2-0.6}}, plus {"channel":{"id":"<channel id>","open":true|false,"direction":"left|right|above|below","ratio":0.2-0.8}}; a Channel with splitSaved takes one of "move":{"panel","target","direction"}, "resize":{"path":"<0/1 steps>","ratio":0.2-0.8}, "split":<tree> or "split":null instead of direction/ratio',
  companions: 'one or both of {"speechSound":true|false,"retention":1-100}',
  'dm-actions': '{"botSlug":"<bot slug>","kind":"posts|memory","visible":true|false}',
  shortcuts:
    'one action: {"action":"<id>","binding":{"code":"KeyJ","mod":false,"alt":true,"shift":false}}, {"action":"<id>","binding":null} or {"action":"<id>","reset":true}',
};

export const CLIENT_SETTINGS_COMMANDS = [
  {
    command: 'client-layout-reset',
    description:
      'reset the selected Client layout in its current mode with --client-id, --expected-revision from client-layout-get and --confirm',
  },
  ...(Object.keys(DOMAINS) as Domain[]).flatMap((domain) => [
    {
      command: `client-${domain}-get` as const,
      description: `read ${DOMAINS[domain]} and their revision from an explicit --client-id`,
    },
    {
      command: `client-${domain}-set` as const,
      description: `write ${domain === 'preferences' ? 'locale, the Device Notification Preference and display preferences' : DOMAINS[domain]} to an explicit --client-id with --expected-revision; --patch-stdin takes ${PATCHES[domain]}`,
    },
  ]),
];

const domainOf = (
  command: string,
): { domain: Domain | 'layout-reset'; write: boolean } | undefined => {
  if (command === 'client-layout-reset') return { domain: 'layout-reset', write: true };
  const match = /^client-(preferences|layout|shortcuts|companions|dm-actions)-(get|set)$/u.exec(
    command,
  );
  return match ? { domain: match[1] as Domain, write: match[2] === 'set' } : undefined;
};

export const isClientSettingsCommand = (command: string): boolean =>
  domainOf(command) !== undefined;

const UNKNOWN_AFTER = [
  'host-unreachable',
  'host-protocol-error',
  'appearance-client-timeout',
  'appearance-client-stale',
  'appearance-request-stale',
];

export async function runClientSettings(
  command: string,
  rest: string[],
  values: {
    'client-id'?: string;
    confirm?: boolean;
    'patch-stdin'?: boolean;
    'expected-revision'?: string;
  },
  io: { readStdin?: () => Promise<string> },
  connect: () => Promise<{
    http(path: string, body?: Record<string, unknown>): Promise<{ bytes: Uint8Array }>;
  }>,
  expiresAt: number,
) {
  const target = domainOf(command);
  if (!target || rest.length || !values['client-id'])
    throw new CliLiveError('usage', 'Select exactly one --client-id from appearance-clients.');
  const reset = target.domain === 'layout-reset';
  const domain = target.domain === 'layout-reset' ? 'layout' : target.domain;
  if (reset && (!values.confirm || !values['expected-revision'] || values['patch-stdin']))
    throw new CliLiveError(
      'usage',
      'client-layout-reset needs --confirm and --expected-revision from client-layout-get.',
    );
  if (
    !reset &&
    (target.write !== !!values['patch-stdin'] || target.write !== !!values['expected-revision'])
  )
    throw new CliLiveError(
      'usage',
      target.write
        ? `${command} needs --expected-revision from client-${domain}-get and --patch-stdin with ${PATCHES[domain]}.`
        : `${command} is read-only; use client-${domain}-set to write.`,
    );
  const check = () => {
    if (!Number.isFinite(expiresAt) || Date.now() >= expiresAt)
      throw new CliLiveError('appearance-request-stale', 'The Client request deadline has passed.');
  };
  check();
  let patch: unknown = reset ? {} : undefined;
  if (target.write && !reset) {
    try {
      patch = JSON.parse((await io.readStdin?.()) ?? '');
    } catch {
      throw new CliLiveError('invalid-input', `Invalid JSON on stdin; send ${PATCHES[domain]}.`);
    }
    if (typeof patch !== 'object' || patch === null || Array.isArray(patch))
      throw new CliLiveError('invalid-input', `The patch must be ${PATCHES[domain]}.`);
  }
  check();
  const host = await connect();
  check();
  try {
    const result = await host.http('/api/botharness/appearance-control', {
      action: 'request',
      clientId: values['client-id'],
      expiresAt,
      settings: { domain: target.domain, ...(target.write ? { patch } : {}) },
      ...(target.write ? { expectedRevision: values['expected-revision'] } : {}),
    });
    return JSON.parse(new TextDecoder().decode(result.bytes)) as unknown;
  } catch (error) {
    if (target.write && (!(error instanceof CliLiveError) || UNKNOWN_AFTER.includes(error.code)))
      throw new CliLiveError(
        'client-settings-outcome-unknown',
        `The write result is unknown. Run client-${domain}-get on the same Client before retrying; disconnecting does not cancel a delivered command before its deadline.`,
      );
    throw error;
  }
}

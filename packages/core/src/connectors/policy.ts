import { createHash } from 'node:crypto';

import { COMPOSIO_EXECUTE_TOOL, composioBatchSlugs } from '../kernel/composio-tool-effects.js';
import {
  COMPOSIO_READS,
  COMPOSIO_READ_SERVICES,
  composioRead,
  composioWriteArgument,
} from './composio-reads.js';
import type { ConnectorAccess } from './store.js';

export const CONNECTOR_TOOLS: ReadonlySet<string> = new Set([
  'connector_catalog',
  'connector_request',
]);
export const CONNECTOR_MCP_SERVER = 'composio';
export const CONNECTOR_TOOL_PREFIX = `mcp__${CONNECTOR_MCP_SERVER}__`;
export const REMOTE_MCP_SERVER_PREFIX = 'app_';
export const REMOTE_MCP_TOOL_PREFIX = `mcp__${REMOTE_MCP_SERVER_PREFIX}`;

export function remoteMcpServerName(accountId: string, service: string): string {
  const suffix = createHash('sha256').update(accountId).digest('hex').slice(0, 6);
  const base = `${REMOTE_MCP_SERVER_PREFIX}${service.replace(/^mcp_/, '')}`.slice(0, 21);
  return `${base}_${suffix}`;
}

export function remoteMcpServerNames(
  connectors: ReadonlyArray<{ accountId: string; provider: string; service: string }>,
): Map<string, string> {
  const names = new Map<string, string>();
  for (const connector of connectors)
    if (connector.provider === 'mcp')
      names.set(connector.accountId, remoteMcpServerName(connector.accountId, connector.service));
  return names;
}

export const LEGACY_READ_REFUSAL =
  'This App connection was signed in before Tobs recorded the access its service granted, and this Bot has Read only; ask the Owner to sign it in again in Settings › App connections before using it.';

export const STALE_SIGN_IN_REFUSAL =
  'This App connection changed since its tools were loaded; try again in a moment.';

export function remoteMcpToolDenial(
  name: string,
  servers: ReadonlyMap<string, string | undefined>,
): string | undefined {
  if (!name.startsWith(REMOTE_MCP_TOOL_PREFIX)) return undefined;
  for (const [serverName, refusal] of servers)
    if (name.startsWith(`mcp__${serverName}__`)) return refusal;
  return 'No App connection with this tool is granted to this Bot any more; ask the Owner to grant one in the Bot settings.';
}

const DISCOVERY = new Set(['COMPOSIO_SEARCH_TOOLS', 'COMPOSIO_GET_TOOL_SCHEMAS']);

export function serviceFor(slug: string, services: readonly string[]): string | undefined {
  let match: string | undefined;
  for (const service of services)
    if (
      slug.startsWith(service.toUpperCase() + '_') &&
      (match === undefined || service.length > match.length)
    )
      match = service;
  return match;
}

interface NamedCall {
  slug: string;
  entry: unknown;
  input: unknown;
}

export function composioBatchCalls(args: unknown): NamedCall[] | undefined {
  const slugs = composioBatchSlugs(args);
  if (slugs === undefined || typeof args !== 'object' || args === null) return undefined;
  const tools: unknown[] = 'tools' in args && Array.isArray(args.tools) ? args.tools : [];
  return slugs.map((slug, index) => {
    const entry = tools[index];
    const input =
      typeof entry === 'object' && entry !== null && 'arguments' in entry
        ? entry.arguments
        : undefined;
    return { slug, entry, input };
  });
}

function namedCalls(name: string, args: unknown): NamedCall[] | undefined {
  if (name === COMPOSIO_EXECUTE_TOOL) return composioBatchCalls(args);
  const slug = name.slice(CONNECTOR_TOOL_PREFIX.length);
  return slug.startsWith('COMPOSIO_') ? undefined : [{ slug, entry: undefined, input: args }];
}

const CHOOSE_WRITE = 'Tell the user; do not request Write access unless the user chooses it.';

function writeDenial(slug: string, input: unknown, service: string, shown: string): string {
  if (!COMPOSIO_READ_SERVICES.has(service))
    return `${slug} cannot run: ${noReviewedReads(service)}`;
  const argument = COMPOSIO_READS.has(slug) ? composioWriteArgument(slug, input) : undefined;
  const because =
    argument === undefined
      ? ''
      : ` with its argument ${JSON.stringify(argument.slice(0, ENTRY_KEY_SHOWN))}`;
  return `${slug} counts as a write${because}, and ${shown} is read-only for this Bot. ${CHOOSE_WRITE}`;
}

export function noReviewedReads(app: string): string {
  return `Tobs has no reviewed reads for ${app}, so Read access runs nothing there and with Write access each action needs approval, a saved Always allow or the Bot’s Approval Template. ${CHOOSE_WRITE}`;
}

export function composioWriteInput(
  name: string,
  args: unknown,
  access: Readonly<Record<string, ConnectorAccess>>,
): unknown {
  const raw = name.slice(CONNECTOR_TOOL_PREFIX.length);
  const services = Object.keys(access);
  const writes = namedCalls(name, args)?.some(
    ({ slug, input }) => serviceFor(slug, services) !== undefined && !composioRead(slug, input),
  );
  if (!writes) return undefined;
  return name === COMPOSIO_EXECUTE_TOOL ? args : { tools: [{ tool_slug: raw, arguments: args }] };
}

export interface ComposioAccount {
  accountId: string;
  service: string;
  label: string;
  externalId?: string | undefined;
  identity?: string | undefined;
  access?: ConnectorAccess;
}

const SELECTOR_KEY = /^(?:connected)?accounts?(?:ids?|alias(?:es)?)?$/u;
const ARGUMENT_SELECTOR_KEY = /^(?:account|connectedaccount(?:id)?)$/u;

const ENTRY_KEYS: ReadonlySet<string> = new Set(['tool_slug', 'arguments']);
const ENTRY_KEY_SHOWN = 60;

function selectorKey(name: string, pattern: RegExp): boolean {
  return pattern.test(name.toLowerCase().replace(/[^a-z]/gu, ''));
}

export function argumentSelector(name: string): boolean {
  return selectorKey(name, ARGUMENT_SELECTOR_KEY);
}

export function entrySelector(name: string): boolean {
  return selectorKey(name, SELECTOR_KEY);
}

function selections(value: unknown, pattern: RegExp): unknown[] {
  return typeof value !== 'object' || value === null || Array.isArray(value)
    ? []
    : Object.entries(value).flatMap(([name, selection]) =>
        selectorKey(name, pattern) ? [selection] : [],
      );
}

function batchEntryDenial(args: unknown): string | undefined {
  if (typeof args !== 'object' || args === null || !('tools' in args)) return undefined;
  const tools: unknown[] = Array.isArray(args.tools) ? args.tools : [];
  const unknown = tools
    .flatMap((entry) => (typeof entry === 'object' && entry !== null ? Object.keys(entry) : []))
    .find((key) => !ENTRY_KEYS.has(key) && !selectorKey(key, SELECTOR_KEY));
  return unknown === undefined
    ? undefined
    : `A tools entry has the unknown key ${JSON.stringify(unknown.slice(0, ENTRY_KEY_SHOWN))}; use only tool_slug, arguments and account, and put the tool's own fields in arguments.`;
}

export function composioEntryAccount<Account extends ComposioAccount>(
  call: { batch: unknown; entry: unknown; input: unknown },
  service: string | undefined,
  accounts: readonly Account[],
): Account | undefined {
  const eligible = accounts.filter((account) => account.service === service);
  const selectors = [
    ...selections(call.batch, SELECTOR_KEY),
    ...selections(call.entry, SELECTOR_KEY),
    ...selections(call.input, ARGUMENT_SELECTOR_KEY),
  ];
  const named =
    selectors.length === 0
      ? [eligible]
      : selectors.map((selector) =>
          selector === null || selector === ''
            ? eligible
            : eligible.filter(
                ({ externalId, label }) => selector === externalId || selector === label,
              ),
        );
  const [account] = named[0] ?? [];
  return named.every((match) => match.length === 1 && match[0] === account) ? account : undefined;
}

export function composioCallAccounts(
  name: string,
  args: unknown,
  accounts: readonly ComposioAccount[],
): ReadonlySet<string> {
  const raw = name.slice(CONNECTOR_TOOL_PREFIX.length);
  if (DISCOVERY.has(raw)) return new Set();
  const batch = name === COMPOSIO_EXECUTE_TOOL ? args : undefined;
  const calls = batch === undefined ? namedCalls(name, args) : composioBatchCalls(batch);
  if (calls === undefined) throw new Error('COMPOSIO_MULTI_EXECUTE_TOOL needs a tools list.');
  const entryDenial = batch === undefined ? undefined : batchEntryDenial(batch);
  if (entryDenial !== undefined) throw new Error(entryDenial);
  const services = [...new Set(accounts.map((account) => account.service))];
  return new Set(
    calls.map(({ slug, entry, input }) => {
      const service = serviceFor(slug, services);
      const account = composioEntryAccount({ batch, entry, input }, service, accounts);
      if (service === undefined || account === undefined)
        throw new Error(`Select a single granted App connection account for ${slug}.`);
      if (account.access === 'read' && !composioRead(slug, input))
        throw new Error(writeDenial(slug, input, service, account.label));
      return account.accountId;
    }),
  );
}

export function connectorToolDenial(
  name: string,
  args: unknown,
  access: Readonly<Record<string, ConnectorAccess>>,
): string | undefined {
  if (!name.startsWith(CONNECTOR_TOOL_PREFIX)) return undefined;
  const raw = name.slice(CONNECTOR_TOOL_PREFIX.length);
  const services = Object.keys(access);
  if (services.length === 0)
    return 'No App connection is granted to this Bot any more; ask the Owner to grant one in the Bot settings.';
  if (DISCOVERY.has(raw)) return undefined;
  const calls = namedCalls(name, args);
  if (calls === undefined)
    return name === COMPOSIO_EXECUTE_TOOL
      ? 'COMPOSIO_MULTI_EXECUTE_TOOL needs a tools list in which every entry names a tool_slug.'
      : `${raw} is not available to Bots; use COMPOSIO_SEARCH_TOOLS and COMPOSIO_MULTI_EXECUTE_TOOL.`;
  const entryDenial = name === COMPOSIO_EXECUTE_TOOL ? batchEntryDenial(args) : undefined;
  if (entryDenial !== undefined) return entryDenial;
  for (const { slug, input } of calls) {
    const service = serviceFor(slug, services);
    if (service === undefined)
      return `${slug} belongs to an App connection this Bot was not granted; ask the Owner to grant it in the Bot settings.`;
    if (access[service] === 'read' && !composioRead(slug, input))
      return writeDenial(slug, input, service, service);
  }
  return undefined;
}

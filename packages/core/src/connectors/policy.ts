import { createHash } from 'node:crypto';

import { COMPOSIO_EXECUTE_TOOL, composioBatchSlugs } from '../kernel/composio-tool-effects.js';
import { COMPOSIO_READS } from './composio-reads.js';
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

export function readOnlyTool(slug: string): boolean {
  return COMPOSIO_READS.has(slug);
}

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

export function composioWriteInput(
  name: string,
  args: unknown,
  access: Readonly<Record<string, ConnectorAccess>>,
): unknown {
  const raw = name.slice(CONNECTOR_TOOL_PREFIX.length);
  const names =
    name === COMPOSIO_EXECUTE_TOOL
      ? composioBatchSlugs(args)
      : raw.startsWith('COMPOSIO_')
        ? []
        : [raw];
  const services = Object.keys(access);
  const writes = names?.some((slug) => {
    const service = serviceFor(slug, services);
    return service !== undefined && !readOnlyTool(slug);
  });
  if (!writes) return undefined;
  return name === COMPOSIO_EXECUTE_TOOL ? args : { tools: [{ tool_slug: raw, arguments: args }] };
}

export interface ComposioAccount {
  accountId: string;
  service: string;
  label: string;
  externalId?: string | undefined;
  access?: ConnectorAccess;
}

const SELECTOR_KEY = /^(?:connected)?accounts?(?:ids?|alias(?:es)?)?$/u;
const ARGUMENT_SELECTOR_KEY = /^(?:account|connectedaccount(?:id)?)$/u;

const ENTRY_KEYS: ReadonlySet<string> = new Set(['tool_slug', 'arguments']);
const ENTRY_KEY_SHOWN = 60;

function selectorKey(name: string, pattern: RegExp): boolean {
  return pattern.test(name.toLowerCase().replace(/[^a-z]/gu, ''));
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
  const calls =
    name === COMPOSIO_EXECUTE_TOOL
      ? composioCalls(args)
      : [{ slug: raw, batch: undefined, entry: undefined, input: args }];
  const services = [...new Set(accounts.map((account) => account.service))];
  return new Set(
    calls.map(({ slug, ...call }) => {
      const service = serviceFor(slug, services);
      const account = composioEntryAccount(call, service, accounts);
      if (service === undefined || account === undefined)
        throw new Error(`Select a single granted App connection account for ${slug}.`);
      if (account.access === 'read' && !readOnlyTool(slug))
        throw new Error(
          `${slug} counts as a write, and ${account.label} is read-only for this Bot; ask the Owner for write access before trying again.`,
        );
      return account.accountId;
    }),
  );
}

function composioCalls(
  args: unknown,
): { slug: string; batch: unknown; entry: unknown; input: unknown }[] {
  const slugs = composioBatchSlugs(args);
  if (
    slugs === undefined ||
    typeof args !== 'object' ||
    args === null ||
    !('tools' in args) ||
    !Array.isArray(args.tools)
  )
    throw new Error('COMPOSIO_MULTI_EXECUTE_TOOL needs a tools list.');
  const denial = batchEntryDenial(args);
  if (denial !== undefined) throw new Error(denial);
  const { tools } = args;
  return slugs.map((slug, index) => {
    const entry: unknown = tools[index];
    const input =
      typeof entry === 'object' && entry !== null && 'arguments' in entry
        ? entry.arguments
        : undefined;
    return { slug, batch: args, entry, input };
  });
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
  const names =
    name === COMPOSIO_EXECUTE_TOOL
      ? composioBatchSlugs(args)
      : raw.startsWith('COMPOSIO_')
        ? undefined
        : [raw];
  if (names === undefined)
    return name === COMPOSIO_EXECUTE_TOOL
      ? 'COMPOSIO_MULTI_EXECUTE_TOOL needs a tools list in which every entry names a tool_slug.'
      : `${raw} is not available to Bots; use COMPOSIO_SEARCH_TOOLS and COMPOSIO_MULTI_EXECUTE_TOOL.`;
  const entryDenial = name === COMPOSIO_EXECUTE_TOOL ? batchEntryDenial(args) : undefined;
  if (entryDenial !== undefined) return entryDenial;
  for (const slug of names) {
    const service = serviceFor(slug, services);
    if (service === undefined)
      return `${slug} belongs to an App connection this Bot was not granted; ask the Owner to grant it in the Bot settings.`;
    if (access[service] === 'read' && !readOnlyTool(slug))
      return `${slug} counts as a write, and ${service} is read-only for this Bot; ask the Owner for write access before trying again.`;
  }
  return undefined;
}

import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Context } from '@deepseek-ai/cordis';
import type { Agent } from '@deepseek-ai/dsh-agent';
import * as mcpClient from '@deepseek-ai/dsh-mcp-client';
import { defineTool, type ToolExecution } from '@deepseek-ai/dsh-tools';

import { composioActionSummary } from '../../connectors/action-summary.js';
import { composioRuleActions } from '../../connectors/rule-actions.js';
import { CONNECTOR_CATALOG, matchesCatalog } from '../../connectors/catalog.js';
import { COMPOSIO_READ_SERVICES } from '../../connectors/composio-reads.js';
import {
  GOOGLE_SERVICE,
  GOOGLE_STATE_PREFIX,
  googleRedirectUri,
} from '../../connectors/google-oauth.js';
import {
  CONNECTOR_MCP_SERVER,
  CONNECTOR_TOOL_PREFIX,
  LEGACY_READ_REFUSAL,
  STALE_SIGN_IN_REFUSAL,
  REMOTE_MCP_TOOL_PREFIX,
  connectorToolDenial,
  composioCallAccounts,
  composioWriteInput,
  noReviewedReads,
  remoteMcpServerName,
  remoteMcpServerNames,
  remoteMcpToolDenial,
} from '../../connectors/policy.js';
import { FEATURED_MCP_SERVERS } from '../../connectors/remote.js';
import {
  ConnectorError,
  type ConnectorApp,
  type ConnectorService,
  type ConnectorSessionScope,
} from '../../connectors/service.js';
import type { ConnectorAccess } from '../../connectors/store.js';
import { COMPOSIO_EXECUTE_TOOL } from '../../kernel/composio-tool-effects.js';
import type { BotHarnessCore } from '../../plugin-types.js';
import type { ChannelToolApproval } from '../../workspaces/tool-approval.js';
import { googleToolNames, mountGoogleTools } from './google-tools.js';
import { IM_CONFIGURATION, imCatalogFor, matchingImPlatforms } from './im-catalog.js';
import { imConnectTool, type ImConnectRuntime } from './im-connect-tool.js';

type Fiber = ReturnType<Context['plugin']>;

const CATALOG_LIMIT = 15;

const catalogDescription =
  'Search messaging (QQ, WeChat/微信, Feishu/飞书, Lark, Discord, Slack), App connections (Google Workspace, Composio), and remote MCP. Use the user’s words, including 接群 or IM. Call this before saying you cannot do something in an outside app, and always call it first for a request to connect a messaging account or group. External messaging is account configuration: use the existing form and never write code, inspect protocols or request secrets in chat. For an explicit setup request follow the matching result’s next step.';
const catalogParameters = {
  query: {
    type: 'string',
    description: 'Words from the request, such as "接群", "飞书", "email" or "日历".',
  },
} as const;
export const connectorCatalogDirectTool = {
  name: 'connector_catalog',
  description: catalogDescription,
  inputSchema: catalogParameters,
};

interface RemoteMount {
  accountId: string;
  signature: string;
  revision: number | undefined;
  fiber: Fiber;
}

interface Mounted {
  botSlug: string;
  agentCtx: Context;
  scope: ConnectorSessionScope;
  composioScope: string | undefined;
  signature: string | undefined;
  fiber: Fiber | undefined;
  mountFailures: number;
  failedSignature: string | undefined;
  blocked: string | undefined;
  remote: Map<string, RemoteMount>;
  queue: Promise<void>;
  disposed: boolean;
  retry: ReturnType<typeof setTimeout> | undefined;
  renew: ReturnType<typeof setTimeout> | undefined;
}

const SESSION_RETRY_MS = 30_000;
const MOUNT_RETRY_MS = 5_000;
const MOUNT_RETRY_MAX_MS = 300_000;
const MOUNT_RETRIES = 8;
const RENEW_EARLY_MS = 60_000;
const LOOKUP_RETRY_MS = 30_000;
export const CONNECTOR_CALLBACK_PATH = '/botharness/connectors/oauth/callback';
export const CONNECTOR_DEVICE_CALLBACK_PATH = '/botharness-device/connectors/oauth/callback';

export function connectorCallback(publicOrigins: () => Promise<string[]> = async () => []) {
  let origin: (() => string) | undefined;
  return {
    async url(): Promise<string | undefined> {
      if (origin === undefined) return undefined;
      const [reachable] = await publicOrigins().catch(() => []);
      return reachable === undefined
        ? `${origin()}${CONNECTOR_CALLBACK_PATH}`
        : `${reachable}${CONNECTOR_DEVICE_CALLBACK_PATH}`;
    },
    googleUrl(): string | undefined {
      try {
        return googleRedirectUri(origin?.(), CONNECTOR_CALLBACK_PATH);
      } catch {
        return undefined;
      }
    },
    attach(next: (() => string) | undefined) {
      origin = next;
    },
  };
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

function callbackPage(title: string, detail: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title><style>body{font:16px/1.5 system-ui,sans-serif;margin:0;display:grid;place-items:center;min-height:100vh;background:#f6f6f7;color:#18181b}@media (prefers-color-scheme:dark){body{background:#18181b;color:#f4f4f5}}main{max-width:28rem;padding:2rem;text-align:center}</style></head><body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(detail)}</p></main></body></html>`;
}

interface CallbackWebServer {
  getOrigin(): string;
  register(route: {
    kind: 'exact' | 'prefix';
    path: string;
    handler: (request: IncomingMessage, response: ServerResponse) => void | Promise<void>;
  }): () => void;
}

function callbackWebServer(value: unknown): value is CallbackWebServer {
  const web = value as Partial<CallbackWebServer> | null | undefined;
  return typeof web?.getOrigin === 'function' && typeof web.register === 'function';
}

function mountCallback(
  ctx: Context,
  service: ConnectorService,
  callback: ReturnType<typeof connectorCallback>,
): void {
  ctx.inject(['webServer'], (webCtx) => {
    const web: unknown = webCtx.get('webServer');
    if (!callbackWebServer(web)) {
      webCtx.logger.warn('connectors phase=callback-unavailable');
      return;
    }
    webCtx.effect(() => {
      callback.attach(() => web.getOrigin());
      const handler = async (request: IncomingMessage, response: ServerResponse) => {
        const params = new URL(request.url ?? '/', 'http://callback').searchParams;
        let status = 200;
        let page: string;
        try {
          const google = params.get('state')?.startsWith(GOOGLE_STATE_PREFIX) === true;
          if (
            google &&
            (new URL(request.url ?? '/', 'http://callback').pathname !== CONNECTOR_CALLBACK_PATH ||
              callback.googleUrl() === undefined)
          )
            throw new ConnectorError('invalid', 'Finish Google sign-in in a browser on the Host.');
          const account = google
            ? await service.google.finish(params)
            : await service.remote.finish(params);
          page = callbackPage(
            `${account.label} is connected`,
            'You can close this tab and go back to Tobs.',
          );
        } catch (error) {
          status = 400;
          page = callbackPage(
            'Sign-in did not finish',
            error instanceof ConnectorError ? error.message : 'Try connecting the app again.',
          );
        }
        response.writeHead(status, {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'referrer-policy': 'no-referrer',
          'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
        });
        response.end(page);
      };
      const offs = [
        web.register({ kind: 'exact', path: CONNECTOR_CALLBACK_PATH, handler }),
        web.register({ kind: 'exact', path: CONNECTOR_DEVICE_CALLBACK_PATH, handler }),
      ];
      return () => {
        for (const off of offs) off();
        callback.attach(undefined);
      };
    }, 'botharness: App connection sign-in callback');
  });
}

function remoteSignature(connection: { url: string; headers: Record<string, string> }): string {
  return createHash('sha256')
    .update(JSON.stringify([connection.url, connection.headers]))
    .digest('hex');
}

export function connectorAccessMap(
  service: Pick<ConnectorService, 'forBot'>,
  botSlug: string,
  scope?: ConnectorSessionScope,
): Record<string, ConnectorAccess> {
  const access: Record<string, ConnectorAccess> = {};
  for (const connector of service.forBot(botSlug, scope)) {
    if (connector.status !== 'active' || connector.provider !== 'composio') continue;
    access[connector.service] = access[connector.service] === 'read' ? 'read' : connector.access;
  }
  return access;
}

export function composioAuthorizationScope(
  service: ConnectorService,
  botSlug: string,
  scope: ConnectorSessionScope,
): string {
  return JSON.stringify(
    service
      .forBot(botSlug, scope)
      .filter((account) => account.provider === 'composio' && account.status === 'active')
      .map(({ accountId, access }) => [accountId, access, service.account(accountId)?.revision]),
  );
}

type ComposioApproval = Pick<ChannelToolApproval, 'ask' | 'track' | 'executionGuard'>;

export async function runComposioInvocation<T>({
  service,
  botSlug,
  scope,
  execution,
  approve,
  authorize,
  dispatch,
}: {
  service: ConnectorService;
  botSlug: string;
  scope: ConnectorSessionScope;
  execution: ToolExecution;
  approve: ComposioApproval | undefined;
  authorize: () => Record<string, ConnectorAccess>;
  dispatch: (claim: () => (() => void) | undefined) => Promise<T>;
}): Promise<T> {
  const { name, agent, arguments: args, callId, signal } = execution;
  const access = authorize();
  const composioAccounts = () =>
    service
      .forBot(botSlug, scope)
      .filter((account) => account.provider === 'composio' && account.status === 'active')
      .map((account) => ({
        ...account,
        externalId: service.account(account.accountId)?.externalId,
      }));
  const callAccounts = () => composioCallAccounts(name, args, composioAccounts());
  callAccounts();
  const dispatchOnce = (checkApproval?: () => void) =>
    dispatch(() => {
      authorize();
      checkApproval?.();
      return service.consumeOnce(botSlug, scope.sessionId, callAccounts());
    });
  const input = composioWriteInput(name, args, access);
  if (input === undefined) return dispatchOnce();
  if (approve === undefined || agent === undefined)
    throw new Error('Human Tool Approval is unavailable.');
  const tracked = { ...execution, name: COMPOSIO_EXECUTE_TOOL, arguments: input };
  const untrack = approve.track(tracked, 'web-only', false, undefined, undefined, {
    authorizationScope: () => composioAuthorizationScope(service, botSlug, scope),
    connectorActions: (approved) =>
      composioRuleActions(approved, {
        services: Object.keys(connectorAccessMap(service, botSlug, scope)),
        accounts: composioAccounts(),
        appName: (app) => service.appName(app),
        authority: (accountId) => service.ruleAuthority(botSlug, accountId),
      }),
    connectorAction: (approved) =>
      composioActionSummary(approved, {
        services: Object.keys(access),
        appName: (name) => service.appName(name),
        accounts: composioAccounts(),
      }),
  });
  if (untrack === undefined) throw new Error('Human Tool Approval is unavailable.');
  try {
    const outcome = await approve.ask({ agent, toolName: tracked.name, callId, signal });
    if (outcome !== 'allowed-once')
      throw new Error(`Human Tool Approval was ${outcome ?? 'unavailable'}.`);
    signal.throwIfAborted();
    const guard = approve.executionGuard(agent, callId);
    return await dispatchOnce(() => {
      if (guard?.(tracked.name, input) !== true)
        throw new Error('Tool Approval changed before execution.');
    });
  } finally {
    untrack();
  }
}

export function connectorCatalogFor(
  service: Pick<ConnectorService, 'forBot' | 'available' | 'appName' | 'googleForBot'>,
  botSlug: string,
  configured: boolean,
  query?: string,
  apps?: readonly ConnectorApp[],
  scope?: ConnectorSessionScope,
) {
  const granted = service.forBot(botSlug, scope);
  const grantedIds = new Set(granted.map((connector) => connector.accountId));
  const google = new Map(
    service
      .googleForBot(botSlug, scope)
      .map((connector) => [connector.accountId, googleToolNames(connector.access)]),
  );
  const available = service.available();
  const requestable = available.filter(
    (account) => !grantedIds.has(account.accountId) && account.status === 'active',
  );
  const googleApp = {
    service: GOOGLE_SERVICE,
    name: 'Google Workspace',
    summary: 'Read or use Gmail, Calendar and Contacts',
    keywords: ['gmail', 'calendar', 'email', 'google workspace', '邮箱', '日历', '谷歌'],
  };
  const catalog = [
    ...(matchesCatalog(googleApp, query) ? [googleApp] : []),
    ...(apps ?? CONNECTOR_CATALOG.filter((entry) => matchesCatalog(entry, query))),
  ].slice(0, CATALOG_LIMIT);
  const usable = granted.some(
    (connector) => connector.status === 'active' && connector.provider === 'composio',
  );
  const servers = remoteMcpServerNames(
    granted.filter((connector) => connector.status === 'active'),
  );
  const remote = [...servers.values()].map((name) => `mcp__${name}__*`);
  const mcp = FEATURED_MCP_SERVERS.filter((server) =>
    [server.name, server.summary, ...server.keywords].some(
      (word) =>
        query === undefined ||
        query.trim() === '' ||
        /^(?:remote )?mcp(?: servers?)?$/iu.test(query.trim()) ||
        query.toLowerCase().includes(word.toLowerCase()) ||
        word.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  ).slice(0, 5);
  const unreviewed = [
    ...new Set(
      [...granted, ...requestable].flatMap(({ provider, service: app }) =>
        provider === 'composio' && !COMPOSIO_READ_SERVICES.has(app) ? [service.appName(app)] : [],
      ),
    ),
  ];
  const steps = [
    ...(usable
      ? [
          `Use ${CONNECTOR_TOOL_PREFIX}COMPOSIO_SEARCH_TOOLS to find a tool, ${CONNECTOR_TOOL_PREFIX}COMPOSIO_GET_TOOL_SCHEMAS for its arguments, then ${CONNECTOR_TOOL_PREFIX}COMPOSIO_MULTI_EXECUTE_TOOL to run it.`,
        ]
      : []),
    ...(remote.length > 0 ? [`Use the MCP tools named ${remote.join(', ')}.`] : []),
    ...(google.size > 0 ? ['Use the Google Workspace tools listed for the account.'] : []),
  ];
  const connection = (service: string) => {
    const ready = granted.some(
      (account) => account.service === service && account.status === 'active',
    );
    const request = requestable.find((account) => account.service === service);
    return {
      connected: ready || request !== undefined,
      next: ready
        ? 'Already connected to this Bot.'
        : request
          ? 'Request access with connector_request using the listed account_id.'
          : 'Use connector_request with this service to show the Owner a card to connect an account.',
      ...(request === undefined ? {} : { account_id: request.accountId }),
    };
  };
  return {
    configured,
    granted: granted.map((connector) => ({
      account_id: connector.accountId,
      service: connector.service,
      name: service.appName(connector.service),
      label: connector.label,
      ...(connector.identity === undefined ? {} : { identity: connector.identity }),
      status: connector.status,
      access: connector.access,
      ...(servers.has(connector.accountId)
        ? { tools: `mcp__${servers.get(connector.accountId)}__*` }
        : {}),
      ...(google.has(connector.accountId) ? { tools: google.get(connector.accountId) } : {}),
    })),
    requestable: requestable.map((account) => ({
      account_id: account.accountId,
      service: account.service,
      name: service.appName(account.service),
      label: account.label,
    })),
    catalog: catalog.map((entry) => ({
      kind: 'app',
      service: entry.service,
      name: entry.name,
      summary:
        entry.service === GOOGLE_SERVICE || COMPOSIO_READ_SERVICES.has(entry.service)
          ? entry.summary
          : [entry.summary, noReviewedReads(entry.name)].filter(Boolean).join(' '),
      ...connection(entry.service),
    })),
    mcp_servers: mcp.map((server) => ({
      kind: 'mcp',
      service: server.service,
      name: server.name,
      summary: server.summary,
      sign_in: 'OAuth, no Composio key needed',
      ...connection(server.service),
    })),
    next: [
      steps.length > 0
        ? steps.join(' ')
        : requestable.length > 0
          ? 'Call connector_request with the account_id the user needs; the Owner approves it on a card.'
          : configured
            ? 'Call connector_request with the service to ask the Owner to connect it.'
            : 'Call connector_request with the service to ask the Owner to connect it. Many apps (for example PostHog, Notion, Linear) connect by signing in, and others need a Composio API key.',
      ...(unreviewed.length > 0 ? [noReviewedReads(unreviewed.join(', '))] : []),
    ].join(' '),
  };
}

export function mountConnectors(
  ctx: Context,
  core: Pick<BotHarnessCore, 'contributeBotAgentSetup' | 'ownership'>,
  service: ConnectorService,
  callback?: ReturnType<typeof connectorCallback>,
  approval: () => ComposioApproval | undefined = () => undefined,
  im?: ImConnectRuntime,
): void {
  const mounted = new Map<Agent, Mounted>();
  if (callback !== undefined) mountCallback(ctx, service, callback);
  const remote = async (entry: Mounted): Promise<void> => {
    if (entry.renew !== undefined) clearTimeout(entry.renew);
    entry.renew = undefined;
    const granted = service
      .forBot(entry.botSlug, entry.scope)
      .filter((connector) => connector.provider === 'mcp' && connector.status === 'active');
    const names = remoteMcpServerNames(granted);
    let renewAt: number | undefined;
    for (const [serverName, current] of [...entry.remote]) {
      if (names.get(current.accountId) === serverName) continue;
      entry.remote.delete(serverName);
      await Promise.resolve(current.fiber.dispose()).catch(() => undefined);
    }
    for (const connector of granted) {
      if (entry.disposed) return;
      const serverName = names.get(connector.accountId)!;
      const revision = service.account(connector.accountId)?.revision;
      let connection: Awaited<ReturnType<ConnectorService['remote']['connection']>>;
      try {
        connection = await service.remote.connection(connector.accountId);
      } catch {
        renewAt = Math.min(renewAt ?? Infinity, Date.now() + LOOKUP_RETRY_MS);
        continue;
      }
      const current = entry.remote.get(serverName);
      if (connection === undefined) {
        if (current !== undefined) {
          entry.remote.delete(serverName);
          await Promise.resolve(current.fiber.dispose()).catch(() => undefined);
        }
        continue;
      }
      if (connection.expiresAt !== undefined)
        renewAt = Math.min(renewAt ?? Infinity, connection.expiresAt - RENEW_EARLY_MS);
      const signature = remoteSignature(connection);
      if (current?.signature === signature) {
        current.revision = revision;
        continue;
      }
      if (current !== undefined) {
        entry.remote.delete(serverName);
        await Promise.resolve(current.fiber.dispose()).catch(() => undefined);
      }
      if (entry.disposed) return;
      const mount: RemoteMount = {
        accountId: connector.accountId,
        signature,
        revision,
        fiber: entry.agentCtx.plugin(mcpClient, {
          transport: 'streamable-http',
          serverName,
          url: connection.url,
          headers: connection.headers,
          toolCallTimeoutMs: 120_000,
        }),
      };
      entry.remote.set(serverName, mount);
    }
    if (renewAt !== undefined && !entry.disposed)
      entry.renew = setTimeout(
        () => {
          entry.renew = undefined;
          void sync(entry);
        },
        Math.max(5_000, renewAt - Date.now()),
      );
  };
  const enqueue = (entry: Mounted, task: () => Promise<void>): Promise<void> => {
    entry.queue = entry.queue
      .then(task)
      .catch((error: unknown) =>
        ctx.logger.warn(
          'botharness: connector sync failed %j',
          error instanceof Error ? error.name : 'error',
        ),
      );
    return entry.queue;
  };
  const retryLater = (entry: Mounted, delay: number): void => {
    if (entry.disposed) return;
    if (entry.retry !== undefined) clearTimeout(entry.retry);
    entry.retry = setTimeout(() => {
      entry.retry = undefined;
      entry.blocked = undefined;
      void sync(entry);
    }, delay);
  };
  const mountState = (entry: Mounted): string =>
    JSON.stringify([
      composioAuthorizationScope(service, entry.botSlug, entry.scope),
      service.keyRevision(),
    ]);
  const mountFailed = async (
    entry: Mounted,
    fiber: Fiber | undefined,
    session: { url: string; signature: string },
    state: string,
  ): Promise<void> => {
    if (entry.fiber !== fiber) return;
    entry.fiber = undefined;
    entry.signature = undefined;
    entry.composioScope = undefined;
    entry.blocked = state;
    if (fiber !== undefined) await Promise.resolve(fiber.dispose()).catch(() => undefined);
    await service.forgetSession(entry.botSlug, entry.scope.sessionId, session.url);
    entry.mountFailures = entry.failedSignature === session.signature ? entry.mountFailures + 1 : 1;
    entry.failedSignature = session.signature;
    const retry = entry.mountFailures <= MOUNT_RETRIES;
    ctx.logger.warn(
      `botharness: connector mount failed ${JSON.stringify({ attempt: entry.mountFailures, retry })}`,
    );
    if (retry)
      retryLater(
        entry,
        Math.min(MOUNT_RETRY_MAX_MS, MOUNT_RETRY_MS * 2 ** (entry.mountFailures - 1)),
      );
  };
  const sync = (entry: Mounted): Promise<void> =>
    enqueue(entry, async () => {
      if (entry.disposed) return;
      await remote(entry).catch((error: unknown) =>
        ctx.logger.warn(
          'botharness: remote MCP mount failed %j',
          error instanceof Error ? error.name : 'error',
        ),
      );
      if (entry.disposed) return;
      const state = mountState(entry);
      if (entry.blocked === state) return;
      entry.blocked = undefined;
      if (entry.retry !== undefined) clearTimeout(entry.retry);
      entry.retry = undefined;
      const authorization = composioAuthorizationScope(service, entry.botSlug, entry.scope);
      let session: Awaited<ReturnType<ConnectorService['session']>>;
      try {
        session = await service.session(entry.botSlug, entry.scope);
      } catch (error) {
        ctx.logger.warn(
          'botharness: connector session unavailable %j',
          error instanceof ConnectorError ? error.code : 'error',
        );
        retryLater(entry, SESSION_RETRY_MS);
        return;
      }
      if (
        entry.disposed ||
        authorization !== composioAuthorizationScope(service, entry.botSlug, entry.scope)
      )
        return;
      if (session !== undefined && session.signature === entry.signature) {
        entry.composioScope = authorization;
        return;
      }
      const previous = entry.fiber;
      entry.fiber = undefined;
      entry.signature = undefined;
      entry.composioScope = undefined;
      if (previous !== undefined) await Promise.resolve(previous.dispose()).catch(() => undefined);
      if (
        session === undefined ||
        entry.disposed ||
        authorization !== composioAuthorizationScope(service, entry.botSlug, entry.scope)
      )
        return;
      let fiber: Fiber;
      try {
        fiber = entry.agentCtx.plugin(mcpClient, {
          transport: 'streamable-http',
          serverName: CONNECTOR_MCP_SERVER,
          url: session.url,
          headers: session.headers,
          toolCallTimeoutMs: 120_000,
          failOnStartupError: true,
        });
      } catch {
        await mountFailed(entry, undefined, session, state);
        return;
      }
      entry.fiber = fiber;
      entry.signature = session.signature;
      entry.composioScope = authorization;
      void Promise.resolve(fiber).then(
        () => {
          if (entry.fiber !== fiber) return;
          entry.mountFailures = 0;
          entry.failedSignature = undefined;
        },
        () => enqueue(entry, () => mountFailed(entry, fiber, session, state)),
      );
    });
  ctx.effect(
    () =>
      service.onChange(() => {
        for (const entry of mounted.values()) void sync(entry);
      }),
    'botharness: connector changes',
  );
  ctx.tools.guard(({ name, agent }) => {
    if (!name.startsWith(REMOTE_MCP_TOOL_PREFIX)) return undefined;
    const entry = agent === undefined ? undefined : mounted.get(agent);
    if (entry === undefined) return 'App connection tools run only inside a Bot Session.';
    const active = new Map(
      service
        .forBot(entry.botSlug, entry.scope)
        .filter((connector) => connector.status === 'active')
        .map((connector) => [connector.accountId, connector] as const),
    );
    const servers = new Map(
      [...entry.remote].flatMap(([serverName, mount]) => {
        const connector = active.get(mount.accountId);
        if (connector === undefined) return [];
        const account = service.account(mount.accountId);
        const refusal: string | undefined =
          account?.revision !== mount.revision
            ? STALE_SIGN_IN_REFUSAL
            : connector.access === 'read' && account?.access !== 'read'
              ? LEGACY_READ_REFUSAL
              : undefined;
        return [[serverName, refusal] as const];
      }),
    );
    return remoteMcpToolDenial(name, servers);
  });
  ctx.tools.guard(({ name, agent, arguments: args }) => {
    if (!name.startsWith(CONNECTOR_TOOL_PREFIX)) return undefined;
    const entry = agent === undefined ? undefined : mounted.get(agent);
    if (entry === undefined) return 'App connection tools run only inside a Bot Session.';
    const denial = connectorToolDenial(
      name,
      args,
      connectorAccessMap(service, entry.botSlug, entry.scope),
    );
    if (denial !== undefined) return denial;
    return composioAuthorizationScope(service, entry.botSlug, entry.scope) !== entry.composioScope
      ? STALE_SIGN_IN_REFUSAL
      : undefined;
  });
  ctx.on(
    'tools/execute',
    async (execution, next) => {
      const { name, agent, arguments: args, signal } = execution;
      const composio = name.startsWith(CONNECTOR_TOOL_PREFIX);
      if (!composio && !name.startsWith(REMOTE_MCP_TOOL_PREFIX)) return next();
      const owner = agent === undefined ? undefined : core.ownership.resolve(agent.session.id);
      if (agent === undefined || owner === undefined)
        throw new Error('App connection tools run only inside a Bot Session.');
      const entry = mounted.get(agent);
      if (entry === undefined && owner.rootRole === 'assignment')
        throw new Error('App connection tools require an Assignment capability ceiling.');
      const scope = entry?.scope ?? { sessionId: agent.session.id };
      if (!composio) {
        const account =
          entry === undefined
            ? undefined
            : [...entry.remote].find(([serverName]) =>
                name.startsWith(`mcp__${serverName}__`),
              )?.[1];
        if (
          account === undefined ||
          !service
            .forBot(owner.botSlug, scope)
            .some((grant) => grant.accountId === account.accountId) ||
          service.account(account.accountId)?.revision !== account.revision
        )
          throw new Error(STALE_SIGN_IN_REFUSAL);
        signal.throwIfAborted();
        const finish = service.consumeOnce(
          owner.botSlug,
          scope.sessionId,
          new Set([account.accountId]),
        );
        try {
          return await next();
        } finally {
          finish?.();
        }
      }
      const authorize = () => {
        signal.throwIfAborted();
        const access = connectorAccessMap(service, owner.botSlug, scope);
        const denial = connectorToolDenial(name, args, access);
        if (denial !== undefined) throw new Error(denial);
        if (
          entry !== undefined &&
          entry.composioScope !== composioAuthorizationScope(service, owner.botSlug, scope)
        )
          throw new Error(STALE_SIGN_IN_REFUSAL);
        return access;
      };
      return runComposioInvocation({
        service,
        botSlug: owner.botSlug,
        scope,
        execution,
        authorize,
        approve: approval(),
        async dispatch(claim) {
          const finish = claim();
          try {
            return await next();
          } finally {
            finish?.();
          }
        },
      });
    },
    { global: true },
  );
  ctx.effect(
    () =>
      core.contributeBotAgentSetup((agentCtx, agent, info) => {
        const ceiling = info.rootRole === 'assignment' ? (info.connectorCeiling ?? []) : undefined;
        if (ceiling?.length === 0) return;
        const scope = {
          sessionId: agent.session.id,
          ...(ceiling === undefined ? {} : { ceiling: [...ceiling] }),
        };
        const live = (call: { agent?: Agent }) =>
          call.agent === agent && ctx.agents.get(agent.id) === agent;
        agentCtx.effect(
          () =>
            mountGoogleTools({
              agentCtx,
              service,
              botSlug: info.botSlug,
              live,
              approval,
              scope,
            }),
          'botharness: Google Workspace tools',
        );
        if (info.rootRole === 'orchestrator') {
          agentCtx.tools.register(
            defineTool({
              name: 'connector_catalog',
              description: catalogDescription,
              parameters: catalogParameters,
              output: {
                schema: { type: 'string' },
                render: (_args, value) => [{ type: 'text', text: value }],
              },
              execute: async (args, call) => {
                if (!live(call)) throw new Error('connector_catalog: this Session ended');
                const imForQuery = matchingImPlatforms(args.query).length > 0 ? im : undefined;
                const [view, found, inventory, setups] = await Promise.all([
                  service.view(),
                  service.searchApps(args.query ?? '').catch(() => undefined),
                  imForQuery?.externalMessaging.appInventory?.() ??
                    imForQuery?.externalMessaging
                      .apps()
                      .then((apps) => ({ apps, reconnectOnly: [] })) ?? {
                      apps: [],
                      reconnectOnly: [],
                    },
                  imForQuery?.externalMessaging.setups() ?? [],
                ]);
                return JSON.stringify({
                  ...connectorCatalogFor(
                    service,
                    info.botSlug,
                    view.configured,
                    args.query,
                    found?.apps,
                    scope,
                  ),
                  messaging: imCatalogFor({
                    botSlug: info.botSlug,
                    query: args.query,
                    ...inventory,
                    setups,
                  }),
                  messaging_setup: IM_CONFIGURATION,
                });
              },
            }),
          );
          if (im)
            agentCtx.tools.register(
              imConnectTool({ core: im, live, botSlug: info.botSlug, approval }),
            );
          agentCtx.tools.register(
            defineTool({
              name: 'connector_request',
              description:
                'Ask the Owner to let you use one connected account listed as requestable by connector_catalog. The Owner approves or rejects it on a card that shows your reason. Ask for read unless the user asked you to send, create or change something there. A Composio app outside the featured ones has no reviewed reads: Read runs nothing there and each Write action needs approval, a saved Always allow or your Approval Template, so tell the user and let them choose instead of asking for write. A remote MCP account (service starting with mcp_) keeps the read or write access it was signed in with, whatever you ask for. After approval use the tool names it returns. A Google Workspace account may need the Owner to sign in again to approve Write access at Google. When no account fits, pass service from the catalog instead of account_id: the card asks the Owner to connect one first.',
              parameters: {
                account_id: {
                  type: 'string',
                  description: 'account_id from connector_catalog requestable.',
                },
                service: {
                  type: 'string',
                  description:
                    'service from connector_catalog catalog or mcp_servers, when no account fits.',
                },
                access: {
                  type: 'string',
                  required: true,
                  enum: ['read', 'write'],
                  description: 'read to look things up; write to also send, create or change.',
                },
                reason: {
                  type: 'string',
                  required: true,
                  description:
                    'One sentence the Owner sees: what you will do with it for the user.',
                },
              },
              output: {
                schema: { type: 'string' },
                render: (_args, value) => [{ type: 'text', text: value }],
              },
              execute: async (args, call) => {
                if (!live(call)) throw new Error('connector_request: this Session ended');
                if (args.access !== 'read' && args.access !== 'write')
                  return JSON.stringify({
                    granted: false,
                    refused: 'access must be read or write',
                  });
                const account = service.requestedAccount(args);
                if (account === undefined)
                  return JSON.stringify({
                    granted: false,
                    refused:
                      args.account_id === undefined
                        ? 'No single connected account for this service yet; call connector_catalog again'
                        : 'Unknown account_id',
                  });
                const decision = await service.takeRequestDecision(scope.sessionId, call.callId);
                call.signal.throwIfAborted();
                if (decision === undefined)
                  return JSON.stringify({
                    granted: false,
                    refused: 'No confirmed App connection decision',
                  });
                if (decision === 'once')
                  service.grantOnce(info.botSlug, scope.sessionId, account.accountId, args.access);
                else service.grant(info.botSlug, account.accountId, args.access);
                const entry = mounted.get(agent);
                if (entry !== undefined) await sync(entry);
                return JSON.stringify({
                  granted: true,
                  ...(decision === 'once' ? { duration: 'once' } : {}),
                  ...(account.provider === 'composio' &&
                  !COMPOSIO_READ_SERVICES.has(account.service)
                    ? { note: noReviewedReads(service.appName(account.service)) }
                    : {}),
                  service: account.service,
                  access:
                    service
                      .forBot(info.botSlug, scope)
                      .find((c) => c.accountId === account.accountId)?.access ?? args.access,
                  tools:
                    account.provider === 'google'
                      ? googleToolNames(
                          service
                            .googleForBot(info.botSlug, scope)
                            .find((grant) => grant.accountId === account.accountId)?.access ??
                            'read',
                        )
                      : account.provider === 'mcp'
                        ? `mcp__${remoteMcpServerName(account.accountId, account.service)}__*`
                        : `${CONNECTOR_TOOL_PREFIX}COMPOSIO_SEARCH_TOOLS`,
                });
              },
            }),
          );
        }
        const entry: Mounted = {
          botSlug: info.botSlug,
          agentCtx,
          scope,
          composioScope: undefined,
          signature: undefined,
          fiber: undefined,
          mountFailures: 0,
          failedSignature: undefined,
          blocked: undefined,
          remote: new Map(),
          queue: Promise.resolve(),
          disposed: false,
          retry: undefined,
          renew: undefined,
        };
        mounted.set(agent, entry);
        agentCtx.effect(
          () => () => {
            entry.disposed = true;
            if (entry.retry !== undefined) clearTimeout(entry.retry);
            entry.retry = undefined;
            if (entry.renew !== undefined) clearTimeout(entry.renew);
            entry.renew = undefined;
            for (const mount of entry.remote.values())
              void Promise.resolve(mount.fiber.dispose()).catch(() => undefined);
            entry.remote.clear();
            if (mounted.get(agent) === entry) mounted.delete(agent);
            const fiber = entry.fiber;
            entry.fiber = undefined;
            if (fiber !== undefined) void Promise.resolve(fiber.dispose()).catch(() => undefined);
          },
          'botharness: connector MCP',
        );
        void sync(entry);
      }),
    'botharness: connector tools',
  );
}

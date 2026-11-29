import { PRIVATE_SOURCE_GUIDANCE } from './tool-contract.js';
import { basename } from 'node:path';
import type { Context } from '@deepseek-ai/cordis';
import { defineTool } from '@deepseek-ai/dsh-tools';
import type { BotHarnessCore } from '../plugin.js';
import { PrivateInputs } from './private-inputs.js';
import { ProtectedExecution, SecretHttpRefusal } from './protected-execution.js';
import {
  SecretCommandRefusal,
  runSecretCommand,
  secretCommandBaseEnv,
  secretCommandPlan,
} from './secret-command.js';
import { SecretMcpServers, rememberedStarts, secretMcpEnv, secretMcpPlan } from './secret-mcp.js';
import type { SecretMcpRecord, SecretMcpStore } from './secret-mcp-store.js';
import { privateInputLog, privateToolFailure, privateToolOutcome } from './diagnostics.js';
import type { DiagnosticEvents } from '../diagnostics/diagnostic-log.js';
import { privateInputWebUrl } from './web-locator.js';
import { fillSecretPlaceholders, privateReferenceField } from '../kernel/private-references.js';
import { credentialStoreDenial, credentialStorePath, denyStoreRead } from './store-guard.js';
import { resolveDshHome } from '../im/config-store.js';

export function mountPrivateInputs(
  ctx: Context,
  core: BotHarnessCore,
  protectedExecution?: ProtectedExecution,
  webUrl?: string,
  dshHome = resolveDshHome(),
  store?: SecretMcpStore,
  events?: DiagnosticEvents,
): PrivateInputs {
  if (webUrl !== undefined)
    privateInputWebUrl(webUrl, 'dm-check', '00000000-0000-0000-0000-000000000000');
  const log = privateInputLog((format, value) => ctx.logger.info(format, value), events);
  const execution = protectedExecution ?? new ProtectedExecution(log);
  ctx.inject(['credentials'], () => {
    queueMicrotask(() => void owner.recover().catch(() => log('recovery-unavailable')));
  });
  const owner = new PrivateInputs({
    approvals: core.team.approvals,
    channels: core.channels,
    ownership: core.ownership,
    registry: core.registry,
    credentials: () => ctx.get('credentials'),
    isLive: (agent) => ctx.agents.get(agent.id) === agent,
    canRequest: (agent, sourceEventId) =>
      core.runtime.canRequestPrivateInput?.(agent.session.id, sourceEventId) === true,
    askChannel: (sessionId) => core.runtime.askChannel?.(sessionId),
    origin: (agent, sourceEventId) =>
      core.runtime.bindPrivateInputOrigin?.(agent.session.id, sourceEventId),
    replyAuthority: (botSlug, sourceEventId, authority) =>
      core.externalMessaging.privateInputReplyAuthority(botSlug, sourceEventId, authority),
    notify: async (
      botSlug: string,
      origin: import('./im-origin.js').PrivateInputOrigin,
      channelId: string,
      messageId: string,
    ) => {
      if (!origin.current()) throw new Error('Private input IM authority changed');
      await core.externalMessaging.privateInputNotice(
        botSlug,
        origin.sourceEventId,
        messageId,
        webUrl === undefined ? undefined : privateInputWebUrl(webUrl, channelId, messageId),
        {
          signal: origin.signal,
          current: () => origin.current() && owner.status(channelId, messageId) === 'pending',
        },
      );
    },
    qualified: () => Promise.resolve(true),
    log,
    changed: (botSlug, count) => {
      core.states.setPrivateInputCount(botSlug, count);
      core.live.publishResourceChanged('private-inputs');
    },
  });
  ctx.inject(['sandbox'], (child) => {
    const sandbox = child.get('sandbox') as unknown as {
      confine(...args: unknown[]): Promise<{ argv: string[] }>;
    };
    const original = sandbox.confine;
    const store = credentialStorePath(dshHome);
    const reported = new Set<string>();
    sandbox.confine = async function (this: unknown, ...args: unknown[]) {
      const confined = await original.apply(this, args);
      const denied = denyStoreRead(confined, store);
      const runner = basename(confined.argv[0] ?? 'none');
      if (denied === confined && !reported.has(runner)) {
        reported.add(runner);
        ctx.logger.warn(
          'botharness: the Shell sandbox runner %s has no credential store read denial; only the command text guard applies',
          runner,
        );
      }
      return denied;
    };
    child.effect(
      () => () => {
        sandbox.confine = original;
      },
      'botharness: credential store read denial',
    );
  });
  const mcpServers = new SecretMcpServers();
  const liveOrchestrators = new Map<
    import('@deepseek-ai/dsh-agent').Agent,
    { botSlug: string; connect(server: SecretMcpRecord): Promise<void> }
  >();
  ctx.effect(() => () => mcpServers.close(), 'botharness: secret MCP servers');
  owner.mcpServers = {
    list: (botSlug) => {
      const connected = mcpServers.connected(botSlug);
      const seen = new Set<string>();
      const all = store?.listAll() ?? [];
      return [
        ...all.filter((record) => record.botSlug === botSlug),
        ...all.filter((record) => record.botSlug !== botSlug),
      ]
        .filter((record) => !seen.has(record.serverName) && seen.add(record.serverName))
        .map((record) => ({
          serverName: record.serverName,
          account: record.account,
          program: record.program,
          args: record.args,
          approvedAt: record.approvedAt,
          connected: connected.has(record.serverName),
          enabled: store?.isEnabled(botSlug, record) ?? false,
          own: record.botSlug === botSlug,
          ownerSlug: record.botSlug,
          ownerName: core.registry.get(record.botSlug)?.displayName ?? record.botSlug,
        }));
    },
    setEnabled: async (botSlug, serverName, enabled) => {
      const record = (store?.listAll() ?? []).find(
        (candidate) => candidate.serverName === serverName && candidate.botSlug !== botSlug,
      );
      if (record === undefined || store === undefined) return false;
      store.setEnabled(botSlug, record.botSlug, serverName, enabled);
      if (enabled) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        await Promise.race([
          Promise.all(
            [...liveOrchestrators.values()]
              .filter((live) => live.botSlug === botSlug)
              .map((live) => live.connect(record)),
          ),
          new Promise((resolve) => {
            timer = setTimeout(resolve, 10_000);
          }),
        ]);
        clearTimeout(timer);
      } else await mcpServers.stopInstance(botSlug, serverName);
      return true;
    },
    remove: async (_botSlug, serverName) => {
      let removed = false;
      for (const record of store?.listAll() ?? []) {
        if (record.serverName !== serverName) continue;
        const stopped = await mcpServers.stopOwned(record.botSlug, serverName);
        removed = (store?.remove(record.botSlug, serverName) ?? false) || stopped > 0 || removed;
      }
      return removed;
    },
    erase: async (botSlug) => {
      await mcpServers.stopOwned(botSlug);
      store?.eraseBot(botSlug);
    },
  };
  ctx.on(
    'tools/execute',
    async (call, next) => {
      const result = await next();
      if (call.agent === undefined || !call.name.startsWith('mcp__')) return result;
      const agent = call.agent;
      if (!mcpServers.owns(agent, call.name)) return result;
      const masked = (value: unknown): unknown => {
        if (typeof value === 'string') return mcpServers.mask(agent, call.name, value);
        if (Array.isArray(value)) return value.map(masked);
        if (
          value !== null &&
          typeof value === 'object' &&
          Object.getPrototypeOf(value) === Object.prototype
        )
          return Object.fromEntries(
            Object.entries(value).map(([key, entry]) => [key, masked(entry)]),
          );
        return value;
      };
      return masked(result) as typeof result;
    },
    { global: true },
  );
  ctx.effect(() => () => owner.close(), 'botharness: private input owner');
  ctx.effect(() => () => execution.close(), 'botharness: protected Execution World');
  ctx.tools.guard(({ name, agent, arguments: args }) =>
    credentialStoreDenial(name, args, dshHome, agent?.session.header.cwd),
  );
  ctx.effect(
    () =>
      core.contributeBotAgentSetup((agentCtx, agent, info) => {
        if (info.rootRole !== 'orchestrator') return;
        const observe = async (tool: string, run: () => Promise<string>): Promise<string> => {
          const details = {
            tool,
            botSlug: info.botSlug,
            sessionId: agent.session.id,
          };
          try {
            const result = await run();
            const outcome = privateToolOutcome(result);
            if (outcome !== undefined) log(outcome.phase, { ...details, ...outcome.details });
            return result;
          } catch (error) {
            log('tool-failed', { ...details, ...privateToolFailure(error) });
            throw error;
          }
        };
        agentCtx.tools.register(
          defineTool({
            name: 'ask_secret',
            description:
              PRIVATE_SOURCE_GUIDANCE +
              'Look up a saved credential by exact account name and field IDs. The default reuse mode returns opaque references or not-found with saved account names. It never opens a card. Use collect only when the Human asks to configure a credential or agrees to provide new values. Explain what to enter and why. If the Human cancels, ask in chat and wait for their confirmation before trying again. Unattended runs cannot open cards. In a local conversation the card opens in that Group or your Human DM. For accepted IM work the card opens in Web Chat and the Host sends an Owner-action notice. The Owner enters values in the card. Never request values in chat, IM, attachments or ordinary questions. Keep references and private configuration out of IM. With bot_send_message, report only the authorized nonsecret result using the same source_event_id. Private input does not approve execution. If handoff fails, report missing configuration and do not retry.',
            parameters: {
              account: {
                type: 'string',
                required: true,
                description:
                  'Nonsecret name of the secret the Owner will recognise later, naming the service and credential kind, for example "GitHub personal access token".',
              },
              mode: {
                type: 'string',
                enum: ['reuse', 'collect'],
                description:
                  'reuse (default) only looks up saved credentials. collect explicitly requests new values if there is no match.',
              },
              source_event_id: {
                type: 'string',
                description:
                  'Optional IM-only selector: exact currently accepted IM Source Event, required when several IM requests are active. Omit for Web and scheduled reuse; never pass a Schedule Source Event or historical IM source.',
              },
              purpose: {
                type: 'string',
                required: true,
                description:
                  'For collect, say what the Owner should enter and why it is needed, for example "Enter a Cloudflare API token to update DNS records." This text appears on the private input card and in settings.',
              },
              fields: {
                type: 'array',
                required: true,
                items: {
                  type: 'object',
                  properties: {
                    id: { type: 'string', required: true },
                    label: { type: 'string', required: true },
                    required: { type: 'boolean', required: true },
                  },
                  additionalProperties: false,
                },
                description:
                  '1–8 confidential fields with unique lowercase identifiers, labels and requiredness; no defaults or values.',
              },
            },
            output: {
              schema: { type: 'string' },
              render: (_args, value) => [{ type: 'text', text: value }],
            },
            execute: (args, call) =>
              observe('ask_secret', async () => {
                const { source_event_id: sourceEventId, mode = 'reuse', ...declaration } = args;
                return JSON.stringify(
                  await owner.ask(agent, declaration, call.signal, sourceEventId, mode),
                );
              }),
          }),
        );
        agentCtx.tools.register(
          defineTool({
            name: 'list_secret_accounts',
            description:
              'List exact names of saved credential accounts available to this Bot. Use a name as account in ask_secret. Returns no values or references. Keep the list out of external messages.',
            parameters: {},
            output: {
              schema: { type: 'string' },
              render: (_args, value) => [{ type: 'text', text: value }],
            },
            execute: () =>
              observe('list_secret_accounts', async () =>
                JSON.stringify({ accounts: await owner.listSavedAccounts(agent) }),
              ),
          }),
        );
        agentCtx.tools.register(
          defineTool({
            name: 'protected_cli',
            description:
              PRIVATE_SOURCE_GUIDANCE +
              'Run a qualified trusted CLI using opaque private references. Supported consumer: http-status-v1, one GET with endpoint, api_key and api_secret references; returns only numeric HTTP status and request success, never response text. A successful HTTP status does not independently certify remote authentication. No arbitrary command, env, headers, redirects or plaintext fallback. Existing Human execution approval applies.',
            parameters: {
              consumer: {
                type: 'string',
                required: true,
                description: 'http-status-v1',
              },
              account: {
                type: 'string',
                required: true,
                description: 'Exact nonsecret account from ask_secret.',
              },
              endpoint: {
                type: 'string',
                required: true,
                description: 'Opaque endpoint reference.',
              },
              api_key: {
                type: 'string',
                required: true,
                description: 'Opaque API key reference.',
              },
              api_secret: {
                type: 'string',
                required: true,
                description: 'Opaque API secret reference.',
              },
            },
            output: {
              schema: { type: 'string' },
              render: (_args, value) => [{ type: 'text', text: value }],
            },
            execute: (args, call) =>
              observe('protected_cli', async () => {
                if (args.consumer !== 'http-status-v1')
                  throw new Error('Protected CLI consumer is unsupported');
                return JSON.stringify(
                  await owner.consume(
                    agent,
                    args.account,
                    {
                      endpoint: args.endpoint,
                      api_key: args.api_key,
                      api_secret: args.api_secret,
                    },
                    (values, signal) => execution.authenticatedStatus(values, signal),
                    call.signal,
                  ),
                );
              }),
          }),
        );
        agentCtx.tools.register(
          defineTool({
            name: 'secret_http',
            description:
              PRIVATE_SOURCE_GUIDANCE +
              'Call an HTTP API with secrets the Owner entered through ask_secret, without ever seeing them. The Host sends the request. The destination is the Owner-supplied endpoint field of that account; you choose only a path under it, the method, and where each secret goes. Write {{field_id}} in a header value, a query value or the body where a secret belongs and the Host substitutes it. Redirects are not followed: a redirect returns its status and location. When the API cannot be reached the result is refused with the reason. Returns the HTTP status, content type and up to 32 KB of response text with the secret values masked. Existing Human execution approval applies.',
            parameters: {
              account: {
                type: 'string',
                required: true,
                description: 'Exact nonsecret account from ask_secret.',
              },
              references: {
                type: 'array',
                required: true,
                items: { type: 'string' },
                description:
                  'The opaque references from ask_secret that this request uses, including the one for the endpoint field.',
              },
              endpoint_field: {
                type: 'string',
                description:
                  'Field id that holds the Owner-supplied base URL; defaults to endpoint.',
              },
              method: {
                type: 'string',
                required: true,
                description: 'GET, POST, PUT, PATCH or DELETE.',
              },
              path: {
                type: 'string',
                required: true,
                description:
                  'Path and optional query under the endpoint, starting with /, or an empty string for the endpoint itself.',
              },
              headers: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string', required: true },
                    value: { type: 'string', required: true },
                  },
                  additionalProperties: false,
                },
                description:
                  'Request headers; a value may contain {{field_id}}, for example "Bearer {{api_key}}".',
              },
              query: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string', required: true },
                    value: { type: 'string', required: true },
                  },
                  additionalProperties: false,
                },
                description: 'Extra query parameters; a value may contain {{field_id}}.',
              },
              body: {
                type: 'string',
                description: 'Request body text, up to 64 KB; may contain {{field_id}}.',
              },
            },
            output: {
              schema: { type: 'string' },
              render: (_args, value) => [{ type: 'text', text: value }],
            },
            execute: (args, call) =>
              observe('secret_http', async () => {
                const endpointField = args.endpoint_field ?? 'endpoint';
                const references: Record<string, string> = {};
                for (const reference of args.references) {
                  const field = privateReferenceField(reference);
                  if (field === undefined || references[field] !== undefined)
                    throw new Error('references must be distinct ask_secret references');
                  references[field] = reference;
                }
                if (references[endpointField] === undefined)
                  throw new Error('references must include the endpoint field');
                return JSON.stringify(
                  await owner.consume(
                    agent,
                    args.account,
                    references,
                    async (values, signal) => {
                      const fill = (text: string): string =>
                        fillSecretPlaceholders(text, (field) => {
                          const value = field === endpointField ? undefined : values[field];
                          if (value === undefined)
                            throw new SecretHttpRefusal(
                              'A placeholder names a field that was not referenced',
                            );
                          return value;
                        });
                      try {
                        return await execution.authenticatedRequest(
                          {
                            endpoint: values[endpointField]!,
                            path: args.path,
                            method: args.method,
                            headers: (args.headers ?? []).map((entry) => ({
                              name: entry.name,
                              value: fill(entry.value),
                            })),
                            query: (args.query ?? []).map((entry) => ({
                              name: entry.name,
                              value: fill(entry.value),
                            })),
                            ...(args.body === undefined ? {} : { body: fill(args.body) }),
                          },
                          Object.entries(values)
                            .filter(([field]) => field !== endpointField)
                            .map(([, value]) => value),
                          signal,
                        );
                      } catch (error) {
                        if (!(error instanceof SecretHttpRefusal)) throw error;
                        return {
                          consumer: 'http-request-v1',
                          successful: false,
                          refused: error.message,
                        };
                      }
                    },
                    call.signal,
                  ),
                );
              }),
          }),
        );
        agentCtx.tools.register(
          defineTool({
            name: 'secret_cli',
            description:
              PRIVATE_SOURCE_GUIDANCE +
              'Run one installed command-line tool with secrets the Owner entered through ask_secret placed in its environment, for a tool that only reads its credential from an environment variable. Prefer secret_http for a plain HTTP API. The Host starts the program directly, without a shell: no pipes, redirects, variables or substitutions. Give the bare program name, its arguments, and the environment variables the tool documents, writing {{field_id}} where a secret belongs. It runs in your working folder inside the same file sandbox as bash, with a clean environment, for at most two minutes. Returns the exit code and up to 32 KB each of stdout and stderr with the secret values masked. A call needs a Human approval, which shows the exact program and arguments, unless the Human chose to always allow this program with this account and these environment variable names; a different program, account or set of variable names asks again. Never ask the tool to print, export or store the credential.',
            parameters: {
              account: {
                type: 'string',
                required: true,
                description: 'Exact nonsecret account from ask_secret.',
              },
              references: {
                type: 'array',
                required: true,
                items: { type: 'string' },
                description: 'The opaque references from ask_secret that this command uses.',
              },
              program: {
                type: 'string',
                required: true,
                description:
                  'Bare name of the installed tool, for example gh. Not a path, shell or interpreter.',
              },
              args: {
                type: 'array',
                required: true,
                items: { type: 'string' },
                description: 'Arguments, one per item, passed as written. No secrets here.',
              },
              env: {
                type: 'array',
                required: true,
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string', required: true },
                    value: { type: 'string', required: true },
                  },
                  additionalProperties: false,
                },
                description:
                  'Environment variables for the tool; a value contains {{field_id}}, for example name GH_TOKEN, value {{token}}.',
              },
            },
            output: {
              schema: { type: 'string' },
              render: (_args, value) => [{ type: 'text', text: value }],
            },
            execute: (args, call) =>
              observe('secret_cli', async () => {
                const references: Record<string, string> = {};
                for (const reference of args.references) {
                  const field = privateReferenceField(reference);
                  if (field === undefined || references[field] !== undefined)
                    throw new Error('references must be distinct ask_secret references');
                  references[field] = reference;
                }
                const refuse = (reason: string) =>
                  JSON.stringify({
                    consumer: 'command-v1',
                    successful: false,
                    refused: reason,
                  });
                const cwd = agent.session.header.cwd;
                const sandbox = ctx.get('sandbox') as unknown as
                  | {
                      confine(
                        argv: readonly string[],
                        policy: {
                          mode: 'workspace-write';
                          workspaceRoot: string;
                        },
                        signal?: AbortSignal,
                      ): Promise<{ argv: string[] }>;
                    }
                  | undefined;
                if (cwd === undefined || sandbox === undefined)
                  return refuse('The Shell sandbox is unavailable, so the command was not started');
                let command: string[];
                let names: string[];
                try {
                  ({ command, names } = secretCommandPlan(args));
                } catch (error) {
                  if (error instanceof SecretCommandRefusal) return refuse(error.message);
                  throw error;
                }
                let confined: { argv: string[] };
                try {
                  confined = await sandbox.confine(
                    command,
                    { mode: 'workspace-write', workspaceRoot: cwd },
                    call.signal,
                  );
                } catch {
                  return refuse('The Shell sandbox is unavailable, so the command was not started');
                }
                return JSON.stringify(
                  await owner.consume(
                    agent,
                    args.account,
                    references,
                    async (values, signal) => {
                      try {
                        const env = secretCommandBaseEnv();
                        for (const [index, entry] of args.env.entries())
                          env[names[index]!] = fillSecretPlaceholders(entry.value, (field) => {
                            const value = values[field];
                            if (value === undefined)
                              throw new SecretCommandRefusal(
                                'A placeholder names a field that was not referenced',
                              );
                            return value;
                          });
                        return await runSecretCommand(
                          confined.argv,
                          env,
                          cwd,
                          Object.values(values),
                          signal,
                          { log },
                        );
                      } catch (error) {
                        if (!(error instanceof SecretCommandRefusal)) throw error;
                        return {
                          consumer: 'command-v1',
                          successful: false,
                          refused: error.message,
                        };
                      }
                    },
                    call.signal,
                  ),
                );
              }),
          }),
        );
        const connectServer = async (
          input: {
            server_name: string;
            account: string;
            references: string[];
            program: string;
            args: string[];
            env: Array<{ name: string; value: string }>;
          },
          signal?: AbortSignal,
          sharedFrom?: string,
        ): Promise<string> => {
          const references: Record<string, string> = {};
          for (const reference of input.references) {
            const field = privateReferenceField(reference);
            if (field === undefined || references[field] !== undefined)
              throw new Error('references must be distinct ask_secret references');
            references[field] = reference;
          }
          const refuse = (reason: string) =>
            JSON.stringify({
              consumer: 'mcp-v1',
              connected: false,
              refused: reason,
            });
          const cwd = agent.session.header.cwd;
          const sandbox = ctx.get('sandbox') as unknown as
            | {
                confine(
                  argv: readonly string[],
                  policy: { mode: 'workspace-write'; workspaceRoot: string },
                  signal?: AbortSignal,
                ): Promise<{ argv: string[] }>;
              }
            | undefined;
          if (cwd === undefined || sandbox === undefined)
            return refuse('The Shell sandbox is unavailable, so the server was not started');
          let plan: ReturnType<typeof secretMcpPlan>;
          try {
            plan = secretMcpPlan(input);
          } catch (error) {
            if (error instanceof SecretCommandRefusal) return refuse(error.message);
            throw error;
          }
          if (mcpServers.has(agent, plan.serverName))
            return refuse('an MCP server with this server_name is already connected');
          let confined: { argv: string[] };
          try {
            confined = await sandbox.confine(
              plan.command,
              { mode: 'workspace-write', workspaceRoot: cwd },
              signal,
            );
          } catch {
            return refuse('The Shell sandbox is unavailable, so the server was not started');
          }
          return await new Promise<string>((resolve, reject) => {
            let settled = false;
            const settle = (text: string) => {
              if (settled) return;
              settled = true;
              resolve(text);
            };
            owner
              .consume(
                agent,
                input.account,
                references,
                async (values, signal) => {
                  const env = secretMcpEnv();
                  try {
                    for (const [index, entry] of input.env.entries())
                      env[plan.names[index]!] = fillSecretPlaceholders(entry.value, (field) => {
                        const value = values[field];
                        if (value === undefined)
                          throw new SecretCommandRefusal(
                            'A placeholder names a field that was not referenced',
                          );
                        return value;
                      });
                    const running = await mcpServers.start(
                      agentCtx,
                      agent,
                      {
                        botSlug: info.botSlug,
                        ownerSlug: sharedFrom ?? info.botSlug,
                        serverName: plan.serverName,
                        account: input.account,
                        argv: confined.argv,
                        cwd,
                      },
                      env,
                      Object.values(values),
                    );
                    settle(
                      JSON.stringify({
                        consumer: 'mcp-v1',
                        connected: true,
                        serverName: plan.serverName,
                        tools: running.tools,
                      }),
                    );
                    await new Promise<void>((stopped) => {
                      const stop = () => void running.stop().finally(stopped);
                      signal.addEventListener('abort', stop, { once: true });
                      agentCtx.effect(() => stop, 'botharness: secret MCP server');
                      running.stopped = stopped;
                    });
                    if (signal.aborted) throw new Error('Secret MCP server stopped');
                  } catch (error) {
                    if (!(error instanceof SecretCommandRefusal)) throw error;
                    settle(refuse(error.message));
                  } finally {
                    for (const name of plan.names) delete env[name];
                  }
                },
                undefined,
                sharedFrom,
              )
              .then(
                () => settle(refuse('the MCP server stopped')),
                (error: unknown) =>
                  settled
                    ? undefined
                    : reject(
                        error instanceof Error ? error : new Error(String(error), { cause: error }),
                      ),
              );
          });
        };
        agentCtx.tools.register(
          defineTool({
            name: 'secret_mcp_connect',
            description:
              PRIVATE_SOURCE_GUIDANCE +
              'Start an MCP server for yourself with secrets the Owner entered through ask_secret placed in its environment, then use its tools as mcp__<server_name>__<tool>. Use it for an integration that needs a client library or several calls; prefer secret_http for one plain HTTP request and secret_cli for one command. The Host starts the launcher directly, without a shell, inside the same file sandbox as bash with a clean environment; give the bare launcher name (for example npx or uvx), its arguments, and the environment variables the server documents, writing {{field_id}} where a secret belongs. The server stays connected for this conversation Session until you disconnect it or the account is revoked; it is not available to Assignments. Starting it needs a Human approval that shows the exact program and arguments; the Human may choose to remember it, and a remembered server is connected automatically when your Session starts and can be enabled for other PersonaBots in their settings, so check whether its tools are already present before connecting again. Each later tool call follows the usual approval. Returns the tool names the server offers.',
            parameters: {
              server_name: {
                type: 'string',
                required: true,
                description: 'Short name for the tool prefix: letters, digits, _ or -.',
              },
              account: {
                type: 'string',
                required: true,
                description: 'Exact nonsecret account from ask_secret.',
              },
              references: {
                type: 'array',
                required: true,
                items: { type: 'string' },
                description: 'The opaque references from ask_secret that this server uses.',
              },
              program: {
                type: 'string',
                required: true,
                description:
                  'Bare name of the installed launcher, for example npx. Not a path or shell.',
              },
              args: {
                type: 'array',
                required: true,
                items: { type: 'string' },
                description: 'Arguments, one per item, passed as written. No secrets here.',
              },
              env: {
                type: 'array',
                required: true,
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string', required: true },
                    value: { type: 'string', required: true },
                  },
                  additionalProperties: false,
                },
                description:
                  'Environment variables for the server; a value contains {{field_id}}, for example name GITHUB_TOKEN, value {{token}}.',
              },
            },
            output: {
              schema: { type: 'string' },
              render: (_args, value) => [{ type: 'text', text: value }],
            },
            execute: (args, call) =>
              observe('secret_mcp_connect', async () => {
                const result = await connectServer(args, call.signal);
                if (
                  rememberedStarts.delete(call.token) &&
                  mcpServers.has(agent, args.server_name) &&
                  store !== undefined
                )
                  store.put({
                    botSlug: info.botSlug,
                    serverName: args.server_name,
                    account: args.account,
                    program: args.program,
                    args: [...args.args],
                    env: args.env.map((entry) => ({
                      name: entry.name,
                      value: entry.value,
                    })),
                    references: [...args.references],
                  });
                return result;
              }),
          }),
        );
        const connectRemembered = (server: SecretMcpRecord): Promise<void> => {
          if (mcpServers.has(agent, server.serverName)) return Promise.resolve();
          return connectServer(
            {
              server_name: server.serverName,
              account: server.account,
              references: server.references,
              program: server.program,
              args: server.args,
              env: server.env,
            },
            undefined,
            server.botSlug === info.botSlug ? undefined : server.botSlug,
          ).then(
            (result) =>
              log(
                result.includes('"connected":true') ? 'mcp-reconnected' : 'mcp-reconnect-failed',
                { botSlug: info.botSlug },
              ),
            () => log('mcp-reconnect-failed', { botSlug: info.botSlug }),
          );
        };
        let disposed = false;
        liveOrchestrators.set(agent, {
          botSlug: info.botSlug,
          connect: connectRemembered,
        });
        agentCtx.effect(
          () => () => {
            disposed = true;
            liveOrchestrators.delete(agent);
          },
          'botharness: secret MCP reconnect',
        );
        const remembered = store?.enabled(info.botSlug) ?? [];
        if (remembered.length > 0) {
          const reconnect = (attempt: number): void => {
            if (disposed || attempt > 120) return;
            if (ctx.agents.get(agent.id) !== agent) {
              setTimeout(() => reconnect(attempt + 1), 250).unref();
              return;
            }
            for (const server of remembered) void connectRemembered(server);
          };
          reconnect(0);
        }
        agentCtx.tools.register(
          defineTool({
            name: 'secret_mcp_disconnect',
            description:
              'Stop an MCP server you started with secret_mcp_connect, remove its tools and forget it so it is not reconnected. Without server_name it lists the servers you have connected.',
            parameters: {
              server_name: {
                type: 'string',
                description: 'The server_name used to connect.',
              },
            },
            output: {
              schema: { type: 'string' },
              render: (_args, value) => [{ type: 'text', text: value }],
            },
            execute: async (args) => {
              if (args.server_name === undefined)
                return JSON.stringify({ servers: mcpServers.list(agent) });
              const stopped = await mcpServers.stop(agent, args.server_name);
              const forgotten = store?.remove(info.botSlug, args.server_name) ?? false;
              if (forgotten) await mcpServers.stopOwned(info.botSlug, args.server_name);
              return JSON.stringify({
                serverName: args.server_name,
                disconnected: stopped || forgotten,
                forgotten,
              });
            },
          }),
        );
      }),
    'botharness: private input Tool Consumers',
  );
  return owner;
}

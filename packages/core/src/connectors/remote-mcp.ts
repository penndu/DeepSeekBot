import {
  Client,
  StreamableHTTPClientTransport,
  discoverOAuthServerInfo,
  exchangeAuthorization,
  extractWWWAuthenticateParams,
  refreshAuthorization,
  registerClient,
  selectClientAuthMethod,
  startAuthorization,
  type AuthorizationServerMetadata,
  type OAuthClientInformationMixed,
  type OAuthTokens,
} from '@modelcontextprotocol/client';
import { z } from 'zod';

import {
  dnsLookup,
  fetchImage,
  publicDestination,
  safeImageUrl,
  type HostLookup,
} from './images.js';

export const MCP_REGISTRY = 'https://registry.modelcontextprotocol.io/v0';

const TOOL_PAGES = 20;

export interface McpConnection {
  url: string;
  headers: Record<string, string>;
}

export async function withMcpClient<T>(
  connection: McpConnection,
  signal: AbortSignal,
  run: (client: Client) => Promise<T>,
): Promise<T> {
  signal.throwIfAborted();
  const transport = new StreamableHTTPClientTransport(new URL(connection.url), {
    requestInit: { headers: connection.headers, redirect: 'error' },
  });
  const client = new Client({ name: 'Tobs', version: '1.0.0' });
  try {
    await client.connect(transport, { signal });
    return await run(client);
  } finally {
    await client.close().catch(() => undefined);
  }
}

export async function listMcpTools(
  client: Client,
  signal?: AbortSignal,
): Promise<Awaited<ReturnType<Client['listTools']>>['tools']> {
  const tools: Awaited<ReturnType<Client['listTools']>>['tools'] = [];
  let cursor: string | undefined;
  for (let page = 0; page < TOOL_PAGES; page += 1) {
    const listed = await client.listTools(
      cursor === undefined ? {} : { cursor },
      signal === undefined ? undefined : { signal },
    );
    tools.push(...listed.tools);
    cursor = listed.nextCursor;
    if (cursor === undefined) break;
  }
  return tools;
}

export interface RemoteMcpOAuth {
  authorizationServer: string;
  metadata?: AuthorizationServerMetadata;
  resource: string;
  scope?: string;
}

export interface RemoteMcpTool {
  name: string;
}

export interface RemoteMcpServerInfo {
  name?: string;
  tools: RemoteMcpTool[];
}

export interface RegistryServer {
  id: string;
  name: string;
  summary: string;
  url: string;
  icon?: string;
  website?: string;
}

export interface RegistryPage {
  servers: RegistryServer[];
  next?: string;
}

export interface RemoteMcpClient {
  discover(url: string): Promise<RemoteMcpOAuth | undefined>;
  register(oauth: RemoteMcpOAuth, redirectUri: string): Promise<OAuthClientInformationMixed>;
  authorize(
    oauth: RemoteMcpOAuth,
    client: OAuthClientInformationMixed,
    redirectUri: string,
    state: string,
  ): Promise<{ url: string; verifier: string }>;
  exchange(
    oauth: RemoteMcpOAuth,
    client: OAuthClientInformationMixed,
    input: { code: string; iss?: string; verifier: string; redirectUri: string },
  ): Promise<OAuthTokens>;
  refresh(
    oauth: RemoteMcpOAuth,
    client: OAuthClientInformationMixed,
    refreshToken: string,
  ): Promise<OAuthTokens>;
  revoke(
    oauth: RemoteMcpOAuth,
    client: OAuthClientInformationMixed,
    token: { value: string; type: 'access_token' | 'refresh_token' },
  ): Promise<void>;
  inspect(url: string, token?: string): Promise<RemoteMcpServerInfo>;
  image(url: string): Promise<string | undefined>;
  registry(query: string, cursor?: string): Promise<RegistryPage>;
}

const remoteSchema = z.object({
  type: z.string(),
  url: z.string(),
  headers: z
    .array(z.object({ name: z.string(), isRequired: z.boolean().nullish() }).passthrough())
    .nullish(),
});

const registrySchema = z.object({
  servers: z.array(
    z.object({
      server: z.object({
        name: z.string().min(1),
        title: z.string().nullish(),
        description: z.string().nullish(),
        websiteUrl: z.string().nullish(),
        icons: z.array(z.object({ src: z.string() }).passthrough()).nullish(),
        remotes: z.array(remoteSchema).nullish(),
      }),
      _meta: z
        .object({
          'io.modelcontextprotocol.registry/official': z
            .object({ status: z.string().nullish(), isLatest: z.boolean().nullish() })
            .passthrough()
            .nullish(),
        })
        .passthrough()
        .nullish(),
    }),
  ),
  metadata: z.object({ nextCursor: z.string().nullish() }).passthrough().nullish(),
});

export function remoteMcpUrl(value: string): URL | undefined {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return undefined;
  }
  if (url.username !== '' || url.password !== '') return undefined;
  if (url.protocol === 'https:') return url;
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  return url.protocol === 'http:' && loopback ? url : undefined;
}

function pick(server: z.infer<typeof registrySchema>['servers'][number]['server']) {
  for (const remote of server.remotes ?? []) {
    if (remote.type !== 'streamable-http') continue;
    if ((remote.headers ?? []).some((header) => header.isRequired === true)) continue;
    if (remote.url.includes('{')) continue;
    const url = remoteMcpUrl(remote.url);
    if (url !== undefined && url.protocol === 'https:') return url.href;
  }
  return undefined;
}

async function challenge(
  fetchImpl: typeof fetch,
  url: string,
  clientName: string,
): Promise<{ resourceMetadataUrl?: URL; scope?: string }> {
  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 0,
        method: 'initialize',
        params: {
          protocolVersion: '2025-11-25',
          capabilities: {},
          clientInfo: { name: clientName, version: '1.0.0' },
        },
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    await response.body?.cancel().catch(() => undefined);
    if (response.status !== 401) return {};
    const { resourceMetadataUrl, scope } = extractWWWAuthenticateParams(response);
    return {
      ...(resourceMetadataUrl === undefined ? {} : { resourceMetadataUrl }),
      ...(scope === undefined ? {} : { scope }),
    };
  } catch {
    return {};
  }
}

export function createRemoteMcpClient(
  options: {
    fetch?: typeof fetch;
    registry?: string;
    clientName?: string;
    lookup?: HostLookup;
  } = {},
): RemoteMcpClient {
  const fetchImpl = options.fetch ?? fetch;
  const resolve = options.lookup ?? dnsLookup;
  const registry = (options.registry ?? MCP_REGISTRY).replace(/\/$/, '');
  const clientName = options.clientName ?? 'Tobs';
  return {
    async discover(url) {
      const challenged = await challenge(fetchImpl, url, clientName);
      let info: Awaited<ReturnType<typeof discoverOAuthServerInfo>>;
      try {
        info = await discoverOAuthServerInfo(url, {
          fetchFn: fetchImpl,
          ...(challenged.resourceMetadataUrl === undefined
            ? {}
            : { resourceMetadataUrl: challenged.resourceMetadataUrl }),
        });
      } catch {
        return undefined;
      }
      if (info.authorizationServerMetadata === undefined && info.resourceMetadata === undefined)
        return undefined;
      const scopes = info.resourceMetadata?.scopes_supported ?? challenged.scope?.split(' ');
      return {
        authorizationServer: String(info.authorizationServerUrl),
        ...(info.authorizationServerMetadata === undefined
          ? {}
          : { metadata: info.authorizationServerMetadata }),
        resource: info.resourceMetadata?.resource ?? url,
        ...(scopes !== undefined && scopes.length > 0 ? { scope: scopes.join(' ') } : {}),
      };
    },
    async register(oauth, redirectUri) {
      return registerClient(oauth.authorizationServer, {
        ...(oauth.metadata === undefined ? {} : { metadata: oauth.metadata }),
        clientMetadata: {
          client_name: clientName,
          redirect_uris: [redirectUri],
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          token_endpoint_auth_method: 'none',
          ...(oauth.scope === undefined ? {} : { scope: oauth.scope }),
        },
        fetchFn: fetchImpl,
      });
    },
    async authorize(oauth, client, redirectUri, state) {
      const started = await startAuthorization(oauth.authorizationServer, {
        ...(oauth.metadata === undefined ? {} : { metadata: oauth.metadata }),
        clientInformation: client,
        redirectUrl: redirectUri,
        state,
        resource: new URL(oauth.resource),
        ...(oauth.scope === undefined ? {} : { scope: oauth.scope }),
      });
      return { url: started.authorizationUrl.href, verifier: started.codeVerifier };
    },
    exchange(oauth, client, input) {
      return exchangeAuthorization(oauth.authorizationServer, {
        ...(oauth.metadata === undefined ? {} : { metadata: oauth.metadata }),
        clientInformation: client,
        authorizationCode: input.code,
        ...(input.iss === undefined ? {} : { iss: input.iss }),
        codeVerifier: input.verifier,
        redirectUri: input.redirectUri,
        resource: new URL(oauth.resource),
        fetchFn: fetchImpl,
      });
    },
    refresh(oauth, client, refreshToken) {
      return refreshAuthorization(oauth.authorizationServer, {
        ...(oauth.metadata === undefined ? {} : { metadata: oauth.metadata }),
        clientInformation: client,
        refreshToken,
        resource: new URL(oauth.resource),
        fetchFn: fetchImpl,
      });
    },
    async revoke(oauth, client, token) {
      const metadata = oauth.metadata;
      if (
        metadata === undefined ||
        !('revocation_endpoint' in metadata) ||
        typeof metadata.revocation_endpoint !== 'string'
      )
        return;
      const url = new URL(metadata.revocation_endpoint);
      if (url.protocol !== 'https:') throw new Error('Insecure MCP revocation endpoint');
      const method = selectClientAuthMethod(
        client,
        metadata.token_endpoint_auth_methods_supported ?? [],
      );
      const headers = new Headers({ 'Content-Type': 'application/x-www-form-urlencoded' });
      const body = new URLSearchParams({ token: token.value, token_type_hint: token.type });
      if (method === 'client_secret_basic') {
        if (!client.client_secret) throw new Error('Missing MCP client secret');
        headers.set(
          'Authorization',
          `Basic ${btoa(`${client.client_id}:${client.client_secret}`)}`,
        );
      } else {
        body.set('client_id', client.client_id);
        if (method === 'client_secret_post' && client.client_secret)
          body.set('client_secret', client.client_secret);
      }
      const response = await fetchImpl(url, {
        method: 'POST',
        headers,
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      await response.body?.cancel().catch(() => undefined);
      if (!response.ok) throw new Error('MCP token revocation rejected');
    },
    async inspect(url, token) {
      const client = new Client({ name: clientName, version: '1.0.0' });
      const transport = new StreamableHTTPClientTransport(new URL(url), {
        fetch: fetchImpl,
        ...(token === undefined
          ? {}
          : { requestInit: { headers: { Authorization: `Bearer ${token}` } } }),
      });
      await client.connect(transport);
      try {
        const tools: RemoteMcpTool[] = (await listMcpTools(client)).map((tool) => ({
          name: tool.name,
        }));
        const name = client.getServerVersion()?.title ?? client.getServerVersion()?.name;
        return { ...(name === undefined ? {} : { name }), tools };
      } finally {
        await client.close().catch(() => undefined);
      }
    },
    async image(url) {
      const safe = safeImageUrl(url);
      if (safe === undefined || !(await publicDestination(safe, resolve))) return undefined;
      return fetchImage(fetchImpl, safe.href);
    },
    async registry(query, cursor) {
      const params = new URLSearchParams({ limit: '30', version: 'latest' });
      if (query.trim() !== '') params.set('search', query.trim().slice(0, 80));
      if (cursor !== undefined) params.set('cursor', cursor);
      const response = await fetchImpl(`${registry}/servers?${params}`, {
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error(`MCP Registry answered ${response.status}`);
      const body = registrySchema.parse(await response.json());
      const servers: RegistryServer[] = [];
      for (const entry of body.servers) {
        const official = entry._meta?.['io.modelcontextprotocol.registry/official'];
        if (
          official?.status !== undefined &&
          official.status !== null &&
          official.status !== 'active'
        )
          continue;
        const url = pick(entry.server);
        if (url === undefined) continue;
        const icon = entry.server.icons?.map((item) => safeImageUrl(item.src)).find(Boolean);
        const website =
          entry.server.websiteUrl === undefined || entry.server.websiteUrl === null
            ? undefined
            : safeImageUrl(entry.server.websiteUrl);
        servers.push({
          id: entry.server.name,
          name: (
            entry.server.title ??
            entry.server.name.split('/').pop() ??
            entry.server.name
          ).slice(0, 80),
          summary: (entry.server.description ?? '').slice(0, 200),
          url,
          ...(icon === undefined ? {} : { icon: icon.href }),
          ...(website === undefined ? {} : { website: website.href }),
        });
      }
      const next = body.metadata?.nextCursor;
      return { servers, ...(next ? { next } : {}) };
    },
  };
}

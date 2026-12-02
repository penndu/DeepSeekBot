import type {} from '../../core/src/channels/resource-events.js';
import { coalesce } from '../../core/src/kernel/coalesce.js';
import { BROWSER_TOOLS, browserToolName } from './tool/catalog.js';
import { stampReleaseComponent } from '../../core/src/release/component.js';
import { browserApprovalAccess } from './approval-access.js';
import { createDeviceApprovalScope } from '../../core/src/workspaces/device-approval.js';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';

import type { Context } from '@deepseek-ai/cordis';
import { browserComputerDesktop } from './computer-desktop.js';
import { LocalVideoError } from '../../computer/src/local-video-contract.js';
import { createBrowserConfig, type BrowserConfig } from './browser-config.js';
import { createBrowserInteractionHandlers } from './browser-interaction-http.js';
import { registerBrowserViewer, type BrowserViewerHost } from './viewer.js';
import {
  LOCAL_VIEWER_PREFIX,
  createLocalViewerActions,
  localViewerUrl,
  registerLocalViewer,
} from './viewer-local.js';
import { createTakeoverService } from './takeover.js';
import { createProfileControl } from './profile-control.js';
import { registerProfileHttp } from './profile-http.js';
import { createDailyControl } from './daily.js';
import { createBorrowService } from './borrow.js';
import { registerBorrowHttp } from './borrow-http.js';

import { createBrowserDiagnostics, toLogEntry } from './diagnostics.js';
import { CHROME_LIB_PACKAGES } from './runtime/provision.js';
import {
  createSpawnRunner,
  installSystemPackages,
  systemInstallAccess,
  type SystemInstallAccess,
} from '../../core/src/system/system-packages.js';
import { openLogDatabase, type LogDatabase } from '../../core/src/logs/log-db.js';
import { detectTailnetAddress } from '../../core/src/devices/routes.js';
import { createTailscaleCommands } from '../../core/src/devices/tailscale-process.js';
import { injectViewerAdmission } from '../../core/src/http/viewer-admission.js';
import {
  createSelkiesWebRtc,
  refuseWebRtcUpgrade,
  type SelkiesWebRtc,
} from '../../core/src/http/selkies-webrtc.js';
import { type BrowserViewerRegistration, createBotBrowserRuntimes } from './runtimes.js';
import {
  browserToolNames,
  createBrowserToolProvider,
  formatAudit,
  ownsBrowserTool,
} from './tool/provider.js';

export const name = 'botharness-browser';
stampReleaseComponent(apply, import.meta.url);

export const { DEFAULT_CONFIG, Config } = createBrowserConfig();
export type { BrowserConfig } from './browser-config.js';

interface HostConnectionLike {
  readonly fetch: {
    register(route: {
      readonly path: string;
      readonly methods: readonly string[];
      readonly requestBody: 'buffered';
      readonly fetch: (request: Request) => Promise<Response>;
    }): () => void;
  };
}

export function profileDirectory(): string {
  const home = process.env.DSH_HOME?.trim() ?? '';
  const root = home === '' ? join(homedir(), '.botharness') : join(home, 'botharness');
  return join(root, 'browser');
}

export function pinnedBrowserDirectory(): string {
  const home = process.env.DSH_HOME?.trim() ?? '';
  const root = home === '' ? join(homedir(), '.botharness') : join(home, 'botharness');
  return join(root, 'browser-chromium');
}

export function apply(
  ctx: Context,
  config: Omit<BrowserConfig, 'target' | 'localDriver' | 'containerDriver'> & {
    localDriver?: 'current' | 'agent-browser' | { get(): 'current' | 'agent-browser' };
    containerDriver?: 'current' | 'agent-browser' | { get(): 'current' | 'agent-browser' };
    target?:
      | 'local'
      | 'container'
      | 'extension'
      | 'daily-control'
      | 'profile-control'
      | { get(): 'local' | 'container' | 'extension' | 'daily-control' | 'profile-control' };
  },
): void {
  if (!config.enabled) return;

  const tailscale = createTailscaleCommands();
  ctx.effect(() => tailscale.close, 'botharness-browser: Tailscale probes');
  const observationChanged = coalesce(() => ctx.get('botharnessResourcePublisher')?.('browser'), {
    delayMs: 25,
    maxWaitMs: 1_000,
  });
  ctx.effect(() => observationChanged.cancel, 'botharness-browser: observation notifications');

  let logDb: LogDatabase | undefined;
  try {
    const home = process.env.DSH_HOME?.trim();
    logDb =
      home === undefined || home === ''
        ? undefined
        : openLogDatabase({ dir: join(home, 'botharness') });
  } catch {
    logDb = undefined;
  }
  const diagnostics = createBrowserDiagnostics(undefined, {
    write: (event) => {
      logDb?.write(toLogEntry(event, 'browser', 'profile-shared'));
    },
  });

  const coreLookup = (): { registry?: unknown; ownership?: unknown } | undefined =>
    ctx.get('botharness') as unknown as { registry?: unknown; ownership?: unknown } | undefined;
  const target = (): 'local' | 'container' | 'extension' | 'daily-control' | 'profile-control' =>
    (typeof config.target === 'object' ? config.target.get() : config.target) ?? 'local';
  const localDriver = (): 'current' | 'agent-browser' =>
    (typeof config.localDriver === 'object' ? config.localDriver.get() : config.localDriver) ??
    'current';
  const containerDriver = (): 'current' | 'agent-browser' =>
    (typeof config.containerDriver === 'object'
      ? config.containerDriver.get()
      : config.containerDriver) ?? 'current';
  const driver = (): 'current' | 'agent-browser' =>
    target() === 'container' ? containerDriver() : localDriver();
  const computerDesktop = browserComputerDesktop(() => ctx.get('botharnessComputerTools'), target);
  let revision = 0;
  const registrationScopes = new WeakMap<AbortSignal, number>();
  let registrationRevision = 0;
  const botRevisions = new Map<string, number>();
  const previewScope = (slug: string): string =>
    `${authorizationScope()}:${botRevisions.get(slug) ?? 0}`;
  const authorizationScope = (sessionId?: string): string => {
    const signal = sessionId === undefined ? undefined : provider.executionSignal(sessionId);
    if (signal !== undefined && !registrationScopes.has(signal))
      registrationScopes.set(signal, ++registrationRevision);
    return `${target()}:${driver()}:${revision}:${borrow.revision}:${daily.revision}:${profile.revision}:${signal === undefined ? '' : registrationScopes.get(signal)}`;
  };
  const connectionEpoch = randomUUID();
  const savedTargetScope = createDeviceApprovalScope(
    join(profileDirectory(), 'approval-target.json'),
    () => JSON.stringify([target(), driver(), config.browserPath.trim()]),
  );
  const sessionOwner = (sessionId: string) =>
    (
      coreLookup()?.ownership as
        | { resolve(id: string): { botSlug: string } | undefined }
        | undefined
    )?.resolve(sessionId);
  const approvalScope = (sessionId: string): string => {
    const owner = sessionOwner(sessionId);
    if (!owner) throw new Error('Browser approval requires current Session ownership');
    const selected = target();
    return JSON.stringify([
      savedTargetScope.current(),
      runtimes.profileOf(owner.botSlug),
      selected === 'profile-control' ? profile.authorizationIdentity() : '',
      selected === 'extension' || selected === 'daily-control'
        ? [connectionEpoch, borrow.revision, daily.revision]
        : '',
    ]);
  };
  let switching: Promise<void> = Promise.resolve();
  let registerViewer: BrowserViewerRegistration | undefined;
  const webrtcCalls = new Map<string, { calls: SelkiesWebRtc; touch: () => void }>();
  injectViewerAdmission(ctx, (viewerCtx, rejection) => {
    const webServer = (viewerCtx as unknown as { webServer: BrowserViewerHost }).webServer;
    registerViewer = (prefix, upstream, container, touch) => {
      const release = registerBrowserViewer({
        host: webServer,
        prefix,
        upstream,
        rejection,
      });
      const viewer = prefix.slice(prefix.lastIndexOf('/') + 1);
      const calls = createSelkiesWebRtc({
        label: `browser viewer=${viewer}`,
        upstream,
        container: () => container,
        tailnetAddress: () => detectTailnetAddress(tailscale),
        log: (detail) => diagnostics.record('lifecycle', detail),
      });
      const entry = { calls, touch };
      webrtcCalls.set(viewer, entry);
      return () => {
        if (webrtcCalls.get(viewer) === entry) webrtcCalls.delete(viewer);
        void calls.close();
        release();
      };
    };
    const signaling = webServer.registerUpgrade({
      path: '/api/browser/webrtc/signaling',
      handler(request, socket, head) {
        const headers = new Headers();
        for (const [key, value] of Object.entries(request.headers))
          if (typeof value === 'string') headers.set(key, value);
        if (rejection(headers) !== undefined) {
          socket.destroy();
          return;
        }
        const viewer = new URL(request.url ?? '/', 'http://127.0.0.1').searchParams.get('viewer');
        const entry = viewer === null ? undefined : webrtcCalls.get(viewer);
        if (entry === undefined) {
          refuseWebRtcUpgrade(socket, 'not-running');
          return;
        }
        entry.touch();
        const timer = setInterval(entry.touch, 60_000);
        socket.once('close', () => clearInterval(timer));
        void entry.calls.signal(request, socket, head);
      },
    });
    return () => {
      signaling();
      registerViewer = undefined;
    };
  });
  const runtimes = createBotBrowserRuntimes({
    browserDir: profileDirectory(),
    target: () => (target() === 'container' ? 'container' : 'local'),
    driver,
    onIdleStop: (profile) => provider.invalidateProfile(profile),
    onViewer: (prefix, upstream, container, touch) => {
      if (registerViewer === undefined)
        throw new Error('The Container Browser viewer requires the DSH Web Host');
      return registerViewer(prefix, upstream, container, touch);
    },
    tailnetAddress: () => detectTailnetAddress(tailscale),
    installDir: pinnedBrowserDirectory(),
    ...(config.browserPath.trim() === '' ? {} : { browserPath: config.browserPath.trim() }),
    headless: () => computerDesktop.headless(config.headless),
    foregroundTabs: () => computerDesktop.control() !== undefined,
    onEvent: (detail) => diagnostics.record('lifecycle', detail),
    onObservationChanged: observationChanged.schedule,
    profileOf: (slug) => {
      const registry = coreLookup()?.registry as
        | { get(slug: string): { browserProfile?: string } | undefined }
        | undefined;
      return registry?.get(slug)?.browserProfile ?? '';
    },
  });

  const borrow = createBorrowService({
    enabled: () => target() === 'extension',
    bot: (slug) => {
      const registry = coreLookup()?.registry as
        | { get(slug: string): { browserAccess?: boolean; displayName?: string } | undefined }
        | undefined;
      const bot = registry?.get(slug);
      return bot === undefined
        ? undefined
        : { displayName: bot.displayName ?? slug, browserAccess: bot.browserAccess === true };
    },
    onChange: (slug) => provider.invalidateBot(slug),
    note: (event) => diagnostics.record('lifecycle', event),
  });
  ctx.inject(['webServer'], (borrowCtx) => {
    const host = (borrowCtx as unknown as { webServer: BrowserViewerHost }).webServer;
    return registerBorrowHttp(host, borrow);
  });

  const daily = createDailyControl({
    enabled: () => target() === 'daily-control',
    bot: (slug) => {
      const registry = coreLookup()?.registry as
        | { get(slug: string): { browserAccess?: boolean; displayName?: string } | undefined }
        | undefined;
      const bot = registry?.get(slug);
      return bot === undefined
        ? undefined
        : { displayName: bot.displayName ?? slug, browserAccess: bot.browserAccess === true };
    },
    path: config.browserPath.trim(),
    onChange: (slug) => provider.invalidateBot(slug),
    note: (detail) => diagnostics.record('lifecycle', detail),
  });

  const profile = createProfileControl({
    file: join(profileDirectory(), 'daily-profile-pairing.json'),
    enabled: () => target() === 'profile-control',
    allowed: (slug) =>
      (
        coreLookup()?.registry as
          | { get(slug: string): { browserAccess?: boolean } | undefined }
          | undefined
      )?.get(slug)?.browserAccess === true,
    onChange: () => {
      if (target() !== 'profile-control') return;
      for (const bot of (
        coreLookup()?.registry as { list(): { slug: string }[] } | undefined
      )?.list() ?? [])
        provider.invalidateBot(bot.slug);
    },
    note: (detail) => diagnostics.record('lifecycle', detail),
  });
  ctx.inject(['webServer'], (profileCtx) =>
    registerProfileHttp(
      (profileCtx as unknown as { webServer: BrowserViewerHost }).webServer,
      profile,
    ),
  );

  const takeovers = createTakeoverService();

  const takeoverViewerBase = (slug: string): string | undefined => {
    const runtime = runtimes.for(slug);
    if (!runtime.isRunning()) return undefined;
    return (
      runtime.viewerUrl?.() ??
      (target() === 'local' ? localViewerUrl(slug) : undefined) ??
      undefined
    );
  };

  const provider = createBrowserToolProvider({
    ctx,
    runtimes,
    screenshotDir: join(profileDirectory(), 'screenshots'),
    isAutoAllowed: () => config.autoAllowActions,
    beforeExecution: () =>
      switching.catch(() => {
        throw new Error('Browser cleanup failed; use Stop in the Browser panel to retry');
      }),
    profile: () => (target() === 'profile-control' ? profile : undefined),
    daily: () => (target() === 'daily-control' ? daily : undefined),
    borrowed: () => (target() === 'extension' ? borrow : undefined),
    takeover: () => takeovers,
    takeoverUrlFor: takeoverViewerBase,
    desktopControl: computerDesktop.control,
    runDesktopOperation: computerDesktop.run,
    audit: (event) => diagnostics.record('browser-action', formatAudit(event)),
    note: (detail) => diagnostics.record('lifecycle', detail),
    onObservationChanged: observationChanged.schedule,
    onInvalidate: (slug) => botRevisions.set(slug, (botRevisions.get(slug) ?? 0) + 1),
    onActivity: (slug) => {
      if (target() === 'local' || target() === 'container') runtimes.touch(slug);
    },
    core: () => {
      const core = coreLookup();
      return {
        registry: core?.registry as never,
        ownership: core?.ownership as never,
      };
    },
  });
  ctx.provide('botharnessBrowserTools', {
    reconcileBot: (slug: string) => {
      if (
        !(
          (
            coreLookup()?.registry as
              | { get(slug: string): { browserAccess?: boolean } | undefined }
              | undefined
          )?.get(slug)?.browserAccess === true
        )
      ) {
        borrow.returnBot(slug);
        daily.returnBot(slug);
        profile.returnBot(slug);
      }
      return provider.reconcileBot(slug);
    },
    resetBot: (slug: string) => {
      const started = Date.now();
      daily.returnBot(slug);
      profile.returnBot(slug);
      provider.invalidateBot(slug);
      diagnostics.record(
        'lifecycle',
        `initiator=profile-assignment phase=reset-tabs slug=${slug} durationMs=${Date.now() - started}`,
      );
    },
    ownsTool: (name: string) => ownsBrowserTool(name),
    isTakeover: (slug: string) => provider.isTakeover(slug),
    sharesLocalDesktop: () => computerDesktop.control() !== undefined,
    executionSignal: (sessionId: string) => provider.executionSignal(sessionId),
    needsAuthorization: (sessionId: string) => provider.needsAuthorization(sessionId),
    authorizationScope,
    approvalScope,
    approvalAccess: (sessionId: string) => {
      const owner = sessionOwner(sessionId);
      return owner && browserApprovalAccess(target(), () => runtimes.profileOf(owner.botSlug));
    },
    authorizeCall: (token: symbol, authorized: () => boolean) =>
      provider.authorizeCall(token, authorized),
    markAuthorized: (sessionId: string, expectedScope?: string) => {
      if (expectedScope !== undefined && expectedScope !== authorizationScope(sessionId))
        return false;
      provider.markAuthorized(sessionId);
      return true;
    },
  });
  const viewerOptions = {
    runtimes,
    currentTab: (slug: string) => provider.currentTab(slug),
    isTakeover: (slug: string) => provider.isTakeover(slug),
    touch: (slug: string) => {
      runtimes.touch(slug);
      provider.touch(slug);
    },
    hasAccess: (slug: string) =>
      (
        coreLookup()?.registry as
          | { get(slug: string): { browserAccess?: boolean } | undefined }
          | undefined
      )?.get(slug)?.browserAccess === true,
    note: (detail: string) => diagnostics.record('lifecycle', detail),
    takeover: takeovers,
  };
  const viewerActions = createLocalViewerActions(viewerOptions);
  ctx.effect(() => () => void viewerActions.close(), 'botharness-browser: viewer frame feeds');
  injectViewerAdmission(ctx, (localViewerCtx, rejection) => {
    const webServer = (localViewerCtx as unknown as { webServer: BrowserViewerHost }).webServer;
    const release = registerLocalViewer({
      ...viewerOptions,
      host: webServer,
      actions: viewerActions,
      rejection,
    });
    diagnostics.record('lifecycle', `local viewer ready prefix=${LOCAL_VIEWER_PREFIX}`);
    return release;
  });
  ctx.on('loader/volatile-update', (paths) => {
    if (
      !paths.some(
        (path) =>
          path[0] === 'target' || path[0] === 'localDriver' || path[0] === 'containerDriver',
      )
    )
      return;
    revision += 1;
    savedTargetScope.invalidate();
    borrow.clear();
    daily.clear();
    profile.clear();
    provider.resetRuntime();
    switching = switching.catch(() => undefined).then(() => runtimes.stopAll());
    void switching
      .then(() => provider.reconcileAll())
      .finally(observationChanged.schedule)
      .catch((error: unknown) =>
        diagnostics.record(
          'lifecycle',
          `initiator=target-switch phase=refused detail=${String(error).slice(0, 200)}`,
        ),
      );
  });
  ctx.inject(['botharness'], (coreCtx) => {
    const core = (
      coreCtx as unknown as {
        botharness?: {
          contributeBotAgentSetup?: (
            contribute: (
              agentCtx: import('@deepseek-ai/cordis').Context,
              agent: { id: unknown },
              info: { botSlug: string; rootRole: string },
            ) => void,
          ) => () => void;
          hostTools?: Set<string>;
          registry?: { get(slug: string): { browserAccess?: boolean } | undefined };
          contributeEngineTools?: (
            source: (info: { botSlug: string }) => readonly {
              name: string;
              description: string;
              inputSchema: Record<string, unknown>;
              run(args: Record<string, unknown>, signal: AbortSignal): Promise<unknown>;
            }[],
          ) => () => void;
        };
      }
    ).botharness;
    const remove = core?.contributeBotAgentSetup?.((agentCtx, agent, info) => {
      provider.attachAgent(agentCtx, String(agent.id), info);
    });
    const removeEngineTools = core?.contributeEngineTools?.(({ botSlug }) =>
      core.registry?.get(botSlug)?.browserAccess === true
        ? BROWSER_TOOLS.map((spec) => ({
            name: browserToolName(spec.raw),
            description: spec.description,
            inputSchema: spec.inputSchema as Record<string, unknown>,
            run: async (args: Record<string, unknown>, signal: AbortSignal) => {
              runtimes.touch(botSlug);
              await switching;
              return provider.runDirect(botSlug, spec.raw, args, signal);
            },
          }))
        : [],
    );
    for (const name of browserToolNames()) core?.hostTools?.add(name);
    return () => {
      remove?.();
      removeEngineTools?.();
      for (const name of browserToolNames()) core?.hostTools?.delete(name);
    };
  });
  ctx.effect(
    () => () => {
      borrow.dispose();
      daily.clear();
      profile.dispose();
      void provider.dispose();
    },
    'botharness-browser: tool provider',
  );

  const idleMs = Math.max(1, config.idleStopMinutes) * 60_000;
  ctx.effect(() => {
    const timer = setInterval(() => {
      switching = switching
        .catch(async () => {
          revision += 1;
          provider.resetRuntime();
          await runtimes.stopAll();
          await provider.reconcileAll();
        })
        .then(async () => {
          await provider.closeIdleTabs(idleMs);
          await runtimes.closeIdle(idleMs);
        });
      void switching.catch((error: unknown) =>
        diagnostics.record(
          'lifecycle',
          `initiator=idle phase=refused detail=${String(error).slice(0, 200)}`,
        ),
      );
    }, 30_000);
    return () => clearInterval(timer);
  }, 'botharness-browser: idle stop');

  const packageRunner = createSpawnRunner();
  let installAccess: Promise<SystemInstallAccess> | undefined;
  let packageInstall:
    | {
        state: 'installing' | 'installed' | 'failed';
        packages: readonly string[];
        percent: number;
        text: string;
      }
    | undefined;

  ctx.inject(['connection'], (connectionCtx) => {
    const connection = (connectionCtx as unknown as { connection: HostConnectionLike }).connection;
    const json = (value: unknown, status = 200): Response =>
      Response.json(value as Record<string, unknown>, { status });

    const interaction = createBrowserInteractionHandlers({
      json,
      target,
      diagnostics,
      runtimes,
      provider,
      switching: () => switching,
      previewScope,
      profile,
      daily,
      borrow,
      profileDirectory,
      observationChanged,
    });

    connectionCtx.effect(
      () =>
        connection.fetch.register({
          path: '/api/browser/webrtc',
          methods: ['GET'],
          requestBody: 'buffered',
          fetch: async (request: Request): Promise<Response> => {
            const viewer = new URL(request.url).searchParams.get('viewer') ?? '';
            const entry = webrtcCalls.get(viewer);
            return json({
              viewer,
              signaling: `/api/browser/webrtc/signaling?viewer=${encodeURIComponent(viewer)}`,
              ...(entry === undefined
                ? { available: false, code: 'not-running', fallback: 'websocket' }
                : await entry.calls.status()),
            });
          },
        }),
      'botharness-browser: WebRTC status route',
    );

    for (const action of ['pair', 'forget'] as const) {
      connectionCtx.effect(
        () =>
          connection.fetch.register({
            path: `/api/browser/profile/${action}`,
            methods: ['POST'],
            requestBody: 'buffered',
            async fetch() {
              try {
                return json({
                  ok: true,
                  ...(action === 'pair' ? await profile.pair() : (await profile.forget(), {})),
                });
              } catch {
                return json({ ok: false, error: 'Chrome Profile pairing unavailable' }, 409);
              }
            },
          }),
        `botharness-browser: profile ${action}`,
      );
    }

    for (const action of ['connect', 'grant', 'return'] as const) {
      connectionCtx.effect(
        () =>
          connection.fetch.register({
            path: `/api/browser/daily/${action}`,
            methods: ['POST'],
            requestBody: 'buffered',
            async fetch(request) {
              try {
                const body = (await request.json()) as { slug?: unknown };
                if (typeof body.slug !== 'string' || body.slug === '')
                  throw new Error('PersonaBot is required');
                await switching;
                if (action === 'connect') daily.connect(body.slug);
                else if (action === 'grant') await daily.grant(body.slug);
                else daily.returnBot(body.slug);
                return json({ ok: true });
              } catch (error) {
                return json(
                  {
                    ok: false,
                    error:
                      error instanceof Error ? error.message : 'Daily Browser operation failed',
                  },
                  409,
                );
              }
            },
          }),
        `botharness-browser: daily ${action}`,
      );
    }

    for (const action of ['pair', 'return'] as const) {
      connectionCtx.effect(
        () =>
          connection.fetch.register({
            path: `/api/browser/borrow/${action}`,
            methods: ['POST'],
            requestBody: 'buffered',
            async fetch(request) {
              try {
                const body = (await request.json()) as { slug?: unknown };
                if (typeof body.slug !== 'string' || body.slug === '')
                  throw new Error('PersonaBot is required');
                await switching;
                if (action === 'return') {
                  borrow.returnBot(body.slug);
                  return json({ ok: true });
                }
                return json({ ok: true, ...borrow.pair(body.slug) });
              } catch (error) {
                return json(
                  { ok: false, error: error instanceof Error ? error.message : 'Pairing failed' },
                  409,
                );
              }
            },
          }),
        `botharness-browser: borrowed ${action}`,
      );
    }

    const openRoute = {
      path: '/api/browser/open',
      methods: ['POST'] as const,
      requestBody: 'buffered' as const,
      fetch: interaction.open,
    };
    const installRoute = {
      path: '/api/browser/install-packages',
      methods: ['GET', 'POST'] as const,
      requestBody: 'buffered' as const,
      fetch: async (request: Request): Promise<Response> => {
        if (request.method === 'GET') {
          installAccess ??= systemInstallAccess(packageRunner);
          return json({ ok: true, access: await installAccess, ...(packageInstall ?? {}) });
        }
        let body: { authorize?: unknown; packages?: unknown } = {};
        try {
          body = (await request.json()) as typeof body;
        } catch {
          void 0;
        }
        if (body.authorize !== true)
          return json(
            { ok: false, code: 'authorize-required', error: 'explicit authorization required' },
            400,
          );
        const packages = Array.isArray(body.packages)
          ? body.packages.filter((name): name is string => typeof name === 'string')
          : [];
        if (packages.length === 0 || packages.some((name) => !CHROME_LIB_PACKAGES.has(name)))
          return json({ ok: false, code: 'packages-invalid', error: 'unknown packages' }, 400);
        if (packageInstall?.state === 'installing')
          return json({ ok: false, code: 'install-running', error: 'an install is running' }, 409);
        installAccess ??= systemInstallAccess(packageRunner);
        const access = await installAccess;
        if (access === 'none')
          return json(
            { ok: false, code: 'needs-administrator', error: 'administrator rights required' },
            403,
          );
        const started = Date.now();
        packageInstall = { state: 'installing', packages, percent: 0, text: '' };
        diagnostics.record(
          'lifecycle',
          `install-packages start packages=${packages.join(',')} access=${access}`,
        );
        void installSystemPackages({
          packages,
          access,
          runner: packageRunner,
          onProgress: (progress) => {
            packageInstall = { state: 'installing', packages, ...progress };
          },
        })
          .then(() => {
            packageInstall = { state: 'installed', packages, percent: 100, text: '' };
            diagnostics.record(
              'lifecycle',
              `install-packages done durationMs=${String(Date.now() - started)}`,
            );
          })
          .catch((error: unknown) => {
            const detail = error instanceof Error ? error.message : String(error);
            packageInstall = {
              state: 'failed',
              packages,
              percent: packageInstall?.percent ?? 0,
              text: detail,
            };
            diagnostics.record('lifecycle', `install-packages refused detail=${detail}`);
          });
        return json({ ok: true, started: true });
      },
    };
    connectionCtx.effect(
      () => connection.fetch.register(installRoute),
      'botharness-browser: install-packages route',
    );

    connectionCtx.effect(
      () => connection.fetch.register(openRoute),
      'botharness-browser: open route',
    );

    const observationRoute = {
      path: '/api/browser/observation',
      methods: ['GET'] as const,
      requestBody: 'buffered' as const,
      fetch: interaction.observation,
    };
    connectionCtx.effect(
      () => connection.fetch.register(observationRoute),
      'botharness-browser: observation route',
    );

    const takeoverRoute = {
      path: '/api/browser/takeover',
      methods: ['POST'] as const,
      requestBody: 'buffered' as const,
      fetch: interaction.takeover,
    };
    connectionCtx.effect(
      () => connection.fetch.register(takeoverRoute),
      'botharness-browser: takeover route',
    );

    connectionCtx.effect(
      () =>
        connection.fetch.register({
          path: '/api/browser/frame',
          methods: ['GET'],
          requestBody: 'buffered',
          async fetch(request: Request): Promise<Response> {
            const url = new URL(request.url);
            const result = await viewerActions.frame(
              url.searchParams.get('slug') ?? '',
              url.searchParams.get('after'),
            );
            if (result.status === 204) return new Response(null, { status: 204 });
            if (result.status !== 200)
              return json({ ok: false, error: result.error }, result.status);
            const { status: _status, ...frame } = result;
            return json({ ok: true, ...frame });
          },
        }),
      'botharness-browser: frame route',
    );

    connectionCtx.effect(
      () =>
        connection.fetch.register({
          path: '/api/browser/input',
          methods: ['POST'],
          requestBody: 'buffered',
          async fetch(request: Request): Promise<Response> {
            let body: Record<string, unknown> = {};
            try {
              const value = (await request.json()) as unknown;
              if (typeof value === 'object' && value !== null)
                body = value as Record<string, unknown>;
            } catch {
              return json({ ok: false, error: 'invalid input' }, 400);
            }
            const slug = typeof body['slug'] === 'string' ? body['slug'] : '';
            const result = await viewerActions.input(slug, body);
            if (result.status !== 200)
              return json({ ok: false, error: result.error }, result.status);
            return json({ ok: true, url: result.url, title: result.title });
          },
        }),
      'botharness-browser: input route',
    );

    const stopRoute = {
      path: '/api/browser/stop',
      methods: ['POST'] as const,
      requestBody: 'buffered' as const,
      fetch: async (request: Request): Promise<Response> => {
        let body: { slug?: unknown } = {};
        try {
          body = (await request.json()) as typeof body;
        } catch {
          void 0;
        }
        const slug = typeof body.slug === 'string' ? body.slug : '';
        if (slug === '') return json({ ok: false, error: 'slug is required' }, 400);
        diagnostics.record('lifecycle', `stop requested (panel) slug=${slug}`);
        try {
          const pendingSwitch = switching;
          await pendingSwitch.catch(async () => {
            revision += 1;
            provider.resetRuntime();
            await runtimes.stopAll();
            if (switching === pendingSwitch) {
              switching = Promise.resolve();
              await provider.reconcileAll();
            }
          });
          await switching;
          if (target() === 'profile-control') {
            await profile.forget();
            return json({ ok: true });
          }
          if (target() === 'daily-control') {
            daily.returnBot(slug);
            return json({ ok: true });
          }
          if (target() === 'extension') {
            borrow.returnBot(slug);
            return json({ ok: true });
          }
          provider.invalidateProfile(runtimes.profileOf(slug));
          switching = runtimes.stop(slug);
          await switching;
          provider.resetBot(slug);
          return json({ ok: true });
        } catch (error) {
          return json({ ok: false, error: String(error) }, 500);
        }
      },
    };
    connectionCtx.effect(
      () => connection.fetch.register(stopRoute),
      'botharness-browser: stop route',
    );

    const toolsRoute = {
      path: '/api/browser/tools',
      methods: ['GET'] as const,
      requestBody: 'buffered' as const,
      fetch: async (): Promise<Response> =>
        json({
          ok: true,
          tools: BROWSER_TOOLS.map((spec) => ({
            name: browserToolName(spec.raw),
            description: spec.description,
            inputSchema: spec.inputSchema,
          })),
        }),
    };
    connectionCtx.effect(
      () => connection.fetch.register(toolsRoute),
      'botharness-browser: tool catalog route',
    );

    const toolRoute = {
      path: '/api/browser/tool',
      methods: ['POST'] as const,
      requestBody: 'buffered' as const,
      fetch: async (request: Request): Promise<Response> => {
        let body: { slug?: unknown; tool?: unknown; args?: unknown } = {};
        try {
          body = (await request.json()) as typeof body;
        } catch {
          void 0;
        }
        const slug = typeof body.slug === 'string' ? body.slug : '';
        const tool = typeof body.tool === 'string' ? body.tool : '';
        const args = body.args ?? {};
        if (
          slug === '' ||
          tool === '' ||
          typeof args !== 'object' ||
          args === null ||
          Array.isArray(args)
        )
          return json({ ok: false, error: 'slug, tool and an args object are required' }, 400);
        diagnostics.record('lifecycle', `direct tool slug=${slug} tool=${tool}`);
        runtimes.touch(slug);
        try {
          await switching;
          const result = await provider.runDirect(slug, tool, args as Record<string, unknown>);
          return json({ ok: true, content: result.content });
        } catch (error) {
          return json(
            {
              ok: false,
              ...(LocalVideoError.is(error) ? { code: error.code } : {}),
              error: error instanceof Error ? error.message : String(error),
            },
            409,
          );
        }
      },
    };
    connectionCtx.effect(
      () => connection.fetch.register(toolRoute),
      'botharness-browser: direct tool route',
    );

    const takeoverAuditRoute = {
      path: '/api/browser/takeover/audit',
      methods: ['GET'] as const,
      requestBody: 'buffered' as const,
      fetch: async (request: Request): Promise<Response> => {
        const slug = new URL(request.url).searchParams.get('slug') ?? '';
        if (slug === '') return json({ ok: false, error: 'slug is required' }, 400);
        return json({ ok: true, events: takeovers.audit(slug) });
      },
    };
    connectionCtx.effect(
      () => connection.fetch.register(takeoverAuditRoute),
      'botharness-browser: takeover audit route',
    );

    const takeoverRecordingRoute = {
      path: '/api/browser/takeover/recording',
      methods: ['GET'] as const,
      requestBody: 'buffered' as const,
      fetch: async (request: Request): Promise<Response> => {
        const token = new URL(request.url).searchParams.get('token') ?? '';
        const record = token === '' ? undefined : takeovers.recording(token);
        if (record === undefined) return json({ ok: false, error: 'unknown token' }, 404);
        return json({
          ok: true,
          slug: record.slug,
          state: record.state,
          ...(record.reason === undefined ? {} : { reason: record.reason }),
          createdAt: record.createdAt,
          expiresAt: record.expiresAt,
          ...(record.completedAt === undefined ? {} : { completedAt: record.completedAt }),
          events: record.events,
        });
      },
    };
    connectionCtx.effect(
      () => connection.fetch.register(takeoverRecordingRoute),
      'botharness-browser: takeover recording route',
    );
  });

  ctx.logger.info(`botharness-browser: Bot Browser ready (profile ${profileDirectory()})`);
}
export { discoverBrowserBinary } from './runtime/browser.js';

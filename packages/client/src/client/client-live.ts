import type { Context as ClientContext } from '@deepseek-ai/cordis';
import type { BridgeActions } from './actions.js';
import { mountActivityLive } from './activity-live.js';
import { loadActivitySnapshot, loadJournalPage, type BridgeCall } from './bridge.js';
import { installChannelFollow, mountChannelLive, mountRosterLive } from './channel-live.js';
import { reportFailure } from './diagnostic-log.js';
import { readLocalHostCompatibility } from './host-compatibility.js';
import {
  CHANNEL_REMOTE_DESCRIPTOR,
  COMPANION_REMOTE_DESCRIPTOR,
  createChannelFollow,
  createCompanionSource,
  type CompanionNamespace,
  type CompanionSource,
  createTypedLive,
  SNAPSHOT_REMOTE_DESCRIPTORS,
  type ChannelNamespace,
  type SnapshotNamespace,
} from './live-snapshots.js';
import { deferLiveFallback, installTypedLive } from './messaging-defaults-live.js';
import { loadRosterConfig } from './roster-config.js';
import { migrateLegacyRoster, type RosterMigrationOptions } from './roster-migration.js';
import { store } from './store.js';

interface ClientLiveOptions {
  actions: BridgeActions;
  call: BridgeCall;
  setCompanionSource(source: ((url: string) => CompanionSource) | undefined): void;
}

export function prepareClientLive(ctx: ClientContext, reconnectCompanion: () => void) {
  const release = deferLiveFallback();
  let starting = true;
  let disposed = false;
  let remote: ((url: string) => CompanionSource) | undefined;
  const settle = () => {
    if (disposed) return;
    if (starting) {
      starting = false;
      release();
    }
    reconnectCompanion();
  };
  ctx.effect(() => {
    const timer = setTimeout(() => {
      if (starting) settle();
    }, 10_000);
    return () => {
      disposed = true;
      clearTimeout(timer);
      if (starting) release(false);
    };
  }, 'botharness: wait for the live Remote during startup');
  return {
    companionSource(url: string): CompanionSource {
      if (remote) return remote(url);
      if (starting) return Object.assign(new EventTarget(), { readyState: 0, close() {} });
      return new EventSource(url);
    },
    setCompanionSource(source: typeof remote) {
      remote = source;
      settle();
    },
  };
}

export function mountClientRoster(
  ctx: ClientContext,
  options: ClientLiveOptions &
    Pick<RosterMigrationOptions, 'storage' | 'remapSortModes'> & {
      member: boolean;
    },
): void {
  const { actions, member, storage } = options;
  ctx.effect(() => {
    store.setConfig(loadRosterConfig(storage));
    const controller = new AbortController();
    const { signal } = controller;
    const load = async (): Promise<void> => {
      const compatibility = member ? undefined : await readLocalHostCompatibility(signal);
      if (signal.aborted) return;
      const outcome = await actions.load(signal, compatibility);
      if (signal.aborted || outcome === 'plugin-not-loaded') return;
      mountClientLive(ctx, options);
      const migration = await migrateLegacyRoster(options);
      if (migration === 'migrated') await actions.refreshRoster(signal);
      if (signal.aborted) return;
      await actions.ensureChannelPins();
      if (signal.aborted) return;
      await actions.ensureFlatTopOrder();
    };
    void load();
    return () => controller.abort();
  }, 'botharness: roster load');
}

function mountClientLive(
  ctx: ClientContext,
  { actions, call, setCompanionSource }: ClientLiveOptions,
): void {
  ctx.effect(
    () => (typeof EventSource === 'undefined' ? () => {} : mountChannelLive(store, actions)),
    'botharness: Channel live subscription',
  );
  ctx.effect(
    () => (typeof EventSource === 'undefined' ? () => {} : mountRosterLive(store, actions)),
    'botharness: Roster live subscription',
  );
  ctx.effect(() => {
    let uninstall: (() => void) | undefined;
    let disposed = false;
    const native = ctx.remote as Partial<Pick<typeof ctx.remote, '$mount' | '$stream'>>;
    if (typeof native.$mount !== 'function' || typeof native.$stream !== 'function') {
      setCompanionSource(undefined);
      return () => {};
    }
    const namespace = (): Partial<SnapshotNamespace> => {
      const mounted = ctx.get('remote.botharness') as Partial<SnapshotNamespace> | undefined;
      if (mounted === undefined) throw new Error('botharness live Remote is not mounted');
      return mounted;
    };
    void ctx.remote
      .$mount({
        package: '@botharness/core',
        descriptors: [
          ...SNAPSHOT_REMOTE_DESCRIPTORS,
          CHANNEL_REMOTE_DESCRIPTOR,
          COMPANION_REMOTE_DESCRIPTOR,
        ],
      })
      .then(
        () => {
          if (disposed) return;
          const companion = createCompanionSource(ctx.remote, () => {
            const mounted = namespace() as Partial<CompanionNamespace>;
            if (mounted.followCompanion === undefined)
              throw new Error('botharness live Remote is not mounted');
            return mounted as CompanionNamespace;
          });
          const uninstallTyped = installTypedLive(
            createTypedLive(ctx.remote, () => {
              const mounted = namespace();
              if (mounted.followRoster === undefined || mounted.followActivity === undefined)
                throw new Error('botharness live Remote is not mounted');
              return mounted as SnapshotNamespace;
            }),
            () => setCompanionSource(companion),
          );
          const uninstallFollow = installChannelFollow(
            createChannelFollow(
              ctx.remote,
              () => {
                const mounted = namespace() as Partial<ChannelNamespace>;
                if (mounted.followChannel === undefined)
                  throw new Error('botharness live Remote is not mounted');
                return mounted as ChannelNamespace;
              },
              (channelId, request, signal) => loadJournalPage(call, channelId, request, signal),
            ),
          );
          uninstall = () => {
            setCompanionSource(undefined);
            uninstallFollow();
            uninstallTyped();
          };
        },
        (error: unknown) => {
          if (!disposed) setCompanionSource(undefined);
          reportFailure('live-remote-stream-unavailable', 'live Remote stream unavailable', error);
        },
      );
    return () => {
      disposed = true;
      uninstall?.();
    };
  }, 'botharness: live streams on the native Remote stream carrier');
  ctx.effect(
    () => mountActivityLive(store, undefined, (signal) => loadActivitySnapshot(call, signal)),
    'botharness: PersonaBot activity subscription',
  );
}

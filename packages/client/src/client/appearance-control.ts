import { getThisHost } from './this-host.js';
import { hostLooks } from './host-looks.js';
import { controlHostLook } from './host-look-control.js';
import { resetAppearance } from './appearance-recovery.js';
import { WallpaperError } from './wallpaper-store.js';
import type { Wallpaper } from './wallpaper.js';
import { createWallpaperControl } from './wallpaper-control.js';
import { Appearance, AppearanceError, object } from './appearance.js';
import { remoteHosts } from './remote-hosts.js';
import { createConnectionControl } from './connection-control.js';
import { isConnectionManagement, manageConnections } from './connection-management.js';
import { ClientSettingsError, clientSettings } from './client-settings-control.js';
import { createAppearancePollTick } from './appearance-poll-tick.js';

const RETRY_DELAY = 3000;

class AppearanceAuthorizationRequired extends Error {}

export function mountAppearanceControl(owner: Appearance, wallpaper?: Wallpaper): () => void {
  const abort = new AbortController();
  let connections: ReturnType<typeof createConnectionControl> | undefined;
  const media = wallpaper ? createWallpaperControl(wallpaper) : undefined;
  const tick = createAppearancePollTick(abort.signal);
  let registration: { clientId: string; token: string } | undefined;
  let authorizationRetryDelay = RETRY_DELAY;
  const post = async (body: Record<string, unknown>, signal = abort.signal) => {
    const response = await fetch('./api/botharness/appearance-control', {
      method: 'POST',
      credentials: 'same-origin',
      signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (response.status === 401)
      throw new AppearanceAuthorizationRequired('appearance-unauthorized');
    const result = object(await response.json());
    if (!response.ok) throw new AppearanceError(String(object(result.error).code));
    return result;
  };
  const run = async () => {
    while (!abort.signal.aborted) {
      try {
        const value = await post({
          action: 'register',
          hold: false,
          platform: location.protocol === 'dsh-app:' ? 'desktop' : 'web',
        });
        if (typeof value.clientId !== 'string' || typeof value.token !== 'string')
          throw new Error('Invalid Client registration');
        registration = { clientId: value.clientId, token: value.token };
        const shortPoll = value.shortPoll === true;
        let pollsSinceAck = 0;
        let lastAcknowledgment = -Infinity;
        while (!abort.signal.aborted) {
          if (shortPoll && pollsSinceAck > 0) {
            const sinceAck = performance.now() - lastAcknowledgment;
            if (sinceAck >= 2000) await tick.wait();
            else await tick.wait(pollsSinceAck === 1 ? 5 : sinceAck < 100 ? 25 : 100);
          }
          if (abort.signal.aborted) break;
          pollsSinceAck++;
          const { command: raw } = await post({ action: 'poll', ...registration });
          if (abort.signal.aborted) return;
          authorizationRetryDelay = RETRY_DELAY;
          if (raw === null) continue;
          const command = object(raw);
          let result: unknown;
          let delivery:
            | { abort: AbortController; timer: ReturnType<typeof setTimeout> }
            | undefined;
          try {
            if (typeof command.expiresAt !== 'number' || Date.now() >= command.expiresAt)
              throw new AppearanceError('appearance-request-stale');
            if (command.connection !== undefined) {
              connections ??= createConnectionControl(remoteHosts(), getThisHost);
              const deliveryAbort = new AbortController();
              delivery = {
                abort: deliveryAbort,
                timer: setTimeout(
                  () => deliveryAbort.abort(),
                  Math.max(0, command.expiresAt - Date.now()),
                ),
              };
              const request = {
                expiresAt: command.expiresAt,
                signal: AbortSignal.any([abort.signal, deliveryAbort.signal]),
              };
              result = isConnectionManagement(command.connection)
                ? await manageConnections(remoteHosts(), command.connection, request)
                : connections.execute(command.connection, request);
            } else if (command.settings !== undefined) {
              result = await clientSettings.execute(command.settings, command.expectedRevision, {
                expiresAt: command.expiresAt,
                signal: abort.signal,
              });
            } else if (command.hostLook !== undefined) {
              const looks = hostLooks();
              await looks.ready;
              result = await controlHostLook(
                looks,
                command.hostLook,
                command.expectedRevision,
                {
                  expiresAt: command.expiresAt,
                  signal: abort.signal,
                },
                (hostId) =>
                  hostId === getThisHost().id ||
                  remoteHosts()
                    .getSnapshot()
                    .hosts.some((entry) => entry.host.hostId === hostId),
              );
            } else if (command.notifications !== undefined) {
              const sources = remoteHosts();
              const input = object(command.notifications);
              if (
                typeof input.hostId !== 'string' ||
                !sources.getSnapshot().hosts.some((entry) => entry.host.hostId === input.hostId)
              )
                throw new AppearanceError('notification-host-unknown');
              try {
                result = await sources.notifications.control(input, command.expectedRevision, {
                  expiresAt: command.expiresAt,
                  signal: abort.signal,
                });
              } catch (error) {
                throw new AppearanceError(
                  error instanceof Error ? error.message : 'notification-client-failed',
                );
              }
            } else if (command.recovery !== undefined) {
              if (!wallpaper) throw new WallpaperError('wallpaper-unavailable');
              result = await resetAppearance(
                owner,
                wallpaper,
                command.recovery,
                command.expectedRevision,
                command.expiresAt,
              );
            } else if (command.wallpaper !== undefined) {
              if (!media) throw new WallpaperError('wallpaper-unavailable');
              result = await media.execute(
                command.wallpaper,
                command.expectedRevision,
                command.expiresAt,
              );
            } else {
              owner.refresh();
              if (owner.getSnapshot().error) throw new AppearanceError(owner.getSnapshot().error!);
              if (command.patch !== undefined && typeof command.expectedRevision !== 'string')
                throw new AppearanceError('appearance-revision-required');
              result = {
                targets: owner.targets(),
                snapshot:
                  command.patch === undefined
                    ? owner.getSnapshot()
                    : owner.update(command.patch, command.expectedRevision as string),
              };
            }
          } catch (error) {
            result = {
              error:
                error instanceof ClientSettingsError
                  ? { code: error.code, message: error.message }
                  : {
                      code:
                        error instanceof AppearanceError || error instanceof WallpaperError
                          ? error.code
                          : 'appearance-client-failed',
                    },
            };
          }
          if (abort.signal.aborted) {
            if (delivery) {
              clearTimeout(delivery.timer);
              delivery.abort.abort();
            }
            return;
          }
          if (
            (command.notifications !== undefined ||
              command.settings !== undefined ||
              command.hostLook !== undefined ||
              command.connection !== undefined) &&
            typeof command.expiresAt === 'number' &&
            Date.now() >= command.expiresAt
          ) {
            if (delivery) {
              clearTimeout(delivery.timer);
              delivery.abort.abort();
            }
            continue;
          }
          try {
            await post(
              { action: 'reply', ...registration, requestId: command.id, result },
              delivery ? AbortSignal.any([abort.signal, delivery.abort.signal]) : abort.signal,
            );
            pollsSinceAck = 0;
            lastAcknowledgment = performance.now();
          } catch (error) {
            delivery?.abort.abort();
            throw error;
          } finally {
            if (delivery) clearTimeout(delivery.timer);
          }
        }
      } catch (error) {
        registration = undefined;
        connections?.dispose();
        connections = undefined;
        if (error instanceof AppearanceAuthorizationRequired) {
          await tick.wait(authorizationRetryDelay);
          authorizationRetryDelay = Math.min(authorizationRetryDelay * 2, 60_000);
        } else {
          authorizationRetryDelay = RETRY_DELAY;
          await tick.wait(RETRY_DELAY);
        }
      }
    }
  };
  void run();
  return () => {
    abort.abort();
    connections?.dispose();
    media?.dispose();
    if (registration)
      void fetch('./api/botharness/appearance-control', {
        method: 'POST',
        credentials: 'same-origin',
        keepalive: true,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'unregister', ...registration }),
      }).catch(() => {});
  };
}

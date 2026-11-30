import { useCallback, useRef, useState, useSyncExternalStore, type ReactElement } from 'react';
import { setComputerAccess, type ConnectionRpcLike } from './bridge.js';
import { AccessPowerIcon } from './access-power-icon.js';
import type { ComputerTranslate } from './locale.js';
import { Button } from '../../../client/src/client/ds/button.js';
import { Icon } from '../../../client/src/client/ds/icon.js';
import { IconButton } from '../../../client/src/client/ds/icon-button.js';
import { Tag } from '../../../client/src/client/ds/tag.js';
import { Tooltip } from '../../../client/src/client/ds/tooltip.js';
import { border, color, radius, space, text } from '../../../client/src/client/ds/tokens.stylex.js';
import type { RenderComputerSetupDiagnostics } from '../../../client/src/client/connection-diagnostics.js';

export const COMPUTER_ACCESS_CSS = `
.bh-computer-access-control { position: relative; display: flex; align-items: center; }
.bh-computer-access-recovery { display: flex; flex-wrap: wrap; align-items: center; gap: ${space.x1}; }
.bh-computer-access-power {
  display: flex; align-items: center; justify-content: center; width: 28px; height: 28px;
  padding: 0; border: 0; border-radius: ${radius.md}; background: transparent;
  color: ${color.muted}; cursor: pointer;
}
.bh-computer-access-power:hover { background: ${color.hover}; }
.bh-computer-access-power[aria-pressed='true'] { color: ${color.accent}; background: ${color.hover}; }
.bh-computer-access-power:focus-visible { outline: ${border.focus} solid ${color.accent}; outline-offset: 2px; }
.bh-computer-access-power:disabled { opacity: 0.5; cursor: default; }
.bh-computer-access-power.bh-access-failed { color: ${color.danger}; }
.bh-computer-access-error { order: -1; padding: 0 ${space.x2}; color: ${color.danger}; font-size: ${text.metaSize}; line-height: ${text.metaLine}; white-space: nowrap; }

`;

interface BotInfo {
  readonly displayName: string | undefined;
  readonly computerAccess: boolean | undefined;
  readonly loadFailed?: true;
}

interface ReadableStore<T> {
  subscribe(listener: () => void): () => void;
  getSnapshot(): T;
}

interface ComputerAccessHeaderProps {
  readonly botSlug: string | undefined;
  readonly setExpanded?: (expanded: boolean) => void;
  readonly setExpandable?: (expandable: boolean) => void;
}

export function createComputerAccess(getRpc: () => ConnectionRpcLike | undefined) {
  const botInfoStores = new Map<string, BotInfoStore>();

  interface BotInfoStore extends ReadableStore<BotInfo> {
    setAccess(enabled: boolean): void;
    reload(): void;
  }

  const ACCESS_READ_TIMEOUT_MS = 10_000;

  function botInfoStore(botSlug: string | undefined): BotInfoStore {
    const key = botSlug ?? '';
    const existing = botInfoStores.get(key);
    if (existing !== undefined) return existing;
    const created = createBotInfoStore(botSlug);
    botInfoStores.set(key, created);
    return created;
  }

  function createBotInfoStore(botSlug: string | undefined): BotInfoStore {
    let info: BotInfo = { displayName: undefined, computerAccess: undefined };
    const listeners = new Set<() => void>();
    let loadedAt = Number.NEGATIVE_INFINITY;
    let active: { controller: AbortController; timer: ReturnType<typeof setTimeout> } | undefined;
    const publish = (next: BotInfo): void => {
      info = next;
      for (const listener of listeners) listener();
    };
    const unavailable = (): void => {
      if (info.computerAccess === undefined) publish({ ...info, loadFailed: true });
    };
    const cancel = (): void => {
      const previous = active;
      if (previous === undefined) return;
      active = undefined;
      clearTimeout(previous.timer);
      previous.controller.abort();
    };
    const load = (): void => {
      const rpc = getRpc();
      if (rpc === undefined || botSlug === undefined) return unavailable();
      cancel();
      loadedAt = Date.now();
      if (info.loadFailed) publish({ displayName: undefined, computerAccess: undefined });
      const controller = new AbortController();
      const fail = (): void => {
        if (active?.controller !== controller) return;
        cancel();
        unavailable();
      };
      active = { controller, timer: setTimeout(fail, ACCESS_READ_TIMEOUT_MS) };
      void Promise.resolve()
        .then(() => rpc.call('/api', 'botharness/list', { args: {} }, controller.signal))
        .then((result) => {
          if (active?.controller !== controller) return;
          if (!result.ok) return fail();
          const value = result.value as {
            bots?: readonly { slug?: unknown; displayName?: unknown; computerAccess?: unknown }[];
          };
          const match = (value.bots ?? []).find((bot) => bot.slug === botSlug);
          if (match === undefined) return fail();
          clearTimeout(active.timer);
          active = undefined;
          publish({
            displayName:
              typeof match.displayName === 'string' && match.displayName.length > 0
                ? match.displayName
                : undefined,
            computerAccess: match.computerAccess === true,
          });
        })
        .catch(fail);
    };
    return {
      reload: load,
      setAccess(enabled) {
        cancel();
        info = { ...info, computerAccess: enabled };
        for (const listener of listeners) listener();
      },
      subscribe(listener) {
        if (listeners.size === 0 && active === undefined && Date.now() - loadedAt > 5000) load();
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      getSnapshot: () => info,
    };
  }

  function useBotInfo(botSlug: string | undefined): BotInfo {
    const store = botInfoStore(botSlug);
    const info = useSyncExternalStore(store.subscribe, store.getSnapshot);
    return { displayName: info.displayName ?? botSlug, computerAccess: info.computerAccess };
  }

  function ComputerHeaderAction({
    botSlug,
    t,
    setExpandable,
    setExpanded,
    renderDiagnostics,
  }: ComputerAccessHeaderProps & {
    t: ComputerTranslate;
    renderDiagnostics?: RenderComputerSetupDiagnostics | undefined;
  }): ReactElement {
    const store = botInfoStore(botSlug);
    const [busy, setBusy] = useState(false);
    const inFlight = useRef(false);
    const [error, setError] = useState(false);
    const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
    const subscribe = useCallback(
      (listener: () => void): (() => void) => {
        const sync = (): void => {
          setExpandable?.(store.getSnapshot().computerAccess !== undefined);
        };
        const unsubscribe = store.subscribe(() => {
          sync();
          listener();
        });
        sync();
        return unsubscribe;
      },
      [setExpandable, store],
    );
    const info = useSyncExternalStore(subscribe, store.getSnapshot);
    const accessOn = info.computerAccess === true;

    if (info.computerAccess === undefined) {
      const canRetry = botSlug !== undefined && getRpc() !== undefined;
      const unavailable = !canRetry || info.loadFailed;
      const label = t(unavailable ? 'entry.access.unavailable' : 'entry.access.loading');
      return (
        <span className="bh-computer-access-recovery">
          <span role="status">
            <Tag tone={unavailable ? 'neutral' : 'info'}>{label}</Tag>
          </span>
          {canRetry && info.loadFailed ? (
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setDiagnosticsOpen(false);
                  store.reload();
                }}
              >
                {t('entry.access.retry')}
              </Button>
              {renderDiagnostics ? (
                <>
                  <Tooltip label={t('local.diagnostics')} side="bottom">
                    <IconButton
                      aria-label={t('local.diagnostics')}
                      onClick={() => setDiagnosticsOpen(true)}
                    >
                      <Icon name="file" size={14} />
                    </IconButton>
                  </Tooltip>
                  {diagnosticsOpen
                    ? renderDiagnostics(label, () => setDiagnosticsOpen(false), 'access')
                    : null}
                </>
              ) : null}
            </>
          ) : null}
        </span>
      );
    }

    const onToggle = (next: boolean): void => {
      const rpc = getRpc();
      if (rpc === undefined || botSlug === undefined || inFlight.current) return;
      inFlight.current = true;
      setBusy(true);
      setError(false);
      void setComputerAccess(rpc, botSlug, next)
        .then((result) => {
          if (!result.ok) {
            setError(true);
            return;
          }
          const value = result.value as { bot?: { computerAccess?: unknown } };
          const applied = value.bot?.computerAccess === true;
          store.setAccess(applied);
          setExpanded?.(applied);
        })
        .catch(() => {
          setError(true);
        })
        .finally(() => {
          inFlight.current = false;
          setBusy(false);
        });
    };

    const label = t(accessOn ? 'entry.access.disable' : 'entry.access.enable');
    return (
      <span className="bh-computer-access-control">
        <Tooltip
          label={error ? t('entry.access.failed') + ': ' + label : label}
          side="bottom"
          delayMs={500}
        >
          <button
            type="button"
            className={`bh-computer-access-power${error ? ' bh-access-failed' : ''}`}
            aria-label={label}
            aria-pressed={accessOn}
            aria-busy={busy}
            disabled={busy || botSlug === undefined || getRpc() === undefined}
            onClick={() => onToggle(!accessOn)}
          >
            <AccessPowerIcon />
          </button>
        </Tooltip>
        {error ? (
          <span className="bh-computer-access-error" role="alert" title={t('entry.access.failed')}>
            {t('entry.access.failureHint')}
          </span>
        ) : null}
      </span>
    );
  }

  function createComputerHeader(
    t: ComputerTranslate,
    renderDiagnostics?: RenderComputerSetupDiagnostics,
  ): (props: ComputerAccessHeaderProps) => ReactElement {
    return function ComputerHeaderWithLocale(props: ComputerAccessHeaderProps): ReactElement {
      return (
        <ComputerHeaderAction
          key={props.botSlug}
          {...props}
          t={t}
          renderDiagnostics={renderDiagnostics}
        />
      );
    };
  }

  return {
    clearBotInfo: () => botInfoStores.clear(),
    createComputerHeader,
    useBotInfo,
  };
}

import { useRef, useState, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';

import type { HostDirectoryListing } from './actions.js';
import type { BridgeCall, WorkspaceOption } from './bridge.js';
import type { ChannelSidebarEntryProps } from './channel-sidebar.js';
import { Button } from './ds/button.js';
import { Icon } from './ds/icon.js';
import { Input } from './ds/input.js';
import { Note } from './ds/note.js';
import { PanelDialog } from './ds/panel-dialog.js';
import { SettingsRow } from './ds/settings-row.js';
import { border, color, radius, space, text } from './ds/tokens.stylex.js';
import { LoadingSkeleton } from './loading-skeleton.js';
import { useMountedResource } from './mounted-resource.js';
import { isAbsoluteHostPath } from './persona-bot-create.js';
import { folderBrowseError } from './use-workspace-grants.js';
import { NewFolderButton, NewFolderForm, useCreateFolder } from './workspace-new-folder.js';

const browserStyles = stylex.create({
  crumbs: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: space.x2,
  },
  crumb: {
    paddingBlock: space.x2,
    paddingInline: space.x3,
    borderWidth: 0,
    borderRadius: radius.sm,
    backgroundColor: 'transparent',
    color: color.muted,
    fontSize: text.bodySize,
    lineHeight: text.bodyLine,
    cursor: 'pointer',
    outlineWidth: { default: 0, ':focus-visible': border.focus },
    outlineStyle: 'solid',
    outlineColor: color.fg,
    outlineOffset: '-2px',
  },
  current: { backgroundColor: color.selected, color: color.fg },
  list: {
    minHeight: '180px',
    maxHeight: 'min(360px, 50vh)',
    overflowY: 'auto',
    borderWidth: border.hairline,
    borderStyle: 'solid',
    borderColor: color.border,
    borderRadius: radius.sm,
  },
  item: {
    display: 'flex',
    alignItems: 'center',
    gap: space.x3,
    width: '100%',
    paddingBlock: space.x3,
    paddingInline: space.x4,
    borderWidth: 0,
    backgroundColor: { default: 'transparent', ':hover': color.hover },
    color: color.fg,
    fontSize: text.bodySize,
    lineHeight: text.bodyLine,
    textAlign: 'left',
    cursor: 'pointer',
    outlineWidth: { default: 0, ':focus-visible': border.focus },
    outlineStyle: 'solid',
    outlineColor: color.fg,
    outlineOffset: '-2px',
  },
  empty: { paddingBlock: space.x3, paddingInline: space.x4 },
  hidden: {
    display: 'flex',
    alignItems: 'center',
    gap: space.x3,
    color: color.fg,
    fontSize: text.bodySize,
    lineHeight: text.bodyLine,
    cursor: 'pointer',
  },
  checkbox: { margin: 0, accentColor: color.accent },
});

export interface FolderBrowserActions {
  listHostFolders(
    path?: string,
    signal?: AbortSignal,
    offset?: number,
  ): Promise<Omit<HostDirectoryListing, 'home'>>;
  createHostFolder?(parent: string, name: string): Promise<WorkspaceOption>;
  teamCall?: BridgeCall | undefined;
}

type FolderBrowserListing = Omit<HostDirectoryListing, 'home'> & {
  home?: string;
};

const FOLDER_CACHE_MS = 15_000;
const FOLDER_PREFETCH_DELAY_MS = 150;
const FOLDER_SLOW_MS = 800;
const folderCaches = new WeakMap<
  FolderBrowserActions,
  Map<string, { at: number; listing: FolderBrowserListing }>
>();

function folderCache(actions: FolderBrowserActions) {
  let cache = folderCaches.get(actions);
  if (cache === undefined) {
    cache = new Map();
    folderCaches.set(actions, cache);
  }
  return cache;
}

function cachedFolder(
  actions: FolderBrowserActions,
  path: string,
): FolderBrowserListing | undefined {
  const hit = folderCache(actions).get(path);
  return hit !== undefined && Date.now() - hit.at < FOLDER_CACHE_MS ? hit.listing : undefined;
}

function rememberFolder(
  actions: FolderBrowserActions,
  requested: string,
  listing: FolderBrowserListing,
): void {
  const cache = folderCache(actions);
  const entry = { at: Date.now(), listing };
  cache.set(requested, entry);
  cache.set(listing.path, entry);
}

export interface FolderBrowserLabels {
  readonly title: string;
  readonly description: string;
  readonly confirm: string;
}

export function FolderBrowser({
  initial,
  actions,
  onCancel,
  onChoose,
  busy: outerBusy,
  labels,
  refusal,
  t,
}: {
  initial: FolderBrowserListing;
  actions: FolderBrowserActions;
  onCancel: () => void;
  onChoose: (path: string) => void;
  busy: boolean;
  labels?: FolderBrowserLabels | undefined;
  refusal?: string | undefined;
  t: ChannelSidebarEntryProps['t'];
}): ReactElement {
  const createFolder = useCreateFolder(actions);
  const [naming, setNaming] = useState(false);
  const [creating, setCreating] = useState(false);
  const busy = outerBusy || creating;
  const [listing, setListing] = useState(initial);
  const [location, setLocation] = useState(initial.path);
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [showHidden, setShowHidden] = useState(false);
  const [chosenIn, setChosenIn] = useState<string>();
  const choose = (path: string): void => {
    setChosenIn(listing.path);
    onChoose(path);
  };
  const refused = busy || chosenIn !== listing.path ? undefined : refusal;
  const request = useRef<AbortController | undefined>();
  const prefetch = useRef<{ timer?: number; path?: string; inFlight: boolean }>({
    inFlight: false,
  });

  const abortOnUnmount = useMountedResource<HTMLDivElement>(
    () => () => {
      request.current?.abort();
      window.clearTimeout(prefetch.current.timer);
    },
    [],
  );

  const navigate = (path: string): void => {
    if (busy) return;
    request.current?.abort();
    setError(undefined);
    setMore(false);
    const cached = cachedFolder(actions, path);
    if (cached !== undefined) {
      request.current = undefined;
      setListing(cached);
      setLocation(cached.path);
      setLoading(false);
      setSlow(false);
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setSlow(false);
    const slowTimer = window.setTimeout(() => {
      if (!controller.signal.aborted) setSlow(true);
    }, FOLDER_SLOW_MS);
    void actions
      .listHostFolders(path, controller.signal)
      .then(
        (next) => {
          rememberFolder(actions, path, next);
          if (!controller.signal.aborted) {
            setListing(next);
            setLocation(next.path);
          }
        },
        (cause: unknown) => {
          if (!controller.signal.aborted) setError(folderBrowseError(cause, t));
        },
      )
      .finally(() => {
        window.clearTimeout(slowTimer);
        if (!controller.signal.aborted) {
          setLoading(false);
          setSlow(false);
        }
      });
  };

  const showMore = (): void => {
    const offset = listing.nextOffset;
    if (busy || loading || more || offset === undefined) return;
    const controller = new AbortController();
    request.current = controller;
    setMore(true);
    setError(undefined);
    void actions
      .listHostFolders(listing.path, controller.signal, offset)
      .then(
        (next) => {
          if (controller.signal.aborted || next.path !== listing.path) return;
          const merged = {
            ...next,
            entries: [...listing.entries, ...next.entries],
          };
          rememberFolder(actions, listing.path, merged);
          setListing(merged);
        },
        (cause: unknown) => {
          if (!controller.signal.aborted) setError(folderBrowseError(cause, t));
        },
      )
      .finally(() => {
        if (!controller.signal.aborted) setMore(false);
      });
  };

  const warm = (path: string): void => {
    window.clearTimeout(prefetch.current.timer);
    if (busy || cachedFolder(actions, path) !== undefined) return;
    prefetch.current.timer = window.setTimeout(() => {
      if (prefetch.current.inFlight) return;
      prefetch.current.inFlight = true;
      void actions
        .listHostFolders(path)
        .then(
          (next) => rememberFolder(actions, path, next),
          () => undefined,
        )
        .finally(() => {
          prefetch.current.inFlight = false;
        });
    }, FOLDER_PREFETCH_DELAY_MS);
  };
  const cool = (): void => window.clearTimeout(prefetch.current.timer);

  return (
    <PanelDialog
      size="medium"
      title={labels?.title ?? t('grant.browseTitle')}
      description={labels?.description ?? t('grant.browseHelp')}
      closeLabel={t('common.close')}
      onClose={() => {
        if (!busy) onCancel();
      }}
      data={{ 'data-folder-browser': '' }}
      actions={
        <>
          <Button variant="outline" disabled={busy} onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="primary"
            disabled={
              busy || naming || loading || location.trim() !== listing.path || error !== undefined
            }
            onClick={() => choose(listing.path)}
          >
            {labels?.confirm ?? t('grant.authorize')}
          </Button>
        </>
      }
    >
      <div role="group" aria-label={t('grant.browseRoots')} {...stylex.props(browserStyles.crumbs)}>
        {(listing.roots ?? []).map((root) => (
          <Button
            key={root.path}
            variant="outline"
            data-folder-browser-root={root.path}
            aria-label={t('grant.browseRoot', {
              name: root.path === listing.home ? t('grant.browseHome') : root.name,
            })}
            disabled={busy}
            onClick={() => navigate(root.path)}
          >
            {root.path === listing.home ? t('grant.browseHome') : root.name}
          </Button>
        ))}
      </div>
      <SettingsRow title={t('grant.browseLocation')} description={t('grant.browsePathHelp')}>
        <Input
          type="text"
          aria-label={t('grant.pathLabel')}
          value={location}
          disabled={busy}
          onChange={(event) => setLocation(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              if (isAbsoluteHostPath(location.trim())) navigate(location.trim());
            }
          }}
        />
        <Button
          variant="outline"
          disabled={busy || !isAbsoluteHostPath(location.trim())}
          onClick={() => navigate(location.trim())}
        >
          {t('grant.browseGo')}
        </Button>
      </SettingsRow>
      <div
        aria-label={t('grant.browseBreadcrumbs')}
        ref={abortOnUnmount}
        {...stylex.props(browserStyles.crumbs)}
      >
        {listing.crumbs.map((crumb, index) => (
          <button
            type="button"
            key={crumb.path}
            data-folder-browser-crumb=""
            aria-current={index === listing.crumbs.length - 1 ? 'location' : undefined}
            disabled={busy}
            onClick={() => navigate(crumb.path)}
            {...stylex.props(
              browserStyles.crumb,
              index === listing.crumbs.length - 1 && browserStyles.current,
            )}
          >
            {crumb.name}
          </button>
        ))}
      </div>
      {createFolder === undefined ? null : naming ? (
        <NewFolderForm
          parent={listing.path}
          create={createFolder}
          onBusy={setCreating}
          onCancel={() => setNaming(false)}
          onCreated={(workspace) => {
            setNaming(false);
            folderCache(actions).clear();
            choose(workspace.path);
          }}
          t={t}
        />
      ) : (
        <NewFolderButton
          disabled={busy || loading || location.trim() !== listing.path}
          onOpen={() => setNaming(true)}
          t={t}
        />
      )}
      <div
        role="list"
        aria-label={t('grant.browseFolders')}
        aria-busy={loading}
        {...stylex.props(browserStyles.list)}
      >
        {listing.entries
          .filter((entry) => showHidden || !entry.hidden)
          .map((entry) => (
            <button
              type="button"
              role="listitem"
              key={entry.path}
              data-folder-browser-item=""
              disabled={busy}
              onClick={() => navigate(entry.path)}
              onPointerEnter={() => warm(entry.path)}
              onPointerLeave={cool}
              onFocus={() => warm(entry.path)}
              onBlur={cool}
              {...stylex.props(browserStyles.item)}
            >
              <Icon name="folder-open" size={16} />
              <span>{entry.name}</span>
            </button>
          ))}
        {listing.entries.length === 0 ? (
          <div {...stylex.props(browserStyles.empty)}>
            <Note>{t('grant.browseEmpty')}</Note>
          </div>
        ) : null}
        {listing.nextOffset === undefined ? null : (
          <div {...stylex.props(browserStyles.empty)}>
            <Button
              variant="ghost"
              data-folder-browser-more=""
              disabled={busy || loading || more}
              onClick={showMore}
            >
              {t('grant.browseMore')}
            </Button>
          </div>
        )}
      </div>
      {listing.truncated && listing.nextOffset === undefined ? (
        <Note>{t('grant.browseTruncated')}</Note>
      ) : null}
      {loading || more ? <LoadingSkeleton kind="sidebar" label={t('grant.loading')} /> : null}
      {slow ? <Note>{t('grant.browseSlow')}</Note> : null}
      {error === undefined ? null : <Note tone="danger">{error}</Note>}
      {refused === undefined ? null : <Note tone="danger">{refused}</Note>}
      <label {...stylex.props(browserStyles.hidden)}>
        <input
          type="checkbox"
          checked={showHidden}
          onChange={(event) => setShowHidden(event.target.checked)}
          {...stylex.props(browserStyles.checkbox)}
        />
        {t('grant.showHidden')}
      </label>
    </PanelDialog>
  );
}

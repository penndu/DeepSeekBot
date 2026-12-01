import { useMemo, useRef, useState, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';
import {
  addPrivateFolder,
  privateFolderClash,
  readPrivateFolders,
  removePrivateFolder,
  type PrivateFolder,
  type PrivateFolders,
} from '@botharness/host-client/private-folders';

import {
  bridgeHost,
  BridgeCallError,
  loadBots,
  loadHostFolders,
  type BridgeCall,
} from '../bridge.js';
import type { HostDirectoryListing } from '../actions.js';
import { Button } from '../ds/button.js';
import { ConfirmDialog } from '../ds/form-dialog.js';
import { Icon } from '../ds/icon.js';
import { InfoTip } from '../ds/info-tip.js';
import { ListCard, ListCardItem } from '../ds/list-card.js';
import { Note } from '../ds/note.js';
import { ReadFailure } from '../ds/read-failure.js';
import { SettingsSection } from '../ds/settings-row.js';
import { space, style } from '../ds/tobs.stylex.js';
import { FolderBrowser, type FolderBrowserActions } from '../folder-browser.js';
import { LoadingSkeleton } from '../loading-skeleton.js';
import type { BotHarnessTranslate } from '../locale.js';
import { useMountedResource } from '../mounted-resource.js';
import { privateFolderClashText } from '../private-folder-text.js';
import type { TeamModeView } from '../team-bridge.js';

const COLLAPSED = 6;

const styles = stylex.create({
  actions: { display: 'inline-flex', alignItems: 'center', gap: space.x2 },
  body: { display: 'flex', flexDirection: 'column', gap: space.x3, minWidth: 0 },
  path: { display: 'block', contain: 'inline-size' },
  besideList: {
    paddingInline: `calc(${style.listGroupPaddingInline} + ${style.listItemPadding})`,
  },
});

type Load = { state: 'loading' } | { state: 'failed' } | { state: 'ready'; value: PrivateFolders };

export function PrivateFoldersSection({
  call,
  t,
  view,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
  view: Pick<TeamModeView, 'confinement' | 'viewer'>;
}): ReactElement | null {
  if (!view.viewer.owner || view.confinement === undefined) return null;
  return <PrivateFolderList call={call} t={t} />;
}

async function refusalText(
  call: BridgeCall,
  t: BotHarnessTranslate,
  cause: unknown,
): Promise<string> {
  if (cause instanceof BridgeCallError && cause.code === 'private-folder-not-directory')
    return t('privateFolders.clash.missing');
  const clash = privateFolderClash(cause);
  if (clash === undefined) return t('privateFolders.saveFailed');
  const bots = clash.botSlug === undefined ? [] : await loadBots(call).catch(() => []);
  return privateFolderClashText(
    t,
    clash,
    bots.find((bot) => bot.slug === clash.botSlug)?.displayName,
  );
}

function PrivateFolderList({
  call,
  t,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
}): ReactElement {
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [revision, setRevision] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [listing, setListing] = useState<HostDirectoryListing>();
  const [removing, setRemoving] = useState<PrivateFolder>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const addButton = useRef<HTMLButtonElement>(null);
  const actions = useMemo<FolderBrowserActions>(
    () => ({
      listHostFolders: (path, signal, offset) => loadHostFolders(call, path, signal, offset),
    }),
    [call],
  );
  const mount = useMountedResource<HTMLElement>(() => {
    const controller = new AbortController();
    readPrivateFolders(bridgeHost(call, controller.signal)).then(
      (value) => {
        if (!controller.signal.aborted) setLoad({ state: 'ready', value });
      },
      () => {
        if (!controller.signal.aborted) setLoad({ state: 'failed' });
      },
    );
    return () => controller.abort();
  }, [call, revision]);
  const reload = (): void => setRevision((value) => value + 1);
  const focusAdd = (): void => {
    window.requestAnimationFrame(() => addButton.current?.focus());
  };

  const run = (work: () => Promise<void>, fail: (cause: unknown) => Promise<string> | string) => {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    void work()
      .catch(async (cause: unknown) => setError(await fail(cause)))
      .finally(() => setBusy(false));
  };
  const browse = (): void =>
    run(
      async () => setListing(await loadHostFolders(call)),
      (cause) =>
        cause instanceof BridgeCallError && cause.code === 'folder-browse/timeout'
          ? t('grant.browseTimeout')
          : t('privateFolders.browseFailed'),
    );
  const add = (path: string): void =>
    run(
      async () => {
        await addPrivateFolder(bridgeHost(call), path);
        setListing(undefined);
        reload();
        focusAdd();
      },
      (cause) => refusalText(call, t, cause),
    );
  const remove = (folder: PrivateFolder): void =>
    run(
      async () => {
        await removePrivateFolder(bridgeHost(call), folder.realPath);
        setRemoving(undefined);
        reload();
        focusAdd();
      },
      () => t('privateFolders.saveFailed'),
    );

  const folders = load.state === 'ready' ? load.value.folders : [];
  const shown = expanded ? folders : folders.slice(0, COLLAPSED);
  return (
    <SettingsSection
      rootRef={mount}
      title={t('privateFolders.title')}
      description={t('privateFolders.hint')}
      action={
        <span {...stylex.props(styles.actions)}>
          <InfoTip label={t('privateFolders.title')} text={t('privateFolders.limits')} />
          <Button
            ref={addButton}
            variant="outline"
            size="sm"
            icon={<Icon name="folder-plus" />}
            aria-busy={busy || undefined}
            disabled={load.state === 'loading'}
            data-private-folder-add=""
            onClick={browse}
          >
            {t('privateFolders.add')}
          </Button>
        </span>
      }
      data={{ 'data-private-folders': load.state }}
    >
      {load.state === 'loading' ? (
        <LoadingSkeleton kind="sidebar" label={t('privateFolders.loading')} />
      ) : load.state === 'failed' ? (
        <ReadFailure
          retryLabel={t('team.workbench.retry')}
          onRetry={() => {
            setLoad({ state: 'loading' });
            reload();
          }}
        >
          {t('privateFolders.loadFailed')}
        </ReadFailure>
      ) : (
        <div {...stylex.props(styles.body)}>
          {load.value.isolation === 'not-isolated' ? (
            <div {...stylex.props(folders.length > 0 && styles.besideList)}>
              <Note tone="warning">{t('privateFolders.notEnforced')}</Note>
            </div>
          ) : null}
          {folders.length === 0 ? (
            <Note>{t('privateFolders.empty')}</Note>
          ) : (
            <ListCard label={t('privateFolders.title')}>
              {shown.map((folder) => (
                <FolderItem
                  key={folder.realPath}
                  t={t}
                  folder={folder}
                  disabled={busy}
                  onRemove={() => {
                    setError(undefined);
                    setRemoving(folder);
                  }}
                />
              ))}
            </ListCard>
          )}
          {shown.length === folders.length ? null : (
            <div>
              <Button variant="ghost" data-private-folder-all="" onClick={() => setExpanded(true)}>
                {t('privateFolders.showAll', { count: String(folders.length) })}
              </Button>
            </div>
          )}
        </div>
      )}
      {error === undefined || listing !== undefined || removing !== undefined ? null : (
        <div {...stylex.props(folders.length > 0 && styles.besideList)}>
          <Note tone="danger">{error}</Note>
        </div>
      )}
      {listing === undefined ? null : (
        <FolderBrowser
          initial={listing}
          actions={actions}
          busy={busy}
          labels={{
            title: t('privateFolders.pickTitle'),
            description: t('privateFolders.pickHint'),
            confirm: t('privateFolders.pickConfirm'),
          }}
          refusal={error}
          onCancel={() => {
            setError(undefined);
            setListing(undefined);
            focusAdd();
          }}
          onChoose={add}
          t={t}
        />
      )}
      {removing === undefined ? null : (
        <ConfirmDialog
          title={t('privateFolders.removeTitle', { path: removing.path })}
          description={t('privateFolders.removeBody')}
          labels={{ close: t('common.close'), cancel: t('common.cancel') }}
          confirmLabel={t('privateFolders.remove')}
          busy={busy}
          error={error}
          onCancel={() => {
            if (busy) return;
            setError(undefined);
            setRemoving(undefined);
          }}
          onConfirm={() => remove(removing)}
        />
      )}
    </SettingsSection>
  );
}

function FolderItem({
  t,
  folder,
  disabled,
  onRemove,
}: {
  t: BotHarnessTranslate;
  folder: PrivateFolder;
  disabled: boolean;
  onRemove(): void;
}): ReactElement {
  const clash = privateFolderClash(folder.conflict);
  const folderPath = <span {...stylex.props(styles.path)}>{folder.path}</span>;
  return (
    <ListCardItem
      data={{ 'data-private-folder': folder.path }}
      leading={<Icon name="folder-open" size={16} />}
      title={folderPath}
      summary={
        folder.realPath === folder.path ? undefined : (
          <span {...stylex.props(styles.path)}>{folder.realPath}</span>
        )
      }
      trailing={
        <Button
          variant="outline"
          size="sm"
          aria-label={t('privateFolders.removeNamed', { path: folder.path })}
          disabled={disabled}
          onClick={onRemove}
        >
          {t('privateFolders.remove')}
        </Button>
      }
      {...(folder.conflict === undefined
        ? {}
        : {
            detail: (
              <Note tone="warning">
                {t('privateFolders.notInEffect', {
                  reason:
                    clash === undefined
                      ? t('privateFolders.clash.other')
                      : privateFolderClashText(t, clash),
                })}
              </Note>
            ),
          })}
    />
  );
}

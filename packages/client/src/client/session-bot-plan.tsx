import { useRef, useState, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';
import { createBrowserUuid } from '@botharness/host-protocol/browser-uuid';
import {
  folderDrafts,
  grantPreview,
  latestSessionIds,
  type ImportableSession,
  type SessionBotInput,
  SESSION_BOT_MAX,
  type SessionWorkspace,
  sessionWorkspaces,
} from '@botharness/host-client/session-bot';
import { assignFolderColorNames } from '@botharness/host-client/ui/design/folder-look';
import type { HostColorId } from '@botharness/host-client/ui/design/host-look';
import { sessionSummary } from './session-source-picker.js';
import { Button } from './ds/button.js';
import { Checkbox } from './ds/checkbox.js';
import { Icon } from './ds/icon.js';
import { IconButton } from './ds/icon-button.js';
import { Input } from './ds/input.js';
import { ListCard, ListCardItem } from './ds/list-card.js';
import { ReadFailure } from './ds/read-failure.js';
import { Tag } from './ds/tag.js';
import { dimension } from './ds/dimensions.stylex.js';
import { color, radius, space, text } from './ds/tokens.stylex.js';
import type { BotHarnessTranslate } from './locale.js';
import { marketplaceLanguage } from './marketplace-listing.js';
import { personaBotCreateError } from './persona-bot-create.js';
import { SessionFolderBadge } from './session-folder-badge.js';

const IMPORT_RECENT = 10;

const styles = stylex.create({
  plan: { display: 'flex', flexDirection: 'column', gap: space.x3, minWidth: 0 },
  bar: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: space.x3, minWidth: 0 },
  grow: { flexGrow: 1 },
  name: { width: '100%' },
  summary: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: space.x3,
    rowGap: space.x1,
    fontVariantNumeric: 'tabular-nums',
  },
  chip: { display: 'inline-flex', alignItems: 'center', gap: space.x1, minWidth: 0 },
  warn: { color: color.danger },
  done: { color: color.accent, display: 'inline-flex' },
  editor: {
    display: 'flex',
    flexDirection: 'column',
    gap: space.x3,
    padding: space.x3,
    borderRadius: radius.md,
    backgroundColor: color.modal,
  },
  folders: { display: 'flex', flexDirection: 'column', gap: space.x2, minWidth: 0 },
  folder: { display: 'flex', flexDirection: 'column', gap: space.x1, minWidth: 0 },
  folderHead: { display: 'flex', alignItems: 'center', gap: space.x3, minWidth: 0 },
  folderLabel: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  path: { overflowWrap: 'anywhere' },
  sessions: {
    display: 'flex',
    flexDirection: 'column',
    gap: space.x2,
    paddingInlineStart: `calc(${dimension.folderBadge} + ${space.x3})`,
    paddingBlock: space.x1,
  },
  session: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  meta: {
    color: color.muted,
    fontSize: text.metaSize,
    lineHeight: text.metaLine,
    fontVariantNumeric: 'tabular-nums',
  },
  indent: { paddingInlineStart: space.x6 },
});

export interface SessionBotDraft {
  id: string;
  name: string;
  description: string;
  sessionIds: readonly string[];
}

let nextDraft = 0;
const draftId = (): string => `draft-${(nextDraft += 1)}`;

function seed(rows: readonly ImportableSession[], recent: number): SessionBotDraft[] {
  return folderDrafts(rows, recent).map((draft) => ({ ...draft, description: '', id: draftId() }));
}

export interface SessionBotPlan {
  rows: readonly ImportableSession[];
  folders: readonly SessionWorkspace[];
  colors: ReadonlyMap<string, HostColorId>;
  drafts: readonly SessionBotDraft[];
  created: ReadonlySet<string>;
  pending: number;
  ready: boolean;
  busy: boolean;
  cause: unknown;
  editing: string | undefined;
  setEditing(id: string | undefined): void;
  update(id: string, patch: Partial<Omit<SessionBotDraft, 'id'>>): void;
  pick(id: string, sessionIds: readonly string[], on: boolean): void;
  addDraft(): void;
  removeDraft(id: string): void;
  create(): Promise<void>;
}

export function useSessionBotPlan({
  rows,
  t,
  add,
  recent = IMPORT_RECENT,
  onStart,
  onDone,
}: {
  rows: readonly ImportableSession[];
  t: BotHarnessTranslate;
  add(input: SessionBotInput): Promise<unknown>;
  recent?: number;
  onStart?(): void;
  onDone(created: number): void;
}): SessionBotPlan {
  const seedKey = latestSessionIds(rows, recent).join('\n');
  const [seeded, setSeeded] = useState(seedKey);
  const [drafts, setDrafts] = useState<readonly SessionBotDraft[]>(() => seed(rows, recent));
  const [editing, setEditing] = useState<string>();
  const [created, setCreated] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [cause, setCause] = useState<unknown>();
  const attempts = useRef(new Map<string, { input: string; key: string }>());
  if (seeded !== seedKey && !busy && created.size === 0) {
    setSeeded(seedKey);
    setDrafts(seed(rows, recent));
    setEditing(undefined);
  }
  const folders = sessionWorkspaces(rows);
  const colors = assignFolderColorNames(folders.map((folder) => folder.name));
  const pending = drafts.filter((draft) => !created.has(draft.id));
  const valid = (draft: SessionBotDraft): boolean =>
    draft.name.trim().length > 0 &&
    draft.sessionIds.length > 0 &&
    draft.sessionIds.length <= SESSION_BOT_MAX;
  const ready = pending.length > 0 && pending.every(valid);
  const update = (id: string, patch: Partial<Omit<SessionBotDraft, 'id'>>): void =>
    setDrafts((current) =>
      current.map((draft) => (draft.id === id ? { ...draft, ...patch } : draft)),
    );

  const create = async (): Promise<void> => {
    if (!ready || busy) return;
    setBusy(true);
    setCause(undefined);
    setEditing(undefined);
    onStart?.();
    let count = created.size;
    for (const draft of pending) {
      const sessionIds = [...draft.sessionIds].sort();
      const displayName = draft.name.trim();
      const description = draft.description.trim();
      const input = JSON.stringify([displayName, description, sessionIds]);
      const previous = attempts.current.get(draft.id);
      const attempt =
        previous?.input === input ? previous : { input, key: `sessions:${createBrowserUuid()}` };
      attempts.current.set(draft.id, attempt);
      const { paths, added } = grantPreview(rows, new Set(sessionIds));
      try {
        await add({
          displayName,
          sessionIds,
          ...(description.length === 0 ? {} : { description }),
          operationKey: attempt.key,
          language: marketplaceLanguage(t),
          workspacePaths: paths,
          ...(added.length === 0 ? {} : { addWorkspaces: true }),
        });
      } catch (error: unknown) {
        setCause(error);
        setBusy(false);
        return;
      }
      count += 1;
      setCreated((current) => new Set([...current, draft.id]));
    }
    setBusy(false);
    onDone(count);
  };

  return {
    rows,
    folders,
    colors,
    drafts,
    created,
    pending: pending.length,
    ready,
    busy,
    cause,
    editing,
    setEditing,
    update,
    pick(id, sessionIds, on) {
      setDrafts((current) =>
        current.map((draft) => {
          if (draft.id !== id) return draft;
          const next = new Set(draft.sessionIds);
          for (const sessionId of sessionIds) {
            if (on) next.add(sessionId);
            else next.delete(sessionId);
          }
          return {
            ...draft,
            sessionIds: rows.map((row) => row.sessionId).filter((s) => next.has(s)),
          };
        }),
      );
    },
    addDraft() {
      const id = draftId();
      setDrafts((current) => [...current, { id, name: '', description: '', sessionIds: [] }]);
      setEditing(id);
    },
    removeDraft(id) {
      setDrafts((current) => current.filter((draft) => draft.id !== id));
      if (editing === id) setEditing(undefined);
    },
    create,
  };
}

interface FolderShare {
  folder: SessionWorkspace;
  picked: number;
  adds: boolean;
}

function draftFolders(plan: SessionBotPlan, draft: SessionBotDraft): FolderShare[] {
  const chosen = new Set(draft.sessionIds);
  const adding = new Set(grantPreview(plan.rows, chosen).added);
  return plan.folders.flatMap((folder) => {
    const picked = folder.sessionIds.filter((id) => chosen.has(id)).length;
    return picked === 0 ? [] : [{ folder, picked, adds: adding.has(folder.path) }];
  });
}

export function SessionBotPlanList({
  plan,
  t,
}: {
  plan: SessionBotPlan;
  t: BotHarnessTranslate;
}): ReactElement {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [now] = useState(() => Date.now());
  const byId = new Map(plan.rows.map((row) => [row.sessionId, row]));

  const badge = (folder: SessionWorkspace, size: 'md' | 'sm') => (
    <SessionFolderBadge
      name={folder.name}
      look={folder.look}
      color={plan.colors.get(folder.name)}
      size={size}
    />
  );

  const describe = (
    draft: SessionBotDraft,
    shares: readonly FolderShare[],
    home: SessionWorkspace | undefined,
  ): ReactElement => {
    if (draft.sessionIds.length === 0)
      return <span {...stylex.props(styles.warn)}>{t('intro.import.plan.empty')}</span>;
    if (draft.sessionIds.length > SESSION_BOT_MAX)
      return (
        <span {...stylex.props(styles.warn)}>
          {t('intro.import.plan.over', { max: SESSION_BOT_MAX })}
        </span>
      );
    return (
      <span {...stylex.props(styles.summary)}>
        <span>{t('intro.import.plan.count', { count: draft.sessionIds.length })}</span>
        {shares.map(({ folder, adds }) => (
          <span
            key={folder.key}
            title={folder.path}
            data-import-bot-folder={folder.path}
            {...stylex.props(styles.chip)}
          >
            {folder === home ? null : badge(folder, 'sm')}
            {folder.name}
            {adds ? <Tag tone="info">{t('intro.import.plan.newWorkspace')}</Tag> : null}
          </span>
        ))}
      </span>
    );
  };

  const owners = (draft: SessionBotDraft, folder: SessionWorkspace): string[] => {
    const ids = new Set(folder.sessionIds);
    return plan.drafts
      .filter((other) => other.id !== draft.id && other.sessionIds.some((id) => ids.has(id)))
      .map((other) => other.name.trim() || t('intro.import.plan.namePlaceholder'));
  };

  const editor = (draft: SessionBotDraft): ReactElement => {
    const chosen = new Set(draft.sessionIds);
    return (
      <div {...stylex.props(styles.editor)}>
        <Input
          aria-label={t('bot.create.about.label')}
          placeholder={t('bot.create.about.placeholder')}
          value={draft.description}
          disabled={plan.busy}
          data-import-bot-about=""
          onChange={(event) => plan.update(draft.id, { description: event.currentTarget.value })}
        />
        <div
          {...stylex.props(styles.folders)}
          role="group"
          aria-label={t('intro.import.plan.folders')}
          data-import-bot-sessions=""
        >
          {plan.folders.map((folder) => {
            const picked = folder.sessionIds.filter((id) => chosen.has(id)).length;
            const all = picked === folder.sessionIds.length;
            const shown = open.has(folder.key);
            const elsewhere = owners(draft, folder);
            return (
              <div
                key={folder.key}
                {...stylex.props(styles.folder)}
                data-import-folder={folder.path}
              >
                <div {...stylex.props(styles.folderHead)}>
                  {badge(folder, 'md')}
                  <Checkbox
                    checked={all}
                    indeterminate={picked > 0 && !all}
                    title={folder.path}
                    label={
                      <span {...stylex.props(styles.folderLabel)}>
                        <span>{folder.name}</span>
                        <span {...stylex.props(styles.meta, styles.path)}>
                          {folder.worktrees.length === 0
                            ? folder.path
                            : `${folder.path} · ${t('intro.import.plan.worktrees', {
                                count: folder.worktrees.length,
                              })}`}
                        </span>
                      </span>
                    }
                    onChange={(on) => plan.pick(draft.id, folder.sessionIds, on)}
                  />
                  <span {...stylex.props(styles.grow)} />
                  {elsewhere.length > 0 ? (
                    <span {...stylex.props(styles.meta)} data-import-folder-elsewhere="">
                      {t('intro.import.plan.alsoIn', {
                        names: elsewhere.join(t('intro.import.join')),
                      })}
                    </span>
                  ) : null}
                  <span {...stylex.props(styles.meta)}>
                    {t('intro.import.plan.picked', {
                      selected: picked,
                      total: folder.sessionIds.length,
                    })}
                  </span>
                  <IconButton
                    type="button"
                    size="inline"
                    aria-label={t(shown ? 'intro.import.plan.hide' : 'intro.import.plan.show', {
                      name: folder.name,
                    })}
                    aria-expanded={shown}
                    data-import-folder-toggle={folder.path}
                    onClick={() =>
                      setOpen((current) => {
                        const next = new Set(current);
                        if (shown) next.delete(folder.key);
                        else next.add(folder.key);
                        return next;
                      })
                    }
                  >
                    <Icon name={shown ? 'chevron-down' : 'chevron-right'} />
                  </IconButton>
                </div>
                {shown ? (
                  <div {...stylex.props(styles.sessions)}>
                    {folder.sessionIds.map((id) => {
                      const row = byId.get(id);
                      if (row === undefined) return null;
                      return (
                        <div key={id} {...stylex.props(styles.session)} data-import-session={id}>
                          <Checkbox
                            checked={chosen.has(id)}
                            label={row.title ?? t('bot.create.sessions.untitled')}
                            onChange={(on) => plan.pick(draft.id, [id], on)}
                          />
                          <span {...stylex.props(styles.meta, styles.indent)}>
                            {sessionSummary(row, now, t)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div {...stylex.props(styles.plan)} data-session-bot-plan="">
      <ListCard label={t('intro.import.plan.title')}>
        {plan.drafts.map((draft) => {
          const done = plan.created.has(draft.id);
          const locked = done || plan.busy;
          const shares = draftFolders(plan, draft);
          const home = [...shares].sort((a, b) => b.picked - a.picked)[0]?.folder;
          return (
            <ListCardItem
              key={draft.id}
              data={{
                'data-import-bot': draft.name,
                'data-import-bot-created': done ? '' : undefined,
              }}
              leading={
                done ? (
                  <span {...stylex.props(styles.done)} title={t('intro.import.plan.created')}>
                    <Icon name="check" />
                  </span>
                ) : home !== undefined ? (
                  badge(home, 'md')
                ) : (
                  <Icon name="bot" />
                )
              }
              title={
                <Input
                  aria-label={t('intro.import.plan.name')}
                  placeholder={t('intro.import.plan.namePlaceholder')}
                  value={draft.name}
                  disabled={locked}
                  className={stylex.props(styles.name).className}
                  onChange={(event) => plan.update(draft.id, { name: event.currentTarget.value })}
                />
              }
              summary={done ? t('intro.import.plan.created') : describe(draft, shares, home)}
              trailing={
                done ? undefined : (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={plan.busy}
                      aria-expanded={plan.editing === draft.id}
                      data-import-bot-edit=""
                      onClick={() =>
                        plan.setEditing(plan.editing === draft.id ? undefined : draft.id)
                      }
                    >
                      {t(
                        plan.editing === draft.id
                          ? 'intro.import.plan.editDone'
                          : 'intro.import.plan.edit',
                      )}
                    </Button>
                    <IconButton
                      type="button"
                      aria-label={t('intro.import.plan.remove', {
                        name: draft.name.trim() || t('intro.import.plan.namePlaceholder'),
                      })}
                      disabled={plan.busy}
                      data-import-bot-remove=""
                      onClick={() => plan.removeDraft(draft.id)}
                    >
                      <Icon name="x" />
                    </IconButton>
                  </>
                )
              }
              detail={plan.editing === draft.id && !done ? editor(draft) : undefined}
            />
          );
        })}
      </ListCard>
      <div {...stylex.props(styles.bar)}>
        <Button
          type="button"
          variant="outline"
          size="sm"
          icon={<Icon name="plus" />}
          disabled={plan.busy}
          data-import-bot-add=""
          onClick={plan.addDraft}
        >
          {t('intro.import.plan.add')}
        </Button>
      </div>
      {plan.cause === undefined ? null : (
        <div role="status" data-intro-import-create-failed="">
          <ReadFailure
            retryLabel={t('intro.import.plan.retry')}
            busy={plan.busy}
            onRetry={() => void plan.create()}
          >
            {t('intro.import.plan.failed', { error: personaBotCreateError(plan.cause, t) })}
          </ReadFailure>
        </div>
      )}
    </div>
  );
}

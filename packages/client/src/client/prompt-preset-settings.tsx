import { Icon } from './ds/icon.js';
import { Tag } from './ds/tag.js';
import { Button } from './ds/button.js';
import { useRef, useState, type ReactElement } from 'react';

import * as stylex from '@stylexjs/stylex';

import type { BridgeActions } from './actions.js';
import { errorMessage } from './bridge.js';
import { BotDefaultRow } from './bot-default-row.js';
import type { ChannelSidebarEntryProps } from './channel-sidebar.js';
import { Callout } from './ds/callout.js';
import { FieldStack, TextAreaField, TextField } from './ds/field.js';
import { ConfirmDialog, DangerTextButton, FormDialog } from './ds/form-dialog.js';
import { IconButton } from './ds/icon-button.js';
import { GroupHeading } from './ds/group-heading.js';
import { Note } from './ds/note.js';
import { Select } from './ds/select.js';
import { SettingsRow, SettingsSection } from './ds/settings-row.js';
import { ink, layer, space, style, type as text } from './ds/tobs.stylex.js';
import { Tooltip } from './ds/tooltip.js';
import type { BotHarnessTranslate } from './locale.js';
import { LoadingSkeleton } from './loading-skeleton.js';
import { useMountedResource } from './mounted-resource.js';
import { PendingApply } from './pending-apply.js';
import { SidebarCardList, SidebarCardRow } from './sidebar-card.js';

type PromptActions = Pick<
  BridgeActions,
  | 'promptParts'
  | 'promptPresets'
  | 'promptPresetCreate'
  | 'promptPresetUpdate'
  | 'promptPresetDelete'
  | 'promptGlobalSet'
  | 'botPrompt'
  | 'botPromptSet'
>;
type PartView = NonNullable<
  Awaited<ReturnType<NonNullable<PromptActions['promptParts']>>>
>['parts'][number];
type PresetView = NonNullable<
  Awaited<ReturnType<NonNullable<PromptActions['promptPresets']>>>
>['presets'][number];
type BotPromptView = Awaited<ReturnType<NonNullable<PromptActions['botPrompt']>>>;
type Source = BotPromptView['parts'][number]['source'];
type Layer = Record<string, { text: string; base: string }>;
type Draft = Record<string, string>;

const BUILT_IN = 'built-in';
const FOLLOW = 'global';

const styles = stylex.create({
  page: {
    display: 'flex',
    flexDirection: 'column',
    gap: space.x4,
    minWidth: 0,
  },
  check: { display: 'inline-flex', color: ink.primary },
  meta: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.x2,
  },
  heading: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.x2,
  },
  explain: {
    flexBasis: '100%',
    margin: 0,
    padding: space.x3,
    borderRadius: style.radiusContainer,
    backgroundColor: layer.raised,
    color: ink.secondary,
    fontSize: text.captionSize,
    lineHeight: text.captionLine,
    whiteSpace: 'pre-wrap',
  },
  part: {
    backgroundColor: layer.well,
    borderRadius: style.radiusContainer,
    padding: space.x3,
  },
  summary: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.x2,
    cursor: 'pointer',
    fontSize: style.textUiSize,
    lineHeight: style.textUiLine,
  },
  body: {
    display: 'flex',
    flexDirection: 'column',
    gap: space.x2,
    marginTop: space.x3,
  },
  actions: { display: 'flex', flexWrap: 'wrap', gap: space.x2 },
  block: {
    margin: 0,
    padding: space.x3,
    borderRadius: style.radiusContainer,
    backgroundColor: layer.raised,
    fontSize: text.captionSize,
    lineHeight: text.captionLine,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
  },
});

export function PromptInfo({ info, t }: { info: string; t: BotHarnessTranslate }): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Tooltip label={info} side="bottom">
        <IconButton
          size="inline"
          aria-label={t('promptInspect.howItWorks')}
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <Icon name="info" />
        </IconButton>
      </Tooltip>
      {open ? <p {...stylex.props(styles.explain)}>{info}</p> : null}
    </>
  );
}

function partLabel(t: BotHarnessTranslate, id: string): string {
  const key = ('prompts.part.' + id) as Parameters<BotHarnessTranslate>[0];
  const label = t(key);
  return label === key ? id : label;
}

function sourceLabel(t: BotHarnessTranslate, source: Source): string {
  if (source === 'bot') return t('prompts.source.bot');
  if (source === 'preset') return t('prompts.source.preset');
  if (source === 'global') return t('prompts.source.global');
  return t('prompts.source.builtIn');
}

function edits(layer: Layer, draft: Draft, inherited: (id: string) => string) {
  const result: Record<string, string | null> = {};
  for (const [id, value] of Object.entries(draft)) {
    if (value.trim() === '' || value === inherited(id)) {
      if (layer[id] !== undefined) result[id] = null;
    } else if (value !== layer[id]?.text) result[id] = value;
  }
  return result;
}

function PartsEditor({
  parts,
  layer,
  draft,
  inherited,
  setDraft,
  t,
}: {
  parts: readonly PartView[];
  layer: Layer;
  draft: Draft;
  inherited: (id: string) => { text: string; source: Source };
  setDraft(next: Draft): void;
  t: BotHarnessTranslate;
}): ReactElement {
  const [showDefault, setShowDefault] = useState<string>();
  const group = (kind: PartView['kind']) => {
    const list = parts.filter((part) => part.kind === kind);
    return (
      <section aria-label={t(kind === 'system' ? 'prompts.kind.system' : 'prompts.kind.turn')}>
        <GroupHeading
          quiet
          label={t(kind === 'system' ? 'prompts.kind.system' : 'prompts.kind.turn')}
          count={<Tag tone="neutral">{list.length}</Tag>}
        />
        <FieldStack>
          {list.map((part) => {
            const own = layer[part.id];
            const drafted = draft[part.id];
            const fallback = inherited(part.id);
            const value = drafted ?? own?.text ?? fallback.text;
            const edited = drafted === undefined ? own !== undefined : drafted !== fallback.text;
            const defaultChanged =
              own !== undefined && drafted === undefined && own.base !== part.defaultHash;
            return (
              <details key={part.id} {...stylex.props(styles.part)} data-prompt-part={part.id}>
                <summary {...stylex.props(styles.summary)}>
                  <span>{partLabel(t, part.id)}</span>
                  <Tag tone={edited ? 'success' : 'neutral'}>
                    {edited ? t('prompts.source.here') : sourceLabel(t, fallback.source)}
                  </Tag>
                  {defaultChanged ? <Tag tone="warning">{t('prompts.defaultChanged')}</Tag> : null}
                </summary>
                <div {...stylex.props(styles.body)}>
                  <TextAreaField
                    label={t('prompts.text')}
                    value={value}
                    rows={Math.min(14, Math.max(4, Math.ceil(value.length / 90)))}
                    onChange={(next) => setDraft({ ...draft, [part.id]: next })}
                  />
                  <div {...stylex.props(styles.actions)}>
                    {edited ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setDraft({ ...draft, [part.id]: fallback.text })}
                      >
                        {t('prompts.reset', {
                          source: sourceLabel(t, fallback.source),
                        })}
                      </Button>
                    ) : null}
                    {defaultChanged ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setShowDefault(showDefault === part.id ? undefined : part.id)
                        }
                      >
                        {t('prompts.showDefault')}
                      </Button>
                    ) : null}
                  </div>
                  {showDefault === part.id ? (
                    <>
                      <Note>{t('prompts.defaultChangedHint')}</Note>
                      <pre {...stylex.props(styles.block)}>{part.defaultText}</pre>
                    </>
                  ) : null}
                </div>
              </details>
            );
          })}
        </FieldStack>
      </section>
    );
  };
  return (
    <>
      {group('system')}
      {group('turn')}
    </>
  );
}

type LimitView = NonNullable<
  Awaited<ReturnType<NonNullable<PromptActions['promptParts']>>>
>['limits'][number];
type LimitLayer = Partial<Record<string, number>>;
type LimitDraft = Record<string, string>;

function limitEdits(
  catalog: readonly LimitView[],
  layer: LimitLayer,
  draft: LimitDraft,
  inherited: (id: string) => number,
): { edits: Record<string, number | null>; invalid: boolean } {
  const result: Record<string, number | null> = {};
  let invalid = false;
  for (const [id, raw] of Object.entries(draft)) {
    const limit = catalog.find((entry) => entry.id === id);
    if (limit === undefined) continue;
    if (raw.trim() === '') {
      if (layer[id] !== undefined) result[id] = null;
      continue;
    }
    const value = Number(raw);
    if (!Number.isInteger(value) || value < limit.min || value > limit.max) {
      invalid = true;
      continue;
    }
    if (value === inherited(id) && layer[id] === undefined) continue;
    if (value === inherited(id)) result[id] = null;
    else if (value !== layer[id]) result[id] = value;
  }
  return { edits: result, invalid };
}

function LimitsEditor({
  catalog,
  layer,
  draft,
  inherited,
  setDraft,
  t,
}: {
  catalog: readonly LimitView[];
  layer: LimitLayer;
  draft: LimitDraft;
  inherited: (id: string) => { value: number; source: Source };
  setDraft(next: LimitDraft): void;
  t: BotHarnessTranslate;
}): ReactElement {
  const group = (kind: LimitView['group']) => (
    <section aria-label={t(kind === 'inbox' ? 'prompts.limits.inbox' : 'prompts.limits.review')}>
      <GroupHeading
        quiet
        label={t(kind === 'inbox' ? 'prompts.limits.inbox' : 'prompts.limits.review')}
        count=""
      />
      <FieldStack>
        {catalog
          .filter((limit) => limit.group === kind)
          .map((limit) => {
            const fallback = inherited(limit.id);
            const own = layer[limit.id];
            const drafted = draft[limit.id];
            const value = drafted ?? String(own ?? fallback.value);
            const number = Number(value);
            const edited =
              drafted === undefined
                ? own !== undefined
                : value.trim() !== '' && number !== fallback.value;
            const invalid =
              value.trim() !== '' &&
              (!Number.isInteger(number) || number < limit.min || number > limit.max);
            return (
              <div key={limit.id} data-prompt-limit={limit.id}>
                <TextField
                  label={
                    <span {...stylex.props(styles.meta)}>
                      {t(('prompts.limit.' + limit.id) as Parameters<BotHarnessTranslate>[0])}
                      <Tag tone={edited ? 'success' : 'neutral'}>
                        {edited ? t('prompts.source.here') : sourceLabel(t, fallback.source)}
                      </Tag>
                    </span>
                  }
                  hint={t('prompts.limits.range', {
                    min: limit.min,
                    max: limit.max,
                    value: limit.defaultValue,
                  })}
                  error={
                    invalid
                      ? t('prompts.limits.invalid', {
                          min: limit.min,
                          max: limit.max,
                        })
                      : undefined
                  }
                  inputMode="numeric"
                  value={value}
                  onChange={(next) => setDraft({ ...draft, [limit.id]: next.trim() })}
                />
                {edited ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setDraft({ ...draft, [limit.id]: String(fallback.value) })}
                  >
                    {t('prompts.reset', {
                      source: sourceLabel(t, fallback.source),
                    })}
                  </Button>
                ) : null}
              </div>
            );
          })}
      </FieldStack>
    </section>
  );
  return (
    <details {...stylex.props(styles.part)} data-prompt-limits="">
      <summary {...stylex.props(styles.summary)}>
        <span>{t('prompts.limits.title')}</span>
      </summary>
      <div {...stylex.props(styles.body)}>
        <Note>{t('prompts.limits.hint')}</Note>
        {group('inbox')}
        {group('review')}
      </div>
    </details>
  );
}

type Library = {
  parts: PartView[];
  limits: LimitView[];
  presets: PresetView[];
  globalPresetId: string | null;
};

async function loadLibrary(actions: PromptActions): Promise<Library> {
  const [parts, presets] = await Promise.all([actions.promptParts!(), actions.promptPresets!()]);
  return { parts: parts.parts, limits: parts.limits, ...presets };
}

type Editor =
  | { mode: 'create'; name: string; draft: Draft; limits: LimitDraft; base: Library }
  | {
      mode: 'edit';
      preset: PresetView;
      name: string;
      draft: Draft;
      limits: LimitDraft;
      base: Library;
    };

export function PromptPresetSettings({
  actions,
  t,
}: {
  actions: PromptActions;
  t: BotHarnessTranslate;
}): ReactElement | null {
  const [library, setLibrary] = useState<Library>();
  const [loadError, setLoadError] = useState<string>();
  const [editor, setEditor] = useState<Editor>();
  const [deleting, setDeleting] = useState<PresetView>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const reads = useRef({ latest: 0, live: false });
  const read = (): Promise<void> => {
    const seq = ++reads.current.latest;
    const current = () => reads.current.live && seq === reads.current.latest;
    return loadLibrary(actions).then(
      (next) => {
        if (!current()) return;
        setLibrary(next);
        setLoadError(undefined);
      },
      (cause: unknown) => {
        if (current()) setLoadError(errorMessage(cause));
      },
    );
  };
  const mount = useMountedResource<HTMLElement>(() => {
    if (actions.promptParts === undefined) return undefined;
    reads.current.live = true;
    const refresh = (): void => {
      if (document.visibilityState === 'visible') void read();
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      reads.current.live = false;
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [actions]);
  if (actions.promptParts === undefined) return null;

  const close = (): void => {
    setEditor(undefined);
    setDeleting(undefined);
    setError(undefined);
  };
  const run = (operation: () => Promise<unknown>, keepOpen = false): void => {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    void operation()
      .then(async () => {
        if (!keepOpen) close();
        await read();
      })
      .catch((cause: unknown) => setError(errorMessage(cause)))
      .finally(() => setBusy(false));
  };
  const labels = { close: t('common.close'), cancel: t('common.cancel') };
  const catalog = editor?.base ?? library;
  const builtInLimit = (id: string) => ({
    value: catalog?.limits.find((limit) => limit.id === id)?.defaultValue ?? 0,
    source: 'built-in' as Source,
  });
  const builtIn = (id: string) => ({
    text: catalog?.parts.find((part) => part.id === id)?.defaultText ?? '',
    source: 'built-in' as Source,
  });

  const dialog = (() => {
    if (library === undefined) return null;
    if (deleting !== undefined)
      return (
        <ConfirmDialog
          title={t('prompts.deleteTitle', { name: deleting.name })}
          labels={labels}
          confirmLabel={t('prompts.delete')}
          busy={busy}
          error={error}
          onCancel={() => setDeleting(undefined)}
          onConfirm={() => run(() => actions.promptPresetDelete!(deleting.id))}
        >
          <Note>{t('prompts.deleteBody')}</Note>
        </ConfirmDialog>
      );
    if (editor === undefined) return null;
    const layer: Layer = editor.mode === 'edit' ? editor.preset.parts : {};
    const changes = edits(layer, editor.draft, (id) => builtIn(id).text);
    const limitLayer: LimitLayer = editor.mode === 'edit' ? editor.preset.limits : {};
    const limitChanges = limitEdits(
      editor.base.limits,
      limitLayer,
      editor.limits,
      (id) => builtInLimit(id).value,
    );
    const name = editor.name.trim();
    const unchanged =
      editor.mode === 'edit' &&
      name === editor.preset.name &&
      Object.keys(changes).length === 0 &&
      Object.keys(limitChanges.edits).length === 0;
    return (
      <FormDialog
        title={
          editor.mode === 'create'
            ? t('prompts.createTitle')
            : t('prompts.editTitle', { name: editor.preset.name })
        }
        size="wide"
        scroll
        labels={labels}
        submitLabel={editor.mode === 'create' ? t('prompts.create') : t('prompts.save')}
        submitData={{ 'data-prompt-preset-submit': editor.mode }}
        submitDisabled={name === '' || unchanged || limitChanges.invalid}
        busy={busy}
        error={error}
        onCancel={close}
        onSubmit={() =>
          run(() =>
            editor.mode === 'create'
              ? actions.promptPresetCreate!(name, changes, limitChanges.edits)
              : actions.promptPresetUpdate!(editor.preset.id, {
                  ...(name === editor.preset.name ? {} : { name }),
                  ...(Object.keys(changes).length === 0 ? {} : { parts: changes }),
                  ...(Object.keys(limitChanges.edits).length === 0
                    ? {}
                    : { limits: limitChanges.edits }),
                  expectedRevision: editor.preset.revision,
                }),
          )
        }
        secondary={
          editor.mode === 'edit' ? (
            <DangerTextButton
              disabled={busy}
              onClick={() => {
                setError(undefined);
                setDeleting(editor.preset);
              }}
            >
              {t('prompts.delete')}
            </DangerTextButton>
          ) : undefined
        }
      >
        <FieldStack>
          <TextField
            label={t('prompts.name')}
            value={editor.name}
            initialFocus
            autoComplete="off"
            onChange={(next) => setEditor({ ...editor, name: next })}
          />
          <Note>{t('prompts.editorHint')}</Note>
          <PartsEditor
            parts={editor.base.parts}
            layer={layer}
            draft={editor.draft}
            inherited={builtIn}
            setDraft={(draft) => setEditor({ ...editor, draft })}
            t={t}
          />
          <LimitsEditor
            catalog={editor.base.limits}
            layer={limitLayer}
            draft={editor.limits}
            inherited={builtInLimit}
            setDraft={(limits) => setEditor({ ...editor, limits })}
            t={t}
          />
        </FieldStack>
      </FormDialog>
    );
  })();

  const options = [
    { value: BUILT_IN, label: t('prompts.builtIn') },
    ...(library?.presets ?? []).map((preset) => ({
      value: preset.id,
      label: preset.name,
    })),
  ];
  return (
    <>
      <SettingsSection
        rootRef={mount}
        data={{ 'data-prompt-preset-settings': '' }}
        title={
          <span {...stylex.props(styles.heading)}>
            {t('prompts.title')}
            <PromptInfo info={`${t('prompts.description')}\n\n${t('prompts.info')}`} t={t} />
          </span>
        }
      >
        {library === undefined ? (
          loadError === undefined ? (
            <LoadingSkeleton kind="sidebar" label={t('prompts.title')} />
          ) : (
            <Note tone="danger">{loadError}</Note>
          )
        ) : (
          <>
            <SettingsRow
              title={t('prompts.global')}
              description={t('prompts.globalHint')}
              data={{ 'data-prompt-global': '' }}
              control={
                <Select
                  label={t('prompts.global')}
                  value={library.globalPresetId ?? BUILT_IN}
                  options={options}
                  disabled={busy}
                  onChange={(value) =>
                    run(() => actions.promptGlobalSet!(value === BUILT_IN ? null : value), true)
                  }
                />
              }
            />
            <SettingsRow
              title={t('prompts.new')}
              data={{ 'data-prompt-preset-new': '' }}
              control={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setError(undefined);
                    setEditor({
                      mode: 'create',
                      name: '',
                      draft: {},
                      limits: {},
                      base: library,
                    });
                  }}
                >
                  {t('prompts.create')}
                </Button>
              }
            />
            {library.presets.map((preset) => {
              const changed = Object.keys(preset.parts).length + Object.keys(preset.limits).length;
              const stale = Object.entries(preset.parts).some(
                ([id, part]) =>
                  part.base !== library.parts.find((entry) => entry.id === id)?.defaultHash,
              );
              return (
                <SettingsRow
                  key={preset.id}
                  title={preset.name}
                  data={{ 'data-prompt-preset': preset.id }}
                  description={
                    <span {...stylex.props(styles.meta)}>
                      {preset.id === library.globalPresetId ? (
                        <Tag tone="success">{t('prompts.globalTag')}</Tag>
                      ) : null}
                      {stale ? <Tag tone="warning">{t('prompts.defaultChanged')}</Tag> : null}
                      <span>
                        {changed === 0
                          ? t('prompts.bot.none')
                          : t('prompts.changed', { count: changed })}
                      </span>
                    </span>
                  }
                  control={
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setError(undefined);
                        setEditor({
                          mode: 'edit',
                          preset,
                          name: preset.name,
                          draft: {},
                          limits: {},
                          base: library,
                        });
                      }}
                    >
                      {t('prompts.edit')}
                    </Button>
                  }
                />
              );
            })}
            {error === undefined || editor !== undefined || deleting !== undefined ? null : (
              <Note tone="danger">{error}</Note>
            )}
            {loadError === undefined ? null : (
              <SettingsRow
                title={
                  <Note tone="danger">{t('prompts.refreshFailed', { error: loadError })}</Note>
                }
                data={{ 'data-prompt-refresh-error': '' }}
                control={
                  <Button variant="outline" size="sm" onClick={() => void read()}>
                    {t('prompts.retry')}
                  </Button>
                }
              />
            )}
          </>
        )}
      </SettingsSection>
      {dialog}
    </>
  );
}

type BotState = { library: Library; view: BotPromptView };

export function BotPromptSettingsEntry({
  botSlug,
  actions,
  t,
}: ChannelSidebarEntryProps): ReactElement | null {
  const [state, setState] = useState<BotState>();
  const [loadError, setLoadError] = useState<string>();
  const [draft, setDraft] = useState<Draft>();
  const [limitDraft, setLimitDraft] = useState<LimitDraft>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const load = async (slug: string): Promise<BotState> => {
    const [library, view] = await Promise.all([loadLibrary(actions), actions.botPrompt!(slug)]);
    return { library, view };
  };
  const mount = useMountedResource<HTMLDivElement>(() => {
    let live = true;
    if (botSlug !== undefined && actions.botPrompt !== undefined)
      load(botSlug)
        .then((next) => {
          if (live) setState(next);
        })
        .catch((cause: unknown) => {
          if (live) setLoadError(errorMessage(cause));
        });
    return () => {
      live = false;
    };
  }, [actions, botSlug]);
  if (botSlug === undefined || actions.botPrompt === undefined) return null;

  const run = (change: Parameters<NonNullable<PromptActions['botPromptSet']>>[1]): void => {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    void actions.botPromptSet!(botSlug, change)
      .then(async () => {
        if (change.parts !== undefined) setDraft(undefined);
        if (change.limits !== undefined) setLimitDraft({});
        setState(await load(botSlug));
      })
      .catch((cause: unknown) => setError(errorMessage(cause)))
      .finally(() => setBusy(false));
  };

  const page = (body: ReactElement) => (
    <div ref={mount} data-bot-prompt-settings="" {...stylex.props(styles.page)}>
      {body}
    </div>
  );
  if (state === undefined)
    return page(
      loadError === undefined ? (
        <LoadingSkeleton kind="sidebar" label={t('prompts.title')} />
      ) : (
        <Note tone="danger">{loadError}</Note>
      ),
    );

  const { library, view } = state;
  const presetOf = (id: string | null) =>
    id === null ? undefined : library.presets.find((preset) => preset.id === id);
  const globalPreset = presetOf(view.globalPresetId);
  const chosen = presetOf(view.presetId);
  const below = (id: string): { text: string; source: Source } => {
    const fromPreset = chosen?.parts[id as keyof typeof chosen.parts];
    if (fromPreset !== undefined) return { text: fromPreset.text, source: 'preset' };
    const fromGlobal = globalPreset?.parts[id as keyof typeof globalPreset.parts];
    if (fromGlobal !== undefined) return { text: fromGlobal.text, source: 'global' };
    return {
      text: library.parts.find((part) => part.id === id)?.defaultText ?? '',
      source: 'built-in',
    };
  };
  const layer: Layer = Object.fromEntries(
    view.parts
      .filter((part) => part.source === 'bot')
      .map((part) => [
        part.id,
        {
          text: part.text,
          base: part.defaultChanged
            ? ''
            : (library.parts.find((entry) => entry.id === part.id)?.defaultHash ?? ''),
        },
      ]),
  );
  const own = Object.keys(layer).length;
  const limitLayer: LimitLayer = Object.fromEntries(
    view.limits.filter((limit) => limit.source === 'bot').map((limit) => [limit.id, limit.value]),
  );
  const limitBelow = (id: string): { value: number; source: Source } => {
    const fromPreset = chosen?.limits[id as keyof typeof chosen.limits];
    if (fromPreset !== undefined) return { value: fromPreset, source: 'preset' };
    const fromGlobal = globalPreset?.limits[id as keyof typeof globalPreset.limits];
    if (fromGlobal !== undefined) return { value: fromGlobal, source: 'global' };
    return {
      value: library.limits.find((limit) => limit.id === id)?.defaultValue ?? 0,
      source: 'built-in',
    };
  };
  const limitChanges = limitEdits(
    library.limits,
    limitLayer,
    limitDraft,
    (id) => limitBelow(id).value,
  );
  const cards = [
    {
      id: FOLLOW,
      title: t('prompts.bot.follow'),
      meta: t('prompts.bot.followHint', {
        name: globalPreset?.name ?? t('prompts.builtIn'),
      }),
    },
    ...library.presets.map((preset) => ({
      id: preset.id,
      title: preset.name,
      meta: t('prompts.changed', {
        count: Object.keys(preset.parts).length + Object.keys(preset.limits).length,
      }),
    })),
  ];
  const selected = view.presetId ?? FOLLOW;
  const changes = draft === undefined ? {} : edits(layer, draft, (id) => below(id).text);

  return page(
    <>
      <div {...stylex.props(styles.heading)}>
        <Note>{t('prompts.bot.hint')}</Note>
        {view.pending ? <Tag tone="warning">{t('promptInspect.pending')}</Tag> : null}
        <PromptInfo info={t('prompts.info')} t={t} />
      </div>
      {view.pending ? (
        <>
          <Note>{t('prompts.pendingHint')}</Note>
          <PendingApply
            botSlug={botSlug}
            actions={actions}
            t={t}
            onApplied={() => void load(botSlug).then(setState, () => undefined)}
          />
        </>
      ) : null}
      <BotDefaultRow
        section="prompts"
        value={globalPreset?.name ?? t('prompts.builtIn')}
        actions={actions}
        disabled={draft !== undefined || Object.keys(limitDraft).length > 0}
        t={t}
      />
      <section aria-label={t('prompts.bot.presets')}>
        <GroupHeading
          quiet
          label={t('prompts.bot.presets')}
          count={<Tag tone="neutral">{cards.length}</Tag>}
        />
        <SidebarCardList label={t('prompts.bot.presets')}>
          {cards.map((card) => {
            const active = card.id === selected;
            return (
              <SidebarCardRow
                key={card.id}
                icon="file-text"
                title={card.title}
                meta={card.meta}
                selection={{ checked: active }}
                disabled={busy}
                trailing={
                  active ? (
                    <span {...stylex.props(styles.check)}>
                      <Icon name="check" size={16} />
                    </span>
                  ) : undefined
                }
                {...(active
                  ? {}
                  : {
                      onClick: () => run({ presetId: card.id === FOLLOW ? null : card.id }),
                    })}
              />
            );
          })}
        </SidebarCardList>
      </section>
      <section aria-label={t('prompts.bot.overrides')}>
        <GroupHeading
          quiet
          label={t('prompts.bot.overrides')}
          count={<Tag tone="neutral">{own}</Tag>}
        />
        {draft === undefined ? (
          <SettingsRow
            title={own === 0 ? t('prompts.bot.none') : t('prompts.changed', { count: own })}
            control={
              <Button variant="outline" size="sm" onClick={() => setDraft({})}>
                {t('prompts.edit')}
              </Button>
            }
          />
        ) : (
          <FieldStack>
            <PartsEditor
              parts={library.parts}
              layer={layer}
              draft={draft}
              inherited={below}
              setDraft={setDraft}
              t={t}
            />
            <div {...stylex.props(styles.actions)}>
              <Button
                size="sm"
                disabled={busy || Object.keys(changes).length === 0}
                onClick={() => run({ parts: changes })}
              >
                {t('prompts.save')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => setDraft(undefined)}
              >
                {t('common.cancel')}
              </Button>
            </div>
          </FieldStack>
        )}
      </section>
      <section aria-label={t('prompts.limits.title')}>
        <LimitsEditor
          catalog={library.limits}
          layer={limitLayer}
          draft={limitDraft}
          inherited={limitBelow}
          setDraft={setLimitDraft}
          t={t}
        />
        {Object.keys(limitDraft).length === 0 ? null : (
          <div {...stylex.props(styles.actions)}>
            <Button
              size="sm"
              disabled={
                busy || limitChanges.invalid || Object.keys(limitChanges.edits).length === 0
              }
              onClick={() => run({ limits: limitChanges.edits })}
            >
              {t('prompts.save')}
            </Button>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => setLimitDraft({})}>
              {t('common.cancel')}
            </Button>
          </div>
        )}
      </section>
      {view.parts.some((part) => part.source !== 'bot' && part.defaultChanged) ? (
        <Callout tone="muted">{t('prompts.bot.inheritedStale')}</Callout>
      ) : null}
      {error === undefined ? null : <Note tone="danger">{error}</Note>}
    </>,
  );
}

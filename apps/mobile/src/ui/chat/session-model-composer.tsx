import { useQuery } from '@tanstack/react-query';
import { startTransition, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import type { HostCall } from '@botharness/host-client/host-answer';
import { sessionModel } from '@botharness/host-client/session-model';
import type {
  SessionModelChoice,
  SessionModelState,
} from '@botharness/host-protocol/session-model';

import type { TurnTarget } from '@botharness/host-protocol/turn-target';

import { Pressable } from '../primitives/press';
import { modelCatalogCache, sessionModelQueries, stateQuery } from '../../host/session-model-query';

import { space } from '../design/tokens';
import { pressTint, useDesignTheme } from '../design/theme';
import { composerControl } from './composer-chrome';
import { refreshMemberPermissions, useMemberEngines } from '../../host/member-permissions';
import { useStrings } from '../strings';
import { memberEngineRefusal, useMemberEngineNote } from './member-engine-text';
import { ModelTargetIcon } from './model-target-icon';
import { ModelPickerSheet } from './model-picker-sheet';
import { engineEffortName } from '@botharness/host-protocol/subscription-engine';
import { sessionModelKey, sessionModelLabel } from './session-model-label';
import { filterAccessibleName } from './session-model-filter-strip';
import { useHeldProgress } from './use-held-progress';
import {
  catalogDefaultRoute,
  filterSessionModelSections,
  sessionModelFilters,
  sessionModelSections,
  sessionModelEffort,
  type SessionModelRow,
} from './session-model-sections';

export interface ComposerSessionModel {
  slug: string | null;
  sessionId: string | undefined;
  host: HostCall;
  hostId: string;
  enabled: boolean;
  running: boolean;
  target?: TurnTarget | undefined;
}

export function useSessionModelControl({
  host,
  hostId,
  slug,
  sessionId,
  enabled,
  running,
  target,
}: ComposerSessionModel) {
  const t = useStrings();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<SessionModelState>({ override: null, default: null });
  const [saving, setSaving] = useState<string>();
  const [refused, setRefused] = useState<string>();
  const memberEngines = useMemberEngines(host);
  const engineNote = useMemberEngineNote(host);
  const writing = useRef(false);
  const catalogOptions = modelCatalogCache.query(host, hostId);
  const stateOptions = stateQuery(host, slug, sessionId);
  const catalogResult = useQuery({ ...catalogOptions, enabled }, sessionModelQueries);
  const saved = useQuery(
    {
      ...stateOptions,
      enabled: enabled && saving === undefined,
    },
    sessionModelQueries,
  );
  const catalog = catalogResult.data;
  const state =
    sessionId === undefined
      ? {
          ...draft,
          default: saved.data?.default ?? (slug === null ? catalogDefaultRoute(catalog) : null),
        }
      : saved.data;
  const visible = enabled && open;
  const failed =
    (sessionId !== undefined && saved.data === undefined && saved.isError) ||
    (catalog === undefined && catalogResult.isError);
  const ready = state !== undefined && catalog !== undefined;
  const [refreshHeld, holdRefresh] = useHeldProgress();
  const refreshing = catalogResult.isFetching || refreshHeld;
  const stateKey = JSON.stringify(stateOptions.queryKey);

  useLayoutEffect(() => {
    if (!enabled) return;
    void sessionModelQueries.invalidateQueries({ queryKey: JSON.parse(stateKey) });
  }, [enabled, running, sessionId, slug, stateKey]);

  useLayoutEffect(() => {
    if (!enabled) setOpen(false);
  }, [enabled]);

  function reloadState() {
    void sessionModelQueries.invalidateQueries({ queryKey: stateOptions.queryKey });
  }

  function retry() {
    setRefused(undefined);
    void modelCatalogCache.refresh(host, hostId).catch(() => {});
    reloadState();
  }

  function refresh() {
    setRefused(undefined);
    holdRefresh(modelCatalogCache.refresh(host, hostId));
    reloadState();
  }

  function show() {
    Keyboard.dismiss();
    setOpen(true);
    setRefused(undefined);
    void modelCatalogCache.revalidate(host, hostId);
    void refreshMemberPermissions(host).catch(() => undefined);
    reloadState();
  }

  function close() {
    if (!writing.current) setOpen(false);
  }

  async function choose(choice: SessionModelChoice | null, stay = false) {
    if (!ready || writing.current) return;
    if (sessionId === undefined) {
      setDraft({ override: choice, default: null });
      if (!stay) setOpen(false);
      return;
    }
    writing.current = true;
    setSaving(sessionModelKey(choice));
    setRefused(undefined);
    try {
      const value = await sessionModel(host, slug, sessionId, choice);
      sessionModelQueries.setQueryData(stateOptions.queryKey, value);
      if (!stay) setOpen(false);
    } catch (error) {
      setRefused(memberEngineRefusal(error, memberEngines) ?? t.sessionModel.saveFailed);
    } finally {
      writing.current = false;
      setSaving(undefined);
    }
  }

  return {
    state,
    native: slug === null,
    fresh: sessionId === undefined,
    target,
    catalog,
    failed,
    ready,
    refused,
    engineNote,
    retry,
    refresh,
    refreshing,
    show,
    close,
    choose,
    saving,
    visible,
  };
}

type Control = ReturnType<typeof useSessionModelControl>;

function useSessionModelSummary(control: Control) {
  const t = useStrings().sessionModel;
  return sessionModelLabel({
    state: control.state,
    target: control.target,
    catalog: control.catalog,
    strings: control.native
      ? { ...t, defaultLabel: control.fresh ? t.newDefaultLabel : t.nativeDefaultLabel }
      : t,
  });
}

export function useSessionModelMenuLabel(control: Control): string {
  const t = useStrings().sessionModel;
  const { name, effort } = useSessionModelSummary(control);
  return name === undefined ? t.choice : t.menuRow([name, effort].filter(Boolean).join(' · '));
}

export function SessionModelLogo({ control, disabled }: { control: Control; disabled: boolean }) {
  const theme = useDesignTheme();
  const { brand, external, accessible } = useSessionModelSummary(control);
  const size = composerControl(theme);
  return (
    <Pressable
      testID="composer-session-model"
      accessibilityRole="button"
      accessibilityLabel={accessible}
      accessibilityState={{ disabled, expanded: control.visible }}
      disabled={disabled}
      onPress={control.show}
      hitSlop={space.x3}
      android_ripple={{ color: pressTint(theme.color.fg), foreground: true, borderless: true }}
      style={({ pressed }) => ({
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: size / 2,
        backgroundColor: pressed ? theme.layer.raised.inset : undefined,
      })}
    >
      <ModelTargetIcon
        target={{ brand, external }}
        color={theme.color.muted}
        size={theme.type.title.line}
      />
    </Pressable>
  );
}

function useSheetSettled(visible: boolean) {
  const [settled, setSettled] = useState(false);
  if (!visible && settled) setSettled(false);
  useLayoutEffect(() => {
    if (!visible) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => startTransition(() => setSettled(true)));
    });
    return () => cancelAnimationFrame(frame);
  }, [visible]);
  return settled;
}

export function SessionModelPicker({ control }: { control: Control }) {
  const t = useStrings();
  const copy = t.sessionModel;
  const {
    catalog,
    state,
    native,
    fresh,
    visible,
    ready,
    failed,
    refused,
    engineNote,
    saving,
    refreshing,
    close,
    retry,
    refresh,
    choose,
  } = control;
  const [filter, setFilter] = useState<string>();
  if (!visible && filter !== undefined) setFilter(undefined);
  const settled = useSheetSettled(visible);
  const strings = useMemo(
    () => ({
      defaultName: fresh && native ? copy.newDefault : native ? copy.nativeDefault : copy.default,
      subscriptions: copy.subscriptions,
      apiModels: copy.apiModels,
      groups: copy.groups,
      api: copy.api,
      sub: copy.sub,
      other: copy.otherProvider,
    }),
    [copy, fresh, native],
  );
  const defaultChoice = state?.default ?? null;
  const all = useMemo(
    () =>
      !settled || catalog === undefined
        ? []
        : sessionModelSections({ catalog, defaultChoice, native, strings }),
    [catalog, defaultChoice, native, strings, settled],
  );
  const filters = useMemo(() => sessionModelFilters(all, copy.otherProvider), [all, copy]);
  const active = filters.some((entry) => entry.key === filter) ? filter : undefined;
  const sections = useMemo(() => filterSessionModelSections(all, active), [all, active]);
  const current = sessionModelKey(state?.override ?? null);
  const effort = useMemo(
    () =>
      sessionModelEffort(
        catalog,
        state?.override ?? null,
        (id, name) => engineEffortName(id, copy.effort, name),
        copy.effortDefault,
      ),
    [catalog, copy, state?.override],
  );
  const chooseEffort = (id: string) => {
    const override = state?.override;
    if (override == null || override.kind === 'group') return;
    const { effort: _effort, ...bare } = override;
    void choose(id === '' ? bare : { ...bare, effort: id }, true);
  };
  const summary = useSessionModelSummary(control);
  const accessible = (row: SessionModelRow) =>
    copy.accessible([row.name, row.tag, row.detail].filter((part) => part !== undefined));
  const nextTurn =
    ready && summary.pending && summary.name !== undefined
      ? `${summary.name} · ${copy.nextTurnNote}`
      : undefined;
  const hasEngines = all.some((section) =>
    section.rows.some((row) => row.choice?.kind === 'engine'),
  );
  const note =
    [nextTurn, hasEngines ? engineNote : undefined].filter(Boolean).join('\n') || undefined;
  const choices = new Map(all.flatMap((section) => section.rows).map((row) => [row.key, row]));
  return (
    <ModelPickerSheet
      visible={visible}
      title={copy.choice}
      closeLabel={t.close}
      note={note}
      alert={refused}
      failure={failed ? copy.loadFailed : undefined}
      retryLabel={t.retry}
      loading={!failed && (!ready || !settled)}
      refreshLabel={copy.refresh}
      refreshingLabel={copy.refreshing}
      refreshing={refreshing && ready}
      onRefresh={refresh}
      current={current}
      saving={saving}
      savingLabel={copy.saving}
      filters={filters.map((entry) => ({
        ...entry,
        accessible: filterAccessibleName(entry, copy.subscription),
      }))}
      filter={active}
      filterLabel={copy.filters}
      effort={effort}
      effortLabel={copy.effortLevel}
      onEffort={chooseEffort}
      subLabel={copy.subscription}
      onFilter={setFilter}
      sections={sections.map((section) => ({
        id: section.id,
        title: section.title,
        data: section.rows.map((row, index) => ({
          testID: `session-model-option-${row.choice === null ? 'default' : `${row.choice.kind}-${index}`}`,
          key: row.key,
          name: row.name,
          brand: row.brand,
          external: row.external,
          detail: row.detail,
          tag: row.tag,
          disabled: row.disabled,
          accessible: accessible(row),
        })),
      }))}
      onClose={close}
      onRetry={retry}
      onChoose={(key) => {
        const row = choices.get(key);
        if (row !== undefined) void choose(row.choice);
      }}
    />
  );
}

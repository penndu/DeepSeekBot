import { useMemo, useRef, useState } from 'react';
import { hostSettingsDrafts } from './host-settings-drafts.js';
import * as stylex from '@stylexjs/stylex';

import {
  HostAnswerInvalid,
  type ModelRoute,
  type ModelSettingsClient,
} from '@botharness/host-client/bot-settings';
import {
  modelRoutes,
  modelScopeKey,
  modelSettingsResource,
  saveModelPreset,
  setModelGroup,
  setModelRoute,
  modelSub,
  setModelSub,
  type ModelScope,
  type ModelSettingsState,
} from '@botharness/host-client/model-settings';
import { TextField } from './ds/field.js';
import { Note } from './ds/note.js';
import { PillButton } from './ds/pill-button.js';
import { Select } from './ds/select.js';
import { SettingsRow } from './ds/settings-row.js';
import { space } from './ds/tokens.stylex.js';
import type { BotHarnessTranslate } from './locale.js';
import { groupMenuId, groupMenuKey, type ModelMenuFavorites } from './model-menu.js';
import { ModelPicker } from './model-picker.js';
import { modelOptionsOf } from './model-plan-editor.js';
import { SubChoiceList } from './sub-choice-list.js';
import type { SubChoices } from '@botharness/host-client/preset-sub';
import { useSettingsReadOnly } from './settings-read-only.js';
import { useMountedResource } from './mounted-resource.js';

const styles = stylex.create({
  stack: { display: 'flex', flexDirection: 'column', gap: space.x5, minWidth: 0 },
  choices: { display: 'flex', flexDirection: 'column', gap: space.x3 },
  actions: { display: 'flex', gap: space.x2 },
});

type HostModelScope = Exclude<ModelScope, { kind: 'bot' }>;
type PresetCreation =
  | { kind: 'idle' }
  | { kind: 'pending' }
  | { kind: 'unknown' }
  | { kind: 'receipt'; id: string };

function settingsFailure(cause: unknown): 'unsupported' | 'locked' | 'failed' {
  if (unsupported(cause)) return 'unsupported';
  if (
    typeof cause === 'object' &&
    cause !== null &&
    'code' in cause &&
    cause.code === 'invalid-input' &&
    'message' in cause &&
    typeof cause.message === 'string' &&
    cause.message.includes(
      '"agent-default-model" is overridden by a home patch or command-line overlay',
    )
  )
    return 'locked';
  return 'failed';
}

function unsupported(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error.code === 'gateway/method-not-found' ||
      error.code === 'not-supported' ||
      error.code === 'method-not-found')
  );
}

export function RemoteHostModels({
  hostId,
  client,
  available = true,
  t,
}: {
  hostId: string;
  client: ModelSettingsClient;
  available?: boolean;
  t: BotHarnessTranslate;
}) {
  const [owner, setOwner] = useState({ client, generation: 0 });
  if (owner.client !== client) {
    setOwner({ client, generation: owner.generation + 1 });
    return null;
  }
  return (
    <ModelSettingsSession
      key={owner.generation}
      hostId={hostId}
      client={client}
      available={available}
      t={t}
    />
  );
}

function ModelSettingsSession({
  hostId,
  client,
  available,
  t,
}: {
  hostId: string;
  client: ModelSettingsClient;
  available: boolean;
  t: BotHarnessTranslate;
}) {
  const [scope, setScope] = useState<HostModelScope>({ kind: 'global' });
  return (
    <Models
      key={modelScopeKey(scope)}
      hostId={hostId}
      client={client}
      available={available}
      scope={scope}
      onScope={setScope}
      t={t}
    />
  );
}

function Models({
  hostId,
  client,
  scope,
  available,
  onScope,
  t,
}: {
  hostId: string;
  client: ModelSettingsClient;
  scope: HostModelScope;
  available: boolean;
  onScope: (scope: HostModelScope) => void;
  t: BotHarnessTranslate;
}) {
  const resource = useMemo(() => modelSettingsResource(client, scope), [client, scope]);
  const [value, setValue] = useState<ModelSettingsState>();
  const [error, setError] = useState<ReturnType<typeof settingsFailure>>();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState<string>();
  const [subDraft, setSubDraft] = useState<{ sub: SubChoices; base: ModelSettingsState }>();
  const [creation, setCreation] = useState<PresetCreation>({ kind: 'idle' });
  const readOnly = useSettingsReadOnly();
  const locked = busy || !available || readOnly;
  const creationOwner = useRef<PresetCreation>(creation);
  const generation = useRef(0);
  const pending = useRef(false);
  const refresh = async () => {
    const request = ++generation.current;
    setError(undefined);
    try {
      const next = await resource.refresh();
      if (generation.current === request) setValue(next);
    } catch (cause) {
      if (generation.current === request) setError(settingsFailure(cause));
    }
  };
  const mount = useMountedResource<HTMLDivElement>(() => {
    void refresh();
    return () => {
      generation.current += 1;
    };
  }, [resource]);
  const run = async (work: () => Promise<void>, onSaved?: (value: ModelSettingsState) => void) => {
    if (pending.current || !available || readOnly) return false;
    pending.current = true;
    setBusy(true);
    setError(undefined);
    const request = ++generation.current;
    try {
      await resource.write(work);
      const next = await resource.refresh();
      if (generation.current === request) {
        setValue(next);
        onSaved?.(next);
      }
      return generation.current === request;
    } catch (cause) {
      const observed = await resource.refresh().catch(() => undefined);
      if (generation.current === request) {
        if (observed !== undefined) setValue(observed);
        setError(settingsFailure(cause));
      }
      return false;
    } finally {
      pending.current = false;
      if (generation.current === request) setBusy(false);
    }
  };
  const savePresetDraft = async (state: ModelSettingsState | undefined = value) => {
    if (name === undefined || state === undefined || pending.current || !available) return false;
    if (scope.kind === 'global' && creationOwner.current.kind === 'unknown') return false;
    const request = generation.current + 1;
    const record = (outcome: PresetCreation) => {
      creationOwner.current = outcome;
      if (generation.current === request) setCreation(outcome);
    };
    return run(
      async () => {
        if (scope.kind === 'preset') {
          await saveModelPreset(client, state, name, true);
        } else if (creationOwner.current.kind === 'idle') {
          record({ kind: 'pending' });
          try {
            const id = await saveModelPreset(client, state, name, false);
            record({ kind: 'receipt', id });
          } catch (cause) {
            if (
              (cause instanceof HostAnswerInvalid && cause.message !== 'MODEL_PRESET_NOT_SAVED') ||
              (typeof cause === 'object' &&
                cause !== null &&
                'code' in cause &&
                typeof cause.code === 'string' &&
                [
                  'invalid-input',
                  'stale-setting',
                  'model-unavailable',
                  'gateway/method-not-found',
                  'not-supported',
                  'forbidden',
                ].includes(cause.code))
            )
              record({ kind: 'idle' });
            else record({ kind: 'unknown' });
            throw cause;
          }
        }
      },
      (observed) => {
        const receipt = creationOwner.current;
        if (
          scope.kind === 'global' &&
          (receipt.kind !== 'receipt' ||
            !observed.presets.some((preset) => preset.id === receipt.id))
        )
          throw Error('Created preset owner readback is not yet confirmed');
        record({ kind: 'idle' });
        if (draft.current.name === name) {
          setName(undefined);
          draft.current.name = undefined;
        }
      },
    );
  };
  const saveName = () => {
    if (
      scope.kind !== 'preset' ||
      value?.preset === undefined ||
      name === undefined ||
      name.trim() === value.preset.name
    )
      return;
    void savePresetDraft();
  };
  const saveSubDraft = async () => {
    const pendingDraft = draft.current.subDraft;
    if (pendingDraft === undefined) return true;
    return run(async () => {
      await setModelSub(client, scope, pendingDraft.base, pendingDraft.sub);
      if (draft.current.subDraft === pendingDraft) draft.current.subDraft = undefined;
      setSubDraft((current) => (current === pendingDraft ? undefined : current));
    });
  };
  const draft = useRef({ name, value, scope, available, savePresetDraft, subDraft, saveSubDraft });
  draft.current = { name, value, scope, available, savePresetDraft, subDraft, saveSubDraft };
  const draftMount = useMountedResource<HTMLSpanElement>(
    () =>
      hostSettingsDrafts.register(hostId, {
        dirty: () =>
          draft.current.subDraft !== undefined ||
          (draft.current.name !== undefined &&
            (draft.current.scope.kind === 'global'
              ? draft.current.name !== ''
              : draft.current.name.trim() !== draft.current.value?.preset?.name)),
        async save() {
          const { name, value, savePresetDraft, subDraft: tasks, saveSubDraft } = draft.current;
          if (value === undefined || pending.current || !draft.current.available) return false;
          if (tasks !== undefined) {
            if (!(await saveSubDraft())) return false;
            if (name === undefined || name.trim() === value.preset?.name) return true;
            return savePresetDraft(await resource.refresh());
          }
          if (name === undefined) return false;
          return savePresetDraft();
        },
        discard: () => {
          draft.current.name = undefined;
          draft.current.subDraft = undefined;
          setName(undefined);
          setSubDraft(undefined);
        },
      }),
    [hostId, client, resource],
  );
  const routes = value === undefined ? undefined : modelRoutes(value);
  const catalog = (value?.models ?? []).map((entry) => ({
    ...entry,
    efforts: entry.efforts ?? [],
  }));
  const catalogGroups = (value?.groups ?? []).map((group) => ({
    ...group,
    revision: group.revision ?? 0,
  }));
  const favoriteSource: ModelMenuFavorites | null =
    value?.favorites === undefined
      ? null
      : {
          choices: value.favorites,
          write: async (choice, favorite) => {
            const favorites = await resource.favorite(choice, favorite);
            setValue((current) => (current === undefined ? current : { ...current, favorites }));
          },
        };
  const pickerGroup =
    scope.kind === 'global' ? value?.defaultGroupId : routes?.groups.orchestratorGroupId;
  const picker = (route: ModelRoute | undefined) =>
    value === undefined ? null : (
      <ModelPicker
        title={t(scope.kind === 'global' ? 'onboarding.defaultTitle' : 'modelPreset.orchestrator')}
        hint={t(
          scope.kind === 'global'
            ? 'onboarding.defaultDescription'
            : 'modelPreset.orchestratorHint',
        )}
        choice={
          pickerGroup === undefined
            ? {
                key: route === undefined ? '' : JSON.stringify([route.provider, route.model]),
                effort: route?.reasoningEffort ?? '',
              }
            : {
                key: groupMenuKey(pickerGroup),
                effort: routes?.groups.orchestratorGroupEffort ?? '',
              }
        }
        catalog={catalog}
        favoriteSource={favoriteSource}
        groups={catalogGroups}
        groupEffort
        options={value.models.map((entry) => ({
          value: JSON.stringify([entry.provider, entry.model]),
          label: entry.modelName,
          hint: `${entry.providerName}${entry.credential === undefined ? '' : ` · ${t('onboarding.needsKey')}`}`,
          disabled: entry.credential !== undefined,
        }))}
        disabled={locked || creation.kind !== 'idle'}
        t={t}
        onChange={({ key, effort }) => {
          const group = groupMenuId(key);
          if (group !== undefined) {
            void run(() => setModelGroup(client, scope, value, group, effort));
            return;
          }
          const entry = value.models.find(
            (item) => JSON.stringify([item.provider, item.model]) === key,
          );
          if (entry === undefined) return;
          void run(() =>
            setModelRoute(client, scope, value, {
              provider: entry.provider,
              model: entry.model,
              ...(effort === '' ? {} : { reasoningEffort: effort }),
            }),
          );
        }}
      />
    );
  return (
    <div ref={mount} {...stylex.props(styles.stack)} data-remote-models="">
      <span ref={draftMount} hidden />
      {creation.kind === 'unknown' ? (
        <Note tone="danger">{t('environment.settings.createUnknown')}</Note>
      ) : null}
      {error && creation.kind !== 'unknown' ? (
        <Note tone="danger">
          {t(
            error === 'unsupported'
              ? 'environment.settings.unsupported'
              : error === 'locked'
                ? 'environment.settings.defaultLocked'
                : 'remoteHosts.settings.error',
          )}
        </Note>
      ) : null}
      <PillButton disabled={busy} onClick={() => void refresh()}>
        {t('onboarding.refreshModels')}
      </PillButton>
      {value === undefined ? (
        error ? null : (
          <p role="status">{t('modelPreset.loading')}</p>
        )
      ) : (
        <>
          <SettingsRow
            title={t('remoteHosts.settings.models')}
            control={
              <Select
                value={scope.kind === 'preset' ? scope.id : ''}
                options={[
                  { value: '', label: t('onboarding.defaultTitle') },
                  ...value.presets.map((preset) => ({ value: preset.id, label: preset.name })),
                ]}
                label={t('remoteHosts.settings.models')}
                disabled={busy}
                onChange={(id) => {
                  void hostSettingsDrafts.prepare(hostId).then((ready) => {
                    if (ready) onScope(id === '' ? { kind: 'global' } : { kind: 'preset', id });
                  });
                }}
              />
            }
          />
          {picker(routes?.orchestrator)}
          {scope.kind !== 'preset' ? null : (
            <div {...stylex.props(styles.choices)}>
              <SubChoiceList
                sub={subDraft?.sub ?? modelSub(value)}
                catalog={catalog}
                catalogGroups={catalogGroups}
                modelOptions={modelOptionsOf(catalog, t)}
                busy={locked}
                onChange={(sub) =>
                  setSubDraft((current) => ({ sub, base: current?.base ?? value }))
                }
                t={t}
              />
              {subDraft === undefined || readOnly ? null : (
                <div {...stylex.props(styles.actions)}>
                  <PillButton
                    disabled={locked}
                    onClick={() => {
                      void saveSubDraft();
                    }}
                  >
                    {t('relationships.save')}
                  </PillButton>
                  <PillButton disabled={busy} onClick={() => setSubDraft(undefined)}>
                    {t('common.cancel')}
                  </PillButton>
                </div>
              )}
            </div>
          )}
          {readOnly && scope.kind === 'global' ? null : (
            <TextField
              label={t('modelPreset.name')}
              value={name ?? value.preset?.name ?? ''}
              disabled={busy || readOnly || creation.kind !== 'idle'}
              onChange={setName}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  saveName();
                }
              }}
            />
          )}
          {scope.kind === 'preset' && !readOnly ? (
            <PillButton
              disabled={
                busy || !available || name === undefined || name.trim() === value.preset?.name
              }
              onClick={saveName}
            >
              {t('relationships.save')}
            </PillButton>
          ) : null}
          {scope.kind === 'global' && !readOnly ? (
            <PillButton
              disabled={
                busy ||
                creation.kind === 'unknown' ||
                !available ||
                (name ?? value.preset?.name ?? '').trim() === '' ||
                routes?.orchestrator === undefined
              }
              onClick={() => {
                void savePresetDraft();
              }}
            >
              {t(
                creation.kind === 'receipt'
                  ? 'environment.settings.checkCreatedPreset'
                  : 'modelPreset.saveAs',
              )}
            </PillButton>
          ) : null}
        </>
      )}
    </div>
  );
}

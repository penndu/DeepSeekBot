import { isDeepStrictEqual } from 'node:util';
import { createModelCatalogMethods } from './catalog-methods.js';
import {
  createPresetSubMethods,
  createSubChecks,
  createSubWriters,
  type PresetSubBridgeMethods,
} from './preset-sub-methods.js';
import {
  routingGroupInput,
  presetGroupsInput,
  assignmentGroupOptionsInput,
  presetEnginesInput,
  presetSubInput,
  invalidSub,
} from './inputs.js';
import {
  asObject,
  asSlug,
  invalidInput,
  unavailable,
  unknownBot,
  type BridgeResult,
} from '../../kernel/method-utils.js';
import { sessionTarget } from '../../kernel/session-target.js';
import { EngineRefusal } from '../../engines/engine-session.js';
import { modelFailure } from '../../engines/model-failure.js';
import { type RoutingGroupEngineOptions } from '@botharness/host-protocol/subscription-engine';
import { TeamError } from '../../team-policy/error.js';
import { ownsBot } from '../../team-policy/bot-access.js';
import { type HumanContext } from '../../humans/context.js';
import type { PersonaBotRegistry } from '../../bots/registry.js';
import {
  DEFAULT_MODEL_PRESET_ID,
  ModelPresetError,
  defaultPresetPlan,
  assignmentModelsOf,
  isAssignmentModelOption,
  hasPresetGroups,
  hasPresetEngines,
  isModelRoute,
  type ModelRoute,
  type ModelPresetUsage,
  type ModelPreset,
  type PersonaBotModelPlan,
} from '../../models/presets.js';
import { type ModelFavorite } from '../../models/favorites.js';
import { storedPresetSub } from '../../models/preset-sub.js';
import { linkedPresetId } from '../../models/bot-model-engines.js';
import { createModelLinkMethods } from './model-link-methods.js';
import { RoutingGroupError, type RoutingGroup } from '../../models/routing-groups.js';
import type { ModelCatalogEntry } from '../../models/catalog.js';
import type { ModelPlanState } from '../../models/readiness.js';
import type { ModelInvocationDeps } from './deps.js';
import {
  routingGroupFailure,
  type ModelCatalogGroup,
  type createModelRoutingHelpers,
} from './routing.js';
export interface ModelsBridgeMethods extends PresetSubBridgeMethods {
  modelPlanInherit(payload: unknown): BridgeResult<{ revision: number }>;
  modelPlanReset(
    payload: unknown,
  ): BridgeResult<{ revision: number; overrides: ('main' | 'sub')[] }>;
  modelCatalog(payload: unknown): Promise<
    BridgeResult<{
      models: ModelCatalogEntry[];
      default?: ModelRoute;
      defaultRevision?: number;
      defaultGroupId?: string;
      defaultGroupEffort?: string;
      defaultGroupRevision?: number;
      favorites?: ModelFavorite[];
      groups?: ModelCatalogGroup[];
      routingGroupEngines?: RoutingGroupEngineOptions[];
    }>
  >;
  modelFavoriteSet(payload: unknown): BridgeResult<{ favorites: ModelFavorite[] }>;
  modelPresets(
    payload: unknown,
  ): BridgeResult<{ presets: ModelPreset[]; defaultPresetId?: string; usage?: ModelPresetUsage[] }>;
  modelPresetDelete(payload: unknown): BridgeResult<{ id: string }>;
  modelPresetCreate(payload: unknown): Promise<BridgeResult<{ preset: ModelPreset }>>;
  modelPresetUpdate(payload: unknown): Promise<BridgeResult<{ preset: ModelPreset }>>;
  modelPresetApply(
    payload: unknown,
  ): Promise<BridgeResult<{ plan: PersonaBotModelPlan; overrides?: ('main' | 'sub')[] }>>;
  modelGroups(payload: unknown): BridgeResult<{
    groups: RoutingGroup[];
    rests: import('../../models/route-rest.js').RestingRoute[];
  }>;
  modelGroup(payload: unknown): BridgeResult<{ group: RoutingGroup; routes: ModelRoute[] }>;
  modelGroupCreate(payload: unknown): Promise<BridgeResult<{ group: RoutingGroup }>>;
  modelGroupUpdate(payload: unknown): Promise<BridgeResult<{ group: RoutingGroup }>>;
  modelGroupDelete(payload: unknown): BridgeResult<{ group: RoutingGroup }>;
  modelPlan(payload: unknown): Promise<BridgeResult<ModelPlanState>>;
  modelPlanCustomize(
    payload: unknown,
    beforeCommit?: () => void,
  ): Promise<BridgeResult<{ plan: PersonaBotModelPlan }>>;
  modelPlanAssignmentsSet(payload: unknown): Promise<BridgeResult<{ plan: PersonaBotModelPlan }>>;
  modelPlanSet(payload: unknown): Promise<BridgeResult<{ plan: PersonaBotModelPlan }>>;
}

const presetClientOutdated: BridgeResult<never> = {
  ok: false,
  error: {
    code: 'client-update-required',
    message: 'This Model Preset uses Routing Groups; update the client before editing it',
  },
};

export function createModelsBridgeMethods(
  human: HumanContext,
  deps: ModelInvocationDeps,
  globalRegistry: PersonaBotRegistry,
  isHostOwner: () => boolean,
  requireOwnedBot: (slug: string) => void,
  routing: ReturnType<typeof createModelRoutingHelpers>,
) {
  const {
    groupEngineChoices,
    memberEngineChoices,
    engineChoiceFilter,
    requireEngineChoices,
    requireGroupEngines,
    validateGroupMembers,
    assertEngineAccounts,
    firstUsableRoute,
    requireRoutes,
    groupRoutes,
    presetEngineChoices,
    checkPresetEngines,
    presetGroupIds,
    presetGroupRoutes,
    requireGroupEfforts,
    validateGroupOptions,
    validateGroupEffort,
    presetOrchestrator,
    validateAssignmentCatalog,
  } = routing;
  const subChecks = createSubChecks(human, deps, isHostOwner, routing);
  const { savePresetWithSub, savePlanWithSub } = createSubWriters(
    human,
    deps,
    isHostOwner,
    routing,
    subChecks,
  );
  const { slotOverrides, followEngines, modelPlanInherit, modelPlanReset } = createModelLinkMethods(
    deps,
    requireOwnedBot,
    routing,
  );
  return {
    modelInheritance: {
      modelPlanInherit,
      modelPlanReset,
    } satisfies Pick<ModelsBridgeMethods, 'modelPlanInherit' | 'modelPlanReset'>,
    modelSettings: {
      ...createModelCatalogMethods(human, deps, isHostOwner, routing),
      modelPresets(payload) {
        if (deps.modelPresets === undefined) return unavailable();
        const owner = isHostOwner();
        const engineAllowed = engineChoiceFilter();
        const all = deps.modelPresets.list();
        const presets = all.filter((preset) => {
          if (owner) return true;
          try {
            return [
              ...presetEngineChoices(preset),
              ...presetGroupIds(preset).flatMap(groupEngineChoices),
            ].every(engineAllowed);
          } catch {
            return false;
          }
        });
        const result = {
          presets,
          ...(all.some((preset) => preset.id === DEFAULT_MODEL_PRESET_ID)
            ? { defaultPresetId: DEFAULT_MODEL_PRESET_ID }
            : {}),
        };
        if (asObject(payload)['includeUsage'] !== true) return { ok: true, value: result };
        const entries = new Map<string, ModelPresetUsage>(
          presets.map(({ id }) => [id, { presetId: id, count: 0, botNames: [] }]),
        );
        if (entries.size === 0) return { ok: true, value: { ...result, usage: [] } };
        const canSeeAllBots =
          isHostOwner() || deps.team?.roles.permissions(human).includes('bots.manageAll');
        for (const bot of globalRegistry.list()) {
          const id =
            bot.modelPlan?.sourcePresetId ??
            (bot.model === undefined ? DEFAULT_MODEL_PRESET_ID : undefined);
          const usage = id === undefined ? undefined : entries.get(id);
          if (usage === undefined) continue;
          usage.count += 1;
          if (canSeeAllBots || ownsBot(human, bot) || deps.team?.bots.canReach(human, bot.slug))
            usage.botNames.push(bot.displayName);
        }
        return { ok: true, value: { ...result, usage: [...entries.values()] } };
      },
      ...createPresetSubMethods(human, deps, isHostOwner, requireOwnedBot, subChecks),
      modelPresetDelete(payload) {
        const store = deps.modelPresets;
        if (store === undefined) return unavailable();
        const { id, expectedRevision, confirmed } = asObject(payload);
        if (confirmed !== true)
          return {
            ok: false,
            error: { code: 'confirmation-required', message: 'Confirm the Model Preset deletion.' },
          };
        if (
          typeof id !== 'string' ||
          id.trim() === '' ||
          typeof expectedRevision !== 'number' ||
          !Number.isSafeInteger(expectedRevision) ||
          expectedRevision < 1
        )
          return invalidInput('A Model Preset id and expected revision are required');
        try {
          return store.delete(id, expectedRevision)
            ? { ok: true, value: { id } }
            : {
                ok: false,
                error: {
                  code: 'stale-setting',
                  message: 'The Model Preset changed; reload the list.',
                },
              };
        } catch (error) {
          return modelFailure(error);
        }
      },
      async modelPresetCreate(payload) {
        if (deps.modelPresets === undefined || deps.modelCatalog === undefined)
          return unavailable();
        const source = asObject(payload);
        const sub = presetSubInput(source);
        if (sub === 'invalid') return invalidSub();
        const name = source['name'];
        const assignmentDefault = source['assignmentDefault'];
        const assignmentModels = source['assignmentModels'];
        const openAssignmentModels = source['openAssignmentModels'];
        const groupInput = presetGroupsInput(source);
        if ('invalid' in groupInput) return invalidInput('Model Preset Routing Groups are invalid');
        const groups = groupInput.given ? groupInput.groups : undefined;
        const followsMain =
          assignmentDefault === undefined &&
          assignmentModels === undefined &&
          !groups?.assignmentGroups?.length &&
          openAssignmentModels !== true &&
          source['assignmentEngine'] == null;
        if (
          groups?.orchestratorGroupId === undefined
            ? !isModelRoute(source['orchestrator'])
            : source['orchestrator'] !== undefined
        )
          return invalidInput(
            'Choose either an Orchestrator route or an Orchestrator Routing Group',
          );
        if (sub !== undefined)
          return typeof name !== 'string'
            ? invalidInput('A Model Preset name is required')
            : savePresetWithSub(name, source, groups, sub);
        if (
          typeof name !== 'string' ||
          (openAssignmentModels !== undefined && typeof openAssignmentModels !== 'boolean') ||
          (!followsMain && !isModelRoute(assignmentDefault)) ||
          (assignmentModels !== undefined &&
            (!Array.isArray(assignmentModels) || !assignmentModels.every(isAssignmentModelOption)))
        )
          return invalidInput('A name and valid Orchestrator and Assignment routes are required');
        try {
          const engines = presetEnginesInput(source);
          await checkPresetEngines(engines);
          if (groups !== undefined) presetGroupRoutes(groups);
          await validateGroupOptions(groups?.assignmentGroupOptions);
          await validateGroupEffort(groups);
          const orchestrator = (await presetOrchestrator(source['orchestrator'], groups))!;
          await deps.modelCatalog.validate(orchestrator);
          const assignmentRoute = isModelRoute(assignmentDefault)
            ? assignmentDefault
            : orchestrator;
          if (!followsMain)
            await validateAssignmentCatalog(
              assignmentRoute,
              assignmentModels ?? assignmentModelsOf({ assignmentDefault: assignmentRoute }),
            );
          if (groups !== undefined) presetGroupRoutes(groups);
          requireEngineChoices(presetEngineChoices(engines));
          assertEngineAccounts(presetEngineChoices(engines));
          const preset = deps.modelPresets.create({
            name,
            orchestrator,
            assignmentDefault: assignmentRoute,
            assignmentFollowsMain: followsMain,
            ...(assignmentModels === undefined ? {} : { assignmentModels }),
            ...(openAssignmentModels === undefined ? {} : { openAssignmentModels }),
            ...(groups === undefined ? {} : { groups }),
            ...(Object.keys(engines).length === 0 ? {} : { engines }),
          });
          return { ok: true, value: { preset } };
        } catch (error) {
          if (error instanceof RoutingGroupError) return routingGroupFailure(error);
          return error instanceof TeamError ||
            error instanceof EngineRefusal ||
            !deps.team ||
            deps.team.isOwner(human)
            ? modelFailure(error)
            : invalidInput('model-unavailable');
        }
      },
      async modelPresetUpdate(payload) {
        if (deps.modelPresets === undefined || deps.modelCatalog === undefined)
          return unavailable();
        const source = asObject(payload);
        const sub = presetSubInput(source);
        if (sub === 'invalid') return invalidSub();
        const id = source['id'];
        const expectedRevision = source['expectedRevision'];
        const name = source['name'];
        const assignmentDefault = source['assignmentDefault'];
        const assignmentModels = source['assignmentModels'];
        const assignmentFollowsMain = source['assignmentFollowsMain'];
        const openAssignmentModels = source['openAssignmentModels'];
        const groupInput = presetGroupsInput(source);
        if ('invalid' in groupInput) return invalidInput('Model Preset Routing Groups are invalid');
        const given = groupInput.given ? groupInput.groups : undefined;
        if (
          given?.orchestratorGroupId === undefined
            ? !isModelRoute(source['orchestrator'])
            : source['orchestrator'] !== undefined
        )
          return invalidInput(
            'Choose either an Orchestrator route or an Orchestrator Routing Group',
          );
        if (
          typeof id !== 'string' ||
          typeof name !== 'string' ||
          typeof expectedRevision !== 'number' ||
          !Number.isSafeInteger(expectedRevision) ||
          expectedRevision < 1
        )
          return invalidInput('An id, expected revision and name are required');
        if (sub !== undefined)
          return savePresetWithSub(name, source, given, sub, { id, expectedRevision });
        if (
          (assignmentFollowsMain !== undefined && typeof assignmentFollowsMain !== 'boolean') ||
          (openAssignmentModels !== undefined && typeof openAssignmentModels !== 'boolean') ||
          !isModelRoute(assignmentDefault) ||
          (assignmentModels !== undefined &&
            (!Array.isArray(assignmentModels) || !assignmentModels.every(isAssignmentModelOption)))
        )
          return invalidInput('Valid Assignment routes are required');
        const current = deps.modelPresets.get(id);
        if (current === undefined) return invalidInput('Model Preset was not found');
        if (!groupInput.given && hasPresetGroups(current)) return presetClientOutdated;
        const groups =
          given === undefined || ('optionsGiven' in groupInput && groupInput.optionsGiven)
            ? given
            : current.assignmentGroupOptions === undefined
              ? given
              : { ...given, assignmentGroupOptions: current.assignmentGroupOptions };
        const followsMain =
          assignmentFollowsMain === true ||
          (assignmentFollowsMain === undefined &&
            storedPresetSub(current).default === null &&
            assignmentDefault.provider === current.assignmentDefault.provider &&
            assignmentDefault.model === current.assignmentDefault.model &&
            assignmentDefault.reasoningEffort === current.assignmentDefault.reasoningEffort &&
            !given?.assignmentGroups?.length &&
            source['assignmentEngine'] == null &&
            openAssignmentModels !== true &&
            (assignmentModels === undefined ||
              isDeepStrictEqual(assignmentModels, assignmentModelsOf({ assignmentDefault }))));
        try {
          requireEngineChoices(presetEngineChoices(current));
          const engines = presetEnginesInput(source);
          await checkPresetEngines(engines);
          if (groups !== undefined) presetGroupRoutes(groups);
          await validateGroupOptions(groups?.assignmentGroupOptions);
          await validateGroupEffort(groups);
          const orchestrator = (await presetOrchestrator(source['orchestrator'], groups))!;
          await deps.modelCatalog.validate(orchestrator);
          if (!followsMain)
            await validateAssignmentCatalog(
              assignmentDefault,
              assignmentModels ??
                current.assignmentModels ??
                assignmentModelsOf({ assignmentDefault }),
            );
          if (groups !== undefined) presetGroupRoutes(groups);
          requireEngineChoices(presetEngineChoices(current));
          requireEngineChoices(presetEngineChoices(engines));
          assertEngineAccounts(presetEngineChoices(engines));
          const preset = deps.modelPresets.update(id, {
            expectedRevision,
            name,
            orchestrator,
            assignmentDefault,
            assignmentFollowsMain: followsMain,
            ...(assignmentModels === undefined ? {} : { assignmentModels }),
            ...(openAssignmentModels === undefined ? {} : { openAssignmentModels }),
            ...(groups === undefined ? {} : { groups }),
            ...(Object.keys(engines).length === 0 ? {} : { engines }),
          });
          if (preset === undefined) return invalidInput('Model Preset was not found');
          return { ok: true, value: { preset } };
        } catch (error) {
          if (error instanceof RoutingGroupError) return routingGroupFailure(error);
          return error instanceof ModelPresetError ||
            error instanceof TeamError ||
            error instanceof EngineRefusal ||
            !deps.team ||
            deps.team.isOwner(human)
            ? modelFailure(error)
            : invalidInput('model-unavailable');
        }
      },
      async modelPresetApply(payload) {
        if (deps.modelPresets === undefined || deps.modelCatalog === undefined)
          return unavailable();
        const source = asObject(payload);
        const slug = source['slug'];
        const presetId = source['presetId'];
        if (typeof slug !== 'string' || typeof presetId !== 'string') {
          return invalidInput('slug and presetId are required');
        }
        if (deps.registry.get(slug) === undefined) return unknownBot(slug);
        const expectedRevision = source['expectedRevision'];
        const expectedPresetRevision = source['expectedPresetRevision'];
        const keepOverrides = source['keepOverrides'] === true;
        if (source['keepOverrides'] !== undefined && typeof source['keepOverrides'] !== 'boolean')
          return invalidInput('keepOverrides must be a boolean');
        if (
          [expectedRevision, expectedPresetRevision].some(
            (value) => value !== undefined && (!Number.isSafeInteger(value) || Number(value) < 0),
          )
        )
          return invalidInput('Expected revisions must be nonnegative integers');
        const saved = deps.modelPresets.get(presetId);
        if (saved === undefined) return invalidInput('Model Preset was not found');
        const preset =
          storedPresetSub(saved).default === null
            ? {
                ...saved,
                ...defaultPresetPlan(saved),
                ...(saved.orchestratorEngine === undefined
                  ? {}
                  : { assignmentEngine: saved.orchestratorEngine }),
              }
            : saved;
        const changed = () => {
          const current = deps.registry.get(slug);
          return (
            (expectedRevision !== undefined &&
              (current?.modelPlan?.revision ?? current?.modelPlanRevision ?? 0) !==
                expectedRevision) ||
            deps.modelPresets?.get(presetId)?.revision !==
              (expectedPresetRevision ?? preset.revision)
          );
        };
        const stale = (): BridgeResult<{ plan: PersonaBotModelPlan }> => ({
          ok: false,
          error: {
            code: 'stale-setting',
            message: 'Bot plan or Model Preset changed; read both again before applying',
          },
        });
        if (changed()) return stale();
        try {
          const assignmentModels = assignmentModelsOf(preset);
          requireRoutes(slug, [
            preset.orchestrator,
            ...assignmentModels,
            ...presetGroupRoutes(preset, slug),
          ]);
          const orchestrator =
            preset.orchestratorGroupId === undefined
              ? preset.orchestrator
              : await firstUsableRoute(groupRoutes(preset.orchestratorGroupId));
          await deps.modelCatalog.validate(orchestrator);
          if (assignmentModels.length > 0)
            await validateAssignmentCatalog(preset.assignmentDefault, assignmentModels);
          if (hasPresetEngines(preset)) await checkPresetEngines(preset, slug);
          await validateGroupOptions(preset.assignmentGroupOptions);
          await validateGroupEffort(preset);
          if (changed()) return stale();
          requireRoutes(slug, [
            orchestrator,
            preset.orchestrator,
            ...assignmentModels,
            ...presetGroupRoutes(preset, slug),
          ]);
          requireEngineChoices(presetEngineChoices(preset), slug);
          assertEngineAccounts(presetEngineChoices(preset));
          const before = deps.registry.get(slug);
          const kept = keepOverrides && before !== undefined ? slotOverrides(before) : [];
          const result = deps.registry.applyModelPreset(
            slug,
            { ...preset, orchestrator },
            { keepOverrides },
          );
          if (!result.ok) return unknownBot(slug);
          followEngines(
            slug,
            (['main', 'sub'] as const).filter((slot) => !kept.includes(slot)),
          );
          const plan = deps.registry.get(slug)?.modelPlan ?? defaultPresetPlan(saved);
          return { ok: true, value: { plan, overrides: slotOverrides(result.record) } };
        } catch (error) {
          if (error instanceof RoutingGroupError) return routingGroupFailure(error);
          return error instanceof TeamError ||
            error instanceof EngineRefusal ||
            !deps.team ||
            deps.team.isOwner(human)
            ? modelFailure(error)
            : invalidInput('model-unavailable');
        }
      },
      modelGroups() {
        if (deps.routingGroups === undefined) return unavailable();
        const owner = isHostOwner();
        const engineAllowed = engineChoiceFilter();
        return {
          ok: true,
          value: {
            groups: deps.routingGroups.list().filter((group) => {
              if (owner) return true;
              try {
                return groupEngineChoices(group.id).every(engineAllowed);
              } catch {
                return false;
              }
            }),
            rests: deps.routeRests?.list() ?? [],
          },
        };
      },
      modelGroup(payload) {
        if (deps.routingGroups === undefined) return unavailable();
        const id = asObject(payload)['id'];
        if (typeof id !== 'string' || !id.trim())
          return invalidInput('A Routing Group id is required');
        try {
          const group = deps.routingGroups.get(id.trim());
          if (group === undefined)
            throw new RoutingGroupError('not-found', `Routing Group ${id} does not exist`);
          if (!isHostOwner()) requireGroupEngines(group.id);
          return { ok: true, value: { group, routes: deps.routingGroups.routes(group.id) } };
        } catch (error) {
          return routingGroupFailure(error);
        }
      },
      async modelGroupCreate(payload) {
        if (deps.routingGroups === undefined || deps.modelCatalog === undefined)
          return unavailable();
        const source = asObject(payload);
        try {
          const input = routingGroupInput(source);
          await validateGroupMembers(input.members);
          requireEngineChoices(memberEngineChoices(input.members));
          assertEngineAccounts(input.members.filter((member) => member.kind === 'engine'));
          return { ok: true, value: { group: deps.routingGroups.create(input) } };
        } catch (error) {
          return routingGroupFailure(error);
        }
      },
      async modelGroupUpdate(payload) {
        if (deps.routingGroups === undefined || deps.modelCatalog === undefined)
          return unavailable();
        const source = asObject(payload);
        const id = source['id'];
        const expectedRevision = source['expectedRevision'];
        if (
          typeof id !== 'string' ||
          !Number.isSafeInteger(expectedRevision) ||
          (expectedRevision as number) < 1
        )
          return invalidInput('A Routing Group id and expected revision are required');
        try {
          const input = routingGroupInput(source);
          const current = deps.routingGroups.get(id);
          await validateGroupMembers(
            input.members,
            current?.revision === expectedRevision ? current?.members : undefined,
          );
          requireEngineChoices(memberEngineChoices(input.members));
          assertEngineAccounts(input.members.filter((member) => member.kind === 'engine'));
          const group = deps.routingGroups.update(id, {
            ...input,
            expectedRevision: expectedRevision as number,
          });
          return { ok: true, value: { group } };
        } catch (error) {
          return routingGroupFailure(error);
        }
      },
      modelGroupDelete(payload) {
        if (deps.routingGroups === undefined) return unavailable();
        const source = asObject(payload);
        const id = source['id'];
        const expectedRevision = source['expectedRevision'];
        if (
          typeof id !== 'string' ||
          !Number.isSafeInteger(expectedRevision) ||
          (expectedRevision as number) < 1
        )
          return invalidInput('A Routing Group id and expected revision are required');
        try {
          return {
            ok: true,
            value: { group: deps.routingGroups.delete(id, expectedRevision as number) },
          };
        } catch (error) {
          return routingGroupFailure(error);
        }
      },
      async modelPlan(payload) {
        const slug = asSlug(payload);
        if (slug === undefined) return invalidInput('slug is required');
        const bot = deps.registry.get(slug);
        if (bot === undefined) return unknownBot(slug);
        try {
          requireOwnedBot(slug);
        } catch (error) {
          return error instanceof TeamError || !deps.team || deps.team.isOwner(human)
            ? modelFailure(error)
            : invalidInput('model-unavailable');
        }
        const sessionId = deps.runtime?.currentOrchestratorSessionId?.(slug);
        const currentTarget = sessionTarget(
          deps.runtime?.currentTurnTarget?.(slug),
          sessionId === undefined ? undefined : deps.describeEngineSession?.(sessionId),
        );
        const executed = currentTarget === undefined ? {} : { currentTarget };
        const inheritance = (record: typeof bot | undefined) =>
          record !== undefined &&
          record.modelPlan === undefined &&
          record.model === undefined &&
          deps.modelPresets?.get(DEFAULT_MODEL_PRESET_ID) !== undefined
            ? { inheritedPresetId: DEFAULT_MODEL_PRESET_ID }
            : {};
        if (deps.modelReadiness !== undefined && (!deps.team || deps.team.isOwner(human))) {
          try {
            const state = await deps.modelReadiness.inspect(slug);
            const current = deps.registry.get(slug);
            return {
              ok: true,
              value: {
                ...state,
                ...executed,
                ...inheritance(current),
                revision: current?.modelPlan?.revision ?? current?.modelPlanRevision ?? 0,
                presetId: linkedPresetId(current ?? bot),
                overrides: slotOverrides(current ?? bot),
              },
            };
          } catch (failure) {
            return invalidInput(failure instanceof Error ? failure.message : String(failure));
          }
        }
        return {
          ok: true,
          value: {
            ...executed,
            ...inheritance(bot),
            revision: bot.modelPlan?.revision ?? bot.modelPlanRevision ?? 0,
            presetId: linkedPresetId(bot),
            overrides: slotOverrides(bot),
            ...(bot.modelPlan === undefined ? {} : { plan: bot.modelPlan }),
          },
        };
      },
      async modelPlanCustomize(payload, beforeCommit) {
        if (deps.modelCatalog === undefined) return unavailable();
        const source = asObject(payload);
        const slug = source['slug'];
        const groupId = source['orchestratorGroupId'];
        const groupEffort = source['orchestratorGroupEffort'] ?? undefined;
        if (
          (groupEffort !== undefined &&
            (typeof groupEffort !== 'string' ||
              groupEffort.trim() === '' ||
              groupId === undefined)) ||
          typeof slug !== 'string' ||
          (groupId === undefined
            ? !isModelRoute(source['orchestrator'])
            : typeof groupId !== 'string' ||
              !groupId.trim() ||
              source['orchestrator'] !== undefined)
        ) {
          return invalidInput(
            'slug and either a valid Orchestrator route or an Orchestrator Routing Group are required',
          );
        }
        const bot = deps.registry.get(slug);
        if (bot === undefined) return unknownBot(slug);
        if (bot.model !== undefined)
          return invalidInput('Repair the legacy model before customizing');
        const expectedRevision =
          source['expectedRevision'] ?? bot.modelPlan?.revision ?? bot.modelPlanRevision ?? 0;
        if (
          typeof expectedRevision !== 'number' ||
          !Number.isSafeInteger(expectedRevision) ||
          expectedRevision < 0
        )
          return invalidInput('A valid expected revision is required');
        try {
          const group =
            typeof groupId === 'string'
              ? (() => {
                  if (deps.routingGroups === undefined)
                    throw new RoutingGroupError('not-found', 'Routing Groups are unavailable');
                  const found = deps.routingGroups.get(groupId.trim());
                  if (found === undefined)
                    throw new RoutingGroupError(
                      'not-found',
                      `Routing Group ${groupId} does not exist`,
                    );
                  return found;
                })()
              : undefined;
          const candidates =
            group === undefined
              ? [source['orchestrator'] as ModelRoute]
              : deps.routingGroups!.routes(group.id);
          if (group !== undefined) requireGroupEngines(group.id, slug);
          requireRoutes(slug, candidates);
          if (group !== undefined && typeof groupEffort === 'string')
            await requireGroupEfforts(group.id, [groupEffort.trim()]);
          const orchestrator = await firstUsableRoute(candidates);
          beforeCommit?.();
          if (group !== undefined) requireGroupEngines(group.id, slug);
          requireRoutes(slug, candidates);
          if (group !== undefined && deps.routingGroups!.get(group.id)?.revision !== group.revision)
            return invalidInput('Routing Group changed; read it again before saving');
          const result = deps.registry.customizeModelPlan(
            slug,
            orchestrator,
            expectedRevision,
            group?.id,
            typeof groupEffort === 'string' ? groupEffort.trim() : undefined,
          );
          if (!result.ok)
            return result.reason === 'not-found'
              ? unknownBot(slug)
              : invalidInput('Bot Model Plan changed; reopen Profile before saving');
          if (result.record.modelPlan === undefined)
            return invalidInput('Apply a Model Preset first');
          return { ok: true, value: { plan: result.record.modelPlan } };
        } catch (error) {
          if (error instanceof RoutingGroupError) return routingGroupFailure(error);
          return error instanceof TeamError ||
            error instanceof EngineRefusal ||
            !deps.team ||
            deps.team.isOwner(human)
            ? modelFailure(error)
            : invalidInput('model-unavailable');
        }
      },
      async modelPlanAssignmentsSet(payload) {
        if (deps.modelCatalog === undefined) return unavailable();
        const source = asObject(payload);
        const slug = source['slug'];
        const assignmentDefault = source['assignmentDefault'];
        const assignmentModels = source['assignmentModels'];
        const expectedRevision = source['expectedRevision'];
        const openAssignmentModels = source['openAssignmentModels'];
        const assignmentGroups = source['assignmentGroups'];
        const assignmentDefaultGroupId = source['assignmentDefaultGroupId'];
        const groupOptions = assignmentGroupOptionsInput(
          source['assignmentGroupOptions'],
          assignmentGroups ?? deps.registry.get(String(slug))?.modelPlan?.assignmentGroups ?? [],
        );
        if (
          typeof slug !== 'string' ||
          groupOptions === 'invalid' ||
          (openAssignmentModels !== undefined && typeof openAssignmentModels !== 'boolean') ||
          (assignmentGroups !== undefined &&
            (!Array.isArray(assignmentGroups) ||
              !assignmentGroups.every((id) => typeof id === 'string' && id.trim() !== '') ||
              new Set(assignmentGroups).size !== assignmentGroups.length)) ||
          (assignmentDefaultGroupId !== undefined &&
            (typeof assignmentDefaultGroupId !== 'string' ||
              !Array.isArray(assignmentGroups) ||
              !assignmentGroups.includes(assignmentDefaultGroupId))) ||
          !isModelRoute(assignmentDefault) ||
          !Array.isArray(assignmentModels) ||
          !assignmentModels.every(isAssignmentModelOption) ||
          typeof expectedRevision !== 'number' ||
          !Number.isSafeInteger(expectedRevision)
        )
          return invalidInput(
            'A Bot, expected revision, and valid Assignment choices are required',
          );
        const bot = deps.registry.get(slug);
        if (bot === undefined) return unknownBot(slug);
        if (bot.modelPlan === undefined) return invalidInput('Apply a Model Preset first');
        try {
          requireRoutes(slug, [assignmentDefault, ...assignmentModels]);
          await validateAssignmentCatalog(assignmentDefault, assignmentModels);
          await validateGroupOptions(groupOptions);
          requireRoutes(slug, [
            assignmentDefault,
            ...assignmentModels,
            ...presetGroupRoutes(
              {
                assignmentGroups:
                  (assignmentGroups as string[] | undefined) ??
                  bot.modelPlan.assignmentGroups ??
                  [],
              },
              slug,
            ),
          ]);
          const result = deps.registry.setAssignmentModels(
            slug,
            assignmentDefault,
            assignmentModels,
            expectedRevision,
            typeof openAssignmentModels === 'boolean' ? openAssignmentModels : undefined,
            assignmentGroups === undefined && groupOptions === undefined
              ? undefined
              : {
                  ids:
                    (assignmentGroups as string[] | undefined) ??
                    bot.modelPlan.assignmentGroups ??
                    [],
                  ...(assignmentGroups === undefined
                    ? bot.modelPlan.assignmentDefaultGroupId === undefined
                      ? {}
                      : { defaultId: bot.modelPlan.assignmentDefaultGroupId }
                    : typeof assignmentDefaultGroupId === 'string'
                      ? { defaultId: assignmentDefaultGroupId }
                      : {}),
                  ...(groupOptions === undefined ? {} : { options: groupOptions }),
                },
          );
          if (!result.ok)
            return result.reason === 'not-found'
              ? unknownBot(slug)
              : invalidInput('Bot Model Plan changed; reopen Profile before saving');
          if (result.record.modelPlan === undefined)
            return invalidInput('Apply a Model Preset first');
          return { ok: true, value: { plan: result.record.modelPlan } };
        } catch (error) {
          if (error instanceof RoutingGroupError) return routingGroupFailure(error);
          return error instanceof TeamError ||
            error instanceof EngineRefusal ||
            !deps.team ||
            deps.team.isOwner(human)
            ? modelFailure(error)
            : invalidInput('model-unavailable');
        }
      },
    } satisfies Pick<
      ModelsBridgeMethods,
      | 'modelCatalog'
      | 'modelFavoriteSet'
      | 'modelPresets'
      | 'modelPresetDelete'
      | 'modelPresetCreate'
      | 'modelPresetUpdate'
      | 'modelPresetSub'
      | 'modelPresetSubSet'
      | 'modelPlanSub'
      | 'modelPlanSubSet'
      | 'modelPresetApply'
      | 'modelGroups'
      | 'modelGroup'
      | 'modelGroupCreate'
      | 'modelGroupUpdate'
      | 'modelGroupDelete'
      | 'modelPlan'
      | 'modelPlanCustomize'
      | 'modelPlanAssignmentsSet'
    >,
    modelPlan: {
      async modelPlanSet(payload) {
        if (deps.modelCatalog === undefined) return unavailable();
        const source = asObject(payload);
        const sub = presetSubInput(source);
        if (sub === 'invalid') return invalidSub();
        const slug = source['slug'];
        const orchestrator = source['orchestrator'];
        const assignmentDefault = source['assignmentDefault'];
        const assignmentModels = source['assignmentModels'];
        const expectedRevision = source['expectedRevision'];
        const openAssignmentModels = source['openAssignmentModels'];
        const groupInput = presetGroupsInput(source);
        if ('invalid' in groupInput) return invalidInput('Model Plan Routing Groups are invalid');
        const groups = groupInput.given ? groupInput.groups : undefined;
        const assignment =
          isModelRoute(assignmentDefault) &&
          Array.isArray(assignmentModels) &&
          assignmentModels.every(isAssignmentModelOption)
            ? { assignmentDefault, assignmentModels }
            : undefined;
        if (
          typeof slug !== 'string' ||
          (openAssignmentModels !== undefined && typeof openAssignmentModels !== 'boolean') ||
          (groups?.orchestratorGroupId === undefined
            ? !isModelRoute(orchestrator)
            : orchestrator !== undefined) ||
          (sub === undefined && assignment === undefined) ||
          typeof expectedRevision !== 'number' ||
          !Number.isSafeInteger(expectedRevision)
        )
          return invalidInput(
            'A Bot, expected revision, and valid Orchestrator and Assignment choices are required',
          );
        const bot = deps.registry.get(slug);
        if (bot === undefined) return unknownBot(slug);
        if (sub !== undefined)
          return savePlanWithSub({ bot, orchestrator, groups, sub, expectedRevision });
        try {
          if (assignment === undefined)
            return invalidInput('Valid Assignment choices are required');
          const { assignmentDefault, assignmentModels } = assignment;
          const grouped = groups === undefined ? [] : presetGroupRoutes(groups, slug);
          requireRoutes(slug, grouped);
          await validateGroupOptions(groups?.assignmentGroupOptions);
          await validateGroupEffort(groups);
          const route = (await presetOrchestrator(orchestrator, groups))!;
          requireRoutes(slug, [route]);
          await deps.modelCatalog.validate(route);
          requireRoutes(slug, [assignmentDefault, ...assignmentModels]);
          await validateAssignmentCatalog(assignmentDefault, assignmentModels);
          requireRoutes(slug, [
            route,
            assignmentDefault,
            ...assignmentModels,
            ...(groups === undefined ? grouped : presetGroupRoutes(groups, slug)),
          ]);
          const result = deps.registry.setModelPlan(
            slug,
            {
              orchestrator: route,
              assignmentDefault,
              assignmentModels,
              ...(openAssignmentModels === undefined ? {} : { openAssignmentModels }),
              ...(groups === undefined ? {} : { groups }),
            },
            expectedRevision,
          );
          if (!result.ok)
            return result.reason === 'not-found'
              ? unknownBot(slug)
              : invalidInput('Bot Model Plan changed; reopen it before saving');
          if (result.record.modelPlan === undefined) return unknownBot(slug);
          return { ok: true, value: { plan: result.record.modelPlan } };
        } catch (error) {
          if (error instanceof RoutingGroupError) return routingGroupFailure(error);
          return error instanceof TeamError ||
            error instanceof EngineRefusal ||
            !deps.team ||
            deps.team.isOwner(human)
            ? modelFailure(error)
            : invalidInput('model-unavailable');
        }
      },
    } satisfies Pick<ModelsBridgeMethods, 'modelPlanSet'>,
  };
}

export {
  createEngineAccountBridge,
  type EngineAccountBridgeMethods,
} from '../../engines/engine-account-bridge.js';
export {
  createEngineSelectionBridge,
  type EngineSelectionBridgeMethods,
} from '../../engines/engine-selection-bridge.js';
export {
  createModelProviderBridge,
  type ModelProviderBridgeMethods,
} from '../../models/provider-bridge.js';

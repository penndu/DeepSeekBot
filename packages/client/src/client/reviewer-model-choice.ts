import { reviewerRefusal } from '@botharness/host-client/approval-reviewer';
import { turnTargetLabel } from '@botharness/host-client/turn-target';
import type { ModelCatalogEntryView, ModelRouteView } from './bridge.js';
import type { BotHarnessTranslate } from './locale.js';
import type { ModelMenuItem } from './model-menu.js';

type Route = Pick<ModelRouteView, 'provider' | 'model'>;

export function routeKey(route: Route): string {
  return JSON.stringify([route.provider, route.model]);
}

export function parseRouteKey(key: string): Route {
  const [provider, model] = JSON.parse(key) as [string, string];
  return { provider, model };
}

export function reviewerModelName(route: Route, models: readonly ModelCatalogEntryView[]): string {
  return turnTargetLabel(
    { kind: 'dsh', provider: route.provider, model: route.model },
    { models: [...models] },
  ).short;
}

export function choiceItem(value: string, name: string): ModelMenuItem {
  return { value, label: name, name, brand: undefined };
}

export function missingRouteItem(
  t: BotHarnessTranslate,
  route: Route,
  models: readonly ModelCatalogEntryView[],
): ModelMenuItem[] {
  if (models.some((model) => routeKey(model) === routeKey(route))) return [];
  return [
    choiceItem(
      routeKey(route),
      t('autoApproval.reviewerModel.missing', { model: `${route.provider} / ${route.model}` }),
    ),
  ];
}

export function reviewerErrorText(t: BotHarnessTranslate, error: unknown, bot = false): string {
  const refusal = reviewerRefusal(error);
  if (refusal === undefined) return t('autoApproval.reviewerModel.saveFailed');
  return t(
    refusal === 'model' && bot
      ? 'autoApproval.reviewerModel.refused.botModel'
      : `autoApproval.reviewerModel.refused.${refusal}`,
  );
}

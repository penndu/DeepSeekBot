import { useRef, useState, type ReactElement } from 'react';

import {
  loadBotReviewer,
  reviewerRevoked,
  reviewerSource,
  setBotReviewer,
  type BotReviewer,
  type BotReviewerOverride,
} from '@botharness/host-client/approval-reviewer';
import type { BridgeActions } from './actions.js';
import { bridgeHost, type BridgeCall, type ModelCatalogEntryView } from './bridge.js';
import { Callout } from './ds/callout.js';
import { Note } from './ds/note.js';
import { ReadFailure } from './ds/read-failure.js';
import { SettingsRow } from './ds/settings-row.js';
import type { BotHarnessTranslate } from './locale.js';
import { catalogMenuItems, type ModelMenuItem } from './model-menu.js';
import { ModelTrigger } from './model-trigger.js';
import { useMountedResource } from './mounted-resource.js';
import {
  choiceItem,
  missingRouteItem,
  parseRouteKey,
  reviewerErrorText,
  reviewerModelName,
  routeKey,
} from './reviewer-model-choice.js';
import { canManageReviewer, type TeamViewer } from './team-bridge.js';
import { useTeamMode } from './team-state.js';

const FOLLOW = '@host';
const OWN = '@bot';

interface Reviewer extends Omit<BotReviewer, 'models'> {
  models: ModelCatalogEntryView[];
}

type State =
  | { readonly kind: 'loading' | 'hidden' | 'failed' }
  | ({ readonly kind: 'ready' } & Reviewer);

function choiceKey(override: BotReviewerOverride): string {
  return override === null ? FOLLOW : override === 'bot' ? OWN : routeKey(override);
}

function hostName(t: BotHarnessTranslate, { host, models }: Reviewer): string {
  if (host.follows === 'bot') return t('autoApproval.reviewerModel.bot.followEach');
  if (host.follows === 'invalid' || host.available === false || host.model === null)
    return t('autoApproval.reviewerModel.bot.followUnavailable');
  return reviewerModelName(host.model, models);
}

function choices(t: BotHarnessTranslate, reviewer: Reviewer): ModelMenuItem[] {
  const { bot, models } = reviewer;
  return [
    choiceItem(
      FOLLOW,
      t('autoApproval.reviewerModel.bot.follow', { model: hostName(t, reviewer) }),
    ),
    choiceItem(OWN, t('autoApproval.reviewerModel.bot.own')),
    ...(bot.override === null || bot.override === 'bot'
      ? []
      : missingRouteItem(t, bot.override, models)),
    ...catalogMenuItems(models, t),
  ];
}

function effectiveText(t: BotHarnessTranslate, { bot, models }: Reviewer): string {
  const model = bot.effective.model;
  return t(`autoApproval.reviewerModel.bot.source.${reviewerSource(bot)}`, {
    model:
      model === null
        ? t('autoApproval.reviewerModel.bot.ownName')
        : reviewerModelName(model, models),
  });
}

export function BotApprovalReviewerSetting({
  botSlug,
  actions,
  refreshRevision,
  t,
}: {
  botSlug: string;
  actions: Pick<BridgeActions, 'teamCall'>;
  refreshRevision?: number | undefined;
  t: BotHarnessTranslate;
}): ReactElement | null {
  const call = actions.teamCall;
  const viewer = useTeamMode(call)?.viewer;
  if (call === undefined || viewer === undefined || !canManageReviewer(viewer)) return null;
  return (
    <BotReviewerRow
      key={botSlug}
      botSlug={botSlug}
      call={call}
      viewer={viewer}
      refreshRevision={refreshRevision}
      t={t}
    />
  );
}

function BotReviewerRow({
  botSlug,
  call,
  viewer,
  refreshRevision,
  t,
}: {
  botSlug: string;
  call: BridgeCall;
  viewer: TeamViewer;
  refreshRevision: number | undefined;
  t: BotHarnessTranslate;
}): ReactElement {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [revoked, setRevoked] = useState(false);
  const [error, setError] = useState<string>();
  const request = useRef(0);
  const read = (): void => {
    const current = ++request.current;
    loadBotReviewer(bridgeHost(call), botSlug).then(
      (value) => {
        if (current === request.current)
          setState(
            value === undefined
              ? { kind: 'hidden' }
              : {
                  kind: 'ready',
                  ...value,
                  models: value.models.map((model) => ({ ...model, efforts: model.efforts ?? [] })),
                },
          );
      },
      () => {
        if (current === request.current)
          setState((previous) => (previous.kind === 'ready' ? previous : { kind: 'failed' }));
      },
    );
  };
  const mount = useMountedResource<HTMLSpanElement>(() => {
    read();
    return () => {
      request.current++;
    };
  }, [call, botSlug, refreshRevision]);
  const reviewer = state.kind === 'ready' ? state : undefined;
  const save = (override: BotReviewerOverride): void => {
    if (reviewer === undefined || busy || revoked) return;
    const current = ++request.current;
    setBusy(true);
    setError(undefined);
    setBotReviewer(bridgeHost(call), botSlug, override)
      .then(
        (bot) => {
          if (current === request.current) setState({ ...reviewer, bot });
          else read();
        },
        (failure: unknown) => {
          setRevoked(reviewerRevoked(failure));
          setError(reviewerErrorText(t, failure, true));
        },
      )
      .finally(() => setBusy(false));
  };
  const visible = reviewer !== undefined || state.kind === 'failed' || viewer.owner;
  const source = reviewer === undefined ? undefined : reviewerSource(reviewer.bot);
  const warned = source === 'fallback' || source === 'unavailable';
  return (
    <>
      <span ref={mount} hidden />
      {state.kind === 'hidden' || !visible ? null : state.kind === 'failed' ? (
        <ReadFailure
          retryLabel={t('autoApproval.reload')}
          onRetry={() => {
            setState({ kind: 'loading' });
            read();
          }}
        >
          {t('autoApproval.reviewerModel.readFailed')}
        </ReadFailure>
      ) : (
        <>
          <SettingsRow
            data={{ 'data-bot-approval-reviewer': source ?? 'loading' }}
            title={t('autoApproval.reviewerModel.title')}
            description={
              busy
                ? t('autoApproval.reviewerModel.saving')
                : reviewer === undefined
                  ? t('autoApproval.loading')
                  : warned
                    ? t('autoApproval.reviewerModel.bot.description')
                    : effectiveText(t, reviewer)
            }
            control={
              <ModelTrigger
                label={t('autoApproval.reviewerModel.title')}
                items={reviewer === undefined ? [] : choices(t, reviewer)}
                value={reviewer === undefined ? '' : choiceKey(reviewer.bot.override)}
                placeholder={t('autoApproval.loading')}
                invalid={source === 'fallback'}
                disabled={busy || revoked || reviewer === undefined}
                onSelect={(value) =>
                  save(value === FOLLOW ? null : value === OWN ? 'bot' : parseRouteKey(value))
                }
                t={t}
              />
            }
          />
          {reviewer !== undefined && warned ? (
            <Callout tone="warning" role="status">
              {effectiveText(t, reviewer)}
            </Callout>
          ) : null}
          {error === undefined ? null : (
            <Note tone="danger" inset>
              {error}
            </Note>
          )}
        </>
      )}
    </>
  );
}

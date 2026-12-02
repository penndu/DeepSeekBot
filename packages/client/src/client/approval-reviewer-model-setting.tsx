import { useState, type ReactElement } from 'react';

import { reviewerHidden, reviewerRevoked } from '@botharness/host-client/approval-reviewer';
import type { BridgeActions } from './actions.js';
import type { ApprovalReviewerModelView, BridgeCall, ModelCatalogEntryView } from './bridge.js';
import { Callout } from './ds/callout.js';
import { Icon } from './ds/icon.js';
import { Note } from './ds/note.js';
import { SettingsRow } from './ds/settings-row.js';
import type { BotHarnessTranslate } from './locale.js';
import { catalogMenuItems, type ModelMenuItem } from './model-menu.js';
import { ModelTrigger } from './model-trigger.js';
import { useMountedResource } from './mounted-resource.js';
import { useTeamMode } from './team-state.js';
import {
  choiceItem,
  missingRouteItem,
  parseRouteKey,
  reviewerErrorText,
  routeKey,
} from './reviewer-model-choice.js';

const BOT = 'bot';

type ReviewerRowProps = {
  actions: Pick<
    BridgeActions,
    'approvalReviewerModel' | 'setApprovalReviewerModel' | 'modelCatalog'
  >;
  t: BotHarnessTranslate;
};

export function ApprovalReviewerModelSetting({
  call,
  ...props
}: ReviewerRowProps & { call?: BridgeCall | undefined }): ReactElement {
  const viewer = useTeamMode(call)?.viewer;
  const access = `${viewer?.owner ?? ''}:${viewer?.permissions.includes('approvals.reviewer') ?? ''}`;
  return <ReviewerModelRow key={access} {...props} />;
}

function ReviewerModelRow({ actions, t }: ReviewerRowProps): ReactElement | null {
  const [view, setView] = useState<ApprovalReviewerModelView>();
  const [models, setModels] = useState<ModelCatalogEntryView[]>([]);
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [revoked, setRevoked] = useState(false);
  const [unread, setUnread] = useState(false);
  const [error, setError] = useState<string>();
  const mount = useMountedResource<HTMLDivElement>(() => {
    if (actions.approvalReviewerModel === undefined) return;
    void Promise.all([actions.approvalReviewerModel(), actions.modelCatalog()])
      .then(([next, catalog]) => {
        setView(next);
        setModels(catalog.models);
      })
      .catch((cause: unknown) => {
        if (reviewerHidden(cause)) setHidden(true);
        else setUnread(true);
      });
  }, [actions]);
  if (
    hidden ||
    actions.approvalReviewerModel === undefined ||
    actions.setApprovalReviewerModel === undefined
  )
    return null;
  const set = actions.setApprovalReviewerModel;
  const current = view?.model ?? null;
  const items: ModelMenuItem[] = [
    choiceItem(BOT, t('autoApproval.reviewerModel.followBot')),
    ...(current === null ? [] : missingRouteItem(t, current, models)),
    ...catalogMenuItems(models, t),
  ];
  const choose = (value: string): void => {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    void set(value === BOT ? null : parseRouteKey(value))
      .then(setView)
      .catch((cause: unknown) => {
        setRevoked(reviewerRevoked(cause));
        setError(reviewerErrorText(t, cause));
      })
      .finally(() => setBusy(false));
  };
  return (
    <>
      <SettingsRow
        rootRef={mount}
        data={{ 'data-approval-reviewer-model': '' }}
        title={t('autoApproval.reviewerModel.title')}
        icon={<Icon name="shield-check" />}
        {...(busy ? { description: t('autoApproval.reviewerModel.saving') } : {})}
        info={{
          label: t('autoApproval.reviewerModel.title'),
          text: t('autoApproval.reviewerModel.description'),
        }}
        control={
          <ModelTrigger
            label={t('autoApproval.reviewerModel.title')}
            items={items}
            value={
              view === undefined || view.follows === 'invalid'
                ? ''
                : current === null
                  ? BOT
                  : routeKey(current)
            }
            placeholder={t(
              unread || view?.follows === 'invalid'
                ? 'autoApproval.unreadable'
                : 'autoApproval.loading',
            )}
            disabled={busy || revoked || view === undefined}
            onSelect={choose}
            t={t}
          />
        }
      />
      {view?.follows === 'invalid' || view?.available === false ? (
        <Callout tone="warning" role="status" title={t('autoApproval.reviewerModel.unavailable')}>
          {view.unavailableReason ?? null}
        </Callout>
      ) : null}
      {unread || error !== undefined ? (
        <Note tone="danger" inset>
          {error ?? t('autoApproval.reviewerModel.readFailed')}
        </Note>
      ) : null}
    </>
  );
}

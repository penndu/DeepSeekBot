import { useState, type ReactElement, type ReactNode } from 'react';
import {
  IMPORT_PRODUCTS,
  productCounts,
  type ImportableSession,
  type ImportProduct,
} from '@botharness/host-client/session-bot';

import type { BridgeActions } from './actions.js';
import { BotCreateSteps } from './bot-create-source.js';
import { EmptyState } from './ds/empty-state.js';
import { Field } from './ds/field.js';
import { FormDialog } from './ds/form-dialog.js';
import type { BotHarnessTranslate } from './locale.js';
import { useMountedResource } from './mounted-resource.js';
import { personaBotCreateError } from './persona-bot-create.js';
import { SessionBotPlanList, useSessionBotPlan } from './session-bot-plan.js';
import { IMPORT_PRODUCT_NAMES, SessionSourcePicker } from './session-source-picker.js';

export function CreateBotFromSessionsModal({
  actions,
  sectionId,
  t,
  target,
  product,
  onBack,
  onCancel,
  onCreated,
}: {
  actions: Pick<BridgeActions, 'importableSessions' | 'createBotFromSessions'>;
  sectionId?: string;
  t: BotHarnessTranslate;
  target?: ReactNode;
  product?: ImportProduct | undefined;
  onBack?: (() => void) | undefined;
  onCancel: () => void;
  onCreated: () => void;
}): ReactElement {
  const [rows, setRows] = useState<ImportableSession[]>();
  const [complete, setComplete] = useState(false);
  const [loadError, setLoadError] = useState<unknown>();
  const [picked, setPicked] = useState<readonly ImportProduct[] | undefined>(
    product === undefined ? undefined : [product],
  );

  const load = useMountedResource<HTMLDivElement>(() => {
    let live = true;
    void actions
      .importableSessions((partial) => {
        if (live) setRows(partial);
      })
      .then(
        (next) => {
          if (!live) return;
          setRows(next);
          setComplete(true);
        },
        (error: unknown) => {
          if (live) setLoadError(error);
        },
      );
    return () => {
      live = false;
    };
  }, [actions]);

  const counts = rows === undefined ? undefined : productCounts(rows);
  const chosen = picked ?? IMPORT_PRODUCTS.filter((id) => (counts?.[id] ?? 0) > 0);
  const scoped = (rows ?? []).filter((row) => chosen.includes(row.product));
  const plan = useSessionBotPlan({
    rows: scoped,
    t,
    add: (input) => actions.createBotFromSessions(input, sectionId),
    onDone: onCreated,
  });
  const missing = chosen.filter((id) => counts?.[id] === 0);

  return (
    <FormDialog
      title={t('bot.create.sessions.title')}
      description={t('bot.create.sessions.description')}
      size="medium"
      scroll
      labels={{ close: t('common.close'), cancel: t('common.cancel') }}
      submitLabel={
        !complete
          ? t('bot.create.sessions.loading')
          : plan.busy
            ? t('intro.import.plan.creating')
            : t('intro.import.plan.create', { count: plan.pending })
      }
      submitDisabled={!complete || !plan.ready}
      submitData={{ 'data-sessions-create': '' }}
      busy={plan.busy}
      onCancel={() => {
        if (!plan.busy) onCancel();
      }}
      onSubmit={() => void plan.create()}
    >
      {onBack ? <BotCreateSteps t={t} onBack={onBack} disabled={plan.busy} /> : null}
      {target}
      <div ref={load} data-session-picker="">
        {loadError !== undefined ? (
          <EmptyState
            status
            title={t('bot.create.sessions.loadFailed')}
            description={personaBotCreateError(loadError, t)}
          />
        ) : rows === undefined || (rows.length === 0 && !complete) ? (
          <EmptyState status title={t('bot.create.sessions.loading')} />
        ) : rows.length === 0 ? (
          <EmptyState
            title={t('bot.create.sessions.empty')}
            description={t('bot.create.sessions.emptyHint')}
          />
        ) : (
          <Field label={t('bot.create.sessions.product')} group>
            {() => (
              <SessionSourcePicker
                sources={IMPORT_PRODUCTS}
                counts={counts}
                chosen={chosen}
                label={t('bot.create.sessions.product')}
                disabled={plan.busy || plan.created.size > 0}
                t={t}
                onToggle={(id, on) =>
                  setPicked(on ? [...chosen, id] : chosen.filter((other) => other !== id))
                }
              />
            )}
          </Field>
        )}
      </div>
      {rows !== undefined && rows.length > 0 ? (
        scoped.length === 0 ? (
          <EmptyState
            title={
              missing.length > 0
                ? t('intro.import.none', {
                    products: missing
                      .map((id) => IMPORT_PRODUCT_NAMES[id])
                      .join(t('intro.import.join')),
                  })
                : t('bot.create.sessions.pickSource')
            }
          />
        ) : (
          <Field label={t('intro.import.plan.title')} group>
            {() => <SessionBotPlanList plan={plan} t={t} />}
          </Field>
        )
      ) : null}
    </FormDialog>
  );
}

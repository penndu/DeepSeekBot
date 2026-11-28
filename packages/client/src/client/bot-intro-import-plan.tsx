import type { ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';
import type { ImportableSession, SessionBotInput } from '@botharness/host-client/session-bot';
import { styles as stepStyles } from './bot-intro-step-styles.js';
import { Button } from './ds/button.js';
import { space } from './ds/tokens.stylex.js';
import type { BotHarnessTranslate } from './locale.js';
import { SessionBotPlanList, useSessionBotPlan } from './session-bot-plan.js';

const styles = stylex.create({
  bar: { display: 'flex', justifyContent: 'flex-end', gap: space.x3 },
});

export function ImportPlan({
  rows,
  t,
  add,
  onStart,
  onDone,
}: {
  rows: readonly ImportableSession[];
  t: BotHarnessTranslate;
  add(input: SessionBotInput): Promise<unknown>;
  onStart(): void;
  onDone(created: number): void;
}): ReactElement {
  const plan = useSessionBotPlan({ rows, t, add, onStart, onDone });
  return (
    <div {...stylex.props(stepStyles.section)} data-intro-import-plan="">
      <div>
        <h3 {...stylex.props(stepStyles.sectionTitle)}>{t('intro.import.plan.title')}</h3>
        <p {...stylex.props(stepStyles.copy)}>{t('intro.import.plan.hint')}</p>
      </div>
      <SessionBotPlanList plan={plan} t={t} />
      <div {...stylex.props(styles.bar)}>
        <Button
          variant="primary"
          disabled={!plan.ready || plan.busy}
          data-intro-import-create=""
          onClick={() => void plan.create()}
        >
          {plan.busy
            ? t('intro.import.plan.creating')
            : t('intro.import.plan.create', { count: plan.pending })}
        </Button>
      </div>
    </div>
  );
}

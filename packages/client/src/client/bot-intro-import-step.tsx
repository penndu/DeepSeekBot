import { useState, type Dispatch, type ReactElement, type SetStateAction } from 'react';
import * as stylex from '@stylexjs/stylex';
import {
  productCounts,
  type ImportableSession,
  type SessionBotInput,
} from '@botharness/host-client/session-bot';
import { ReadFailure } from './ds/read-failure.js';
import { color, text } from './ds/tokens.stylex.js';
import type { BotHarnessKey, BotHarnessTranslate } from './locale.js';
import { useMountedResource } from './mounted-resource.js';
import { styles as stepStyles } from './bot-intro-step-styles.js';
import { ImportPlan } from './bot-intro-import-plan.js';
import { SessionSourcePicker } from './session-source-picker.js';

export const IMPORT_SOURCES = ['claude-code', 'codex'] as const;
export type ImportSource = (typeof IMPORT_SOURCES)[number];

const styles = stylex.create({
  note: { margin: 0, color: color.muted, fontSize: text.metaSize, lineHeight: text.metaLine },
});

export type ImportChoice = {
  chosen: readonly ImportSource[];
  created: number;
};
export const NO_IMPORT: ImportChoice = { chosen: [], created: 0 };

export function ImportStep({
  sessions,
  t,
  choice,
  track,
  add,
  done,
}: {
  sessions: (() => Promise<readonly ImportableSession[]>) | undefined;
  t: BotHarnessTranslate;
  choice: readonly [ImportChoice, Dispatch<SetStateAction<ImportChoice>>];
  track(source: ImportSource, detected: boolean): void;
  add(input: SessionBotInput): Promise<unknown>;
  done(created: number): void;
}): ReactElement {
  const [{ chosen, created }, setChoice] = choice;
  const [rows, setRows] = useState<readonly ImportableSession[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [planning, setPlanning] = useState(false);
  const locked = planning || created > 0;
  const load = useMountedResource<HTMLDivElement>(() => {
    let live = true;
    if (sessions === undefined) {
      setRows([]);
      return;
    }
    setFailed(false);
    void sessions().then(
      (next) => {
        if (live) setRows(next);
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [sessions, attempt]);
  const counts = productCounts(rows ?? []);
  const local: readonly ImportSource[] = chosen;
  const found = local.filter((product) => counts[product] > 0);
  const missing = local.filter((product) => counts[product] === 0);
  const picked = (rows ?? []).filter((row) => found.some((product) => product === row.product));
  const name = (id: ImportSource): string => t(`intro.import.source.${id}` as BotHarnessKey);
  return (
    <div ref={load} {...stylex.props(stepStyles.section)} data-intro-import="">
      <div {...stylex.props(stepStyles.section)}>
        <h2 {...stylex.props(stepStyles.title)}>{t('intro.import.title')}</h2>
        <p {...stylex.props(stepStyles.copy)}>{t('intro.import.hint')}</p>
      </div>
      <SessionSourcePicker
        sources={IMPORT_SOURCES}
        counts={rows === undefined ? undefined : counts}
        chosen={chosen}
        label={t('intro.import.label')}
        disabled={locked}
        t={t}
        onToggle={(id, on, found) => {
          if (on) track(id, found);
          setChoice({
            chosen: on ? [...chosen, id] : chosen.filter((other) => other !== id),
            created,
          });
        }}
      />
      {created > 0 && !planning ? (
        <p {...stylex.props(styles.note)} role="status" data-intro-import-created={created}>
          {t('intro.import.plan.done', { count: created })}
        </p>
      ) : picked.length > 0 ? (
        <ImportPlan
          key={found.join(' ')}
          rows={picked}
          t={t}
          add={async (input) => {
            const bot = await add(input);
            setChoice((current) => ({ ...current, created: current.created + 1 }));
            return bot;
          }}
          onStart={() => setPlanning(true)}
          onDone={done}
        />
      ) : null}
      {failed && local.length > 0 ? (
        <div role="status" data-intro-import-failed="">
          <ReadFailure retryLabel={t('intro.import.retry')} onRetry={() => setAttempt(attempt + 1)}>
            {t('intro.import.failed')}
          </ReadFailure>
        </div>
      ) : null}
      {!failed && rows !== undefined && missing.length > 0 ? (
        <p {...stylex.props(styles.note)} role="status">
          {t('intro.import.none', {
            products: missing.map((product) => name(product)).join(t('intro.import.join')),
          })}
        </p>
      ) : null}
    </div>
  );
}

import * as stylex from '@stylexjs/stylex';
import { useMemo, useRef, useState, type ReactElement } from 'react';
import type { MarketplaceSkillUpdateReview } from '@botharness/host-protocol/marketplace-skill';

import type { BridgeActions } from './actions.js';
import { BridgeCallError } from './bridge.js';
import { Callout } from './ds/callout.js';
import { FormDialog } from './ds/form-dialog.js';
import { GroupHeading } from './ds/group-heading.js';
import { Note } from './ds/note.js';
import { ReadFailure } from './ds/read-failure.js';
import { SegmentedControl } from './ds/segmented.js';
import { Tag } from './ds/tag.js';
import { font } from './ds/tobs.stylex.js';
import { color, radius, space, text } from './ds/tokens.stylex.js';
import type { BotHarnessTranslate } from './locale.js';
import { FindingList, ScriptList } from './market-skill-dialog.js';
import { marketplaceError } from './marketplace-feedback.js';
import { useMountedResource } from './mounted-resource.js';

const styles = stylex.create({
  stack: { display: 'flex', flexDirection: 'column', gap: space.x3, minWidth: 0 },
  files: {
    display: 'flex',
    flexDirection: 'column',
    gap: space.x3,
    minWidth: 0,
    margin: 0,
    padding: 0,
    listStyle: 'none',
  },
  file: { display: 'flex', flexDirection: 'column', gap: space.x2, minWidth: 0 },
  fileHead: { display: 'flex', alignItems: 'center', gap: space.x2, minWidth: 0 },
  path: {
    fontFamily: font.familyMono,
    fontSize: text.metaSize,
    lineHeight: text.metaLine,
    overflowWrap: 'anywhere',
  },
  diff: {
    margin: 0,
    maxHeight: '40vh',
    overflow: 'auto',
    padding: space.x3,
    borderRadius: radius.lg,
    backgroundColor: color.surface,
    fontFamily: font.familyMono,
    fontSize: text.metaSize,
    lineHeight: text.metaLine,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
  },
  line: { display: 'block', color: color.muted },
  added: { color: color.success },
  removed: { color: color.danger },
});

const CONTEXT = 2;
const MAX_CELLS = 250_000;

type DiffLine = { kind: 'same' | 'added' | 'removed'; text: string };

export function lineDiff(before: string, after: string): DiffLine[] | undefined {
  const left = before.split('\n');
  const right = after.split('\n');
  if ((left.length + 1) * (right.length + 1) > MAX_CELLS) return undefined;
  const rows = left.length + 1;
  const cols = right.length + 1;
  const lcs = new Uint32Array(rows * cols);
  for (let i = left.length - 1; i >= 0; i--)
    for (let j = right.length - 1; j >= 0; j--)
      lcs[i * cols + j] =
        left[i] === right[j]
          ? lcs[(i + 1) * cols + j + 1]! + 1
          : Math.max(lcs[(i + 1) * cols + j]!, lcs[i * cols + j + 1]!);
  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < left.length || j < right.length) {
    if (i < left.length && j < right.length && left[i] === right[j]) {
      lines.push({ kind: 'same', text: left[i]! });
      i++;
      j++;
    } else if (
      i < left.length &&
      (j === right.length || lcs[(i + 1) * cols + j]! >= lcs[i * cols + j + 1]!)
    ) {
      lines.push({ kind: 'removed', text: left[i]! });
      i++;
    } else {
      lines.push({ kind: 'added', text: right[j]! });
      j++;
    }
  }
  return lines.filter((line, index) =>
    line.kind !== 'same'
      ? true
      : lines
          .slice(Math.max(0, index - CONTEXT), index + CONTEXT + 1)
          .some((near) => near.kind !== 'same'),
  );
}

function FileChange({
  file,
  t,
}: {
  file: MarketplaceSkillUpdateReview['files'][number];
  t: BotHarnessTranslate;
}): ReactElement {
  const textual = file.before !== undefined || file.after !== undefined;
  const lines = useMemo(
    () => (textual ? lineDiff(file.before ?? '', file.after ?? '') : undefined),
    [textual, file.before, file.after],
  );
  const count = (text: string | undefined) => (text === undefined ? 0 : text.split('\n').length);
  return (
    <li {...stylex.props(styles.file)} data-market-skill-change={file.kind}>
      <span {...stylex.props(styles.fileHead)}>
        <Tag tone={file.kind === 'removed' ? 'warning' : 'outline'}>
          {t(`market.skills.update.kind.${file.kind}`)}
        </Tag>
        <span {...stylex.props(styles.path)}>{file.path}</span>
      </span>
      {textual && lines === undefined ? (
        <Note tone="subtle">
          {t('market.skills.update.tooLarge', {
            before: count(file.before),
            after: count(file.after),
          })}
        </Note>
      ) : lines !== undefined ? (
        <pre {...stylex.props(styles.diff)} data-market-skill-diff={file.path}>
          {lines.map((line, index) => (
            <span
              key={index}
              {...stylex.props(
                styles.line,
                line.kind === 'added' && styles.added,
                line.kind === 'removed' && styles.removed,
              )}
            >
              {line.kind === 'added' ? '+ ' : line.kind === 'removed' ? '- ' : '  '}
              {line.text}
            </span>
          ))}
        </pre>
      ) : (
        <Note tone="subtle">{t('market.skills.update.binary')}</Note>
      )}
    </li>
  );
}

export type MarketSkillUpdateActions = Pick<
  BridgeActions,
  'marketplaceSkillDiff' | 'marketplaceSkillAdd'
>;

export function MarketSkillUpdateDialog({
  copies,
  label,
  actions,
  t,
  onClose,
  onUpdated,
}: {
  copies: readonly { target: string; name: string }[];
  label: (target: string) => string;
  actions: MarketSkillUpdateActions;
  t: BotHarnessTranslate;
  onClose(): void;
  onUpdated(): void;
}): ReactElement {
  const [picked, setPicked] = useState(0);
  const { target, name } = copies[picked] ?? copies[0]!;
  const shared = (copy: { target: string }) =>
    copies.filter((other) => other.target === copy.target).length > 1;
  const [diff, setDiff] = useState<MarketplaceSkillUpdateReview>();
  const [readError, setReadError] = useState<unknown>();
  const [upToDate, setUpToDate] = useState(false);
  const [writeError, setWriteError] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [reload, setReload] = useState(0);
  const submitting = useRef(false);

  const mount = useMountedResource<HTMLDivElement>(() => {
    let live = true;
    setDiff(undefined);
    setReadError(undefined);
    setUpToDate(false);
    void actions.marketplaceSkillDiff(target, name).then(
      (value) => {
        if (live) setDiff(value);
      },
      (error: unknown) => {
        if (!live) return;
        if (error instanceof BridgeCallError && error.code === 'skill-up-to-date')
          setUpToDate(true);
        else setReadError(error);
      },
    );
    return () => {
      live = false;
    };
  }, [actions, target, name, reload]);

  const blocked = diff?.review.verdict === 'blocked';

  const submit = async () => {
    if (done || upToDate) {
      onClose();
      return;
    }
    if (diff === undefined || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setWriteError(undefined);
    try {
      await actions.marketplaceSkillAdd(
        diff.review.skill.id,
        diff.review.reviewId,
        target === 'global' ? { bots: [], global: true } : { bots: [target], global: false },
        undefined,
        true,
      );
      setDone(true);
      onUpdated();
    } catch (error) {
      setWriteError(error);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const review = diff?.review;
  return (
    <FormDialog
      title={t('market.skills.update.title', { name })}
      size="wide"
      scroll
      labels={{ close: t('common.close'), cancel: t('common.cancel') }}
      submitLabel={done || upToDate ? t('common.close') : t('market.skills.update.confirm')}
      showCancel={!done && !upToDate}
      submitDisabled={!done && !upToDate && (diff === undefined || blocked)}
      submitData={{ 'data-market-skill-update-submit': done ? 'done' : 'update' }}
      busy={busy}
      onCancel={onClose}
      onSubmit={() => void submit()}
      error={
        writeError === undefined
          ? undefined
          : t('market.skills.addFailed', { error: marketplaceError(writeError, t) })
      }
    >
      <div ref={mount} {...stylex.props(styles.stack)} data-market-skill-update={name}>
        {copies.length > 1 && !done ? (
          <SegmentedControl<string>
            id={`bh-market-skill-update-${copies[0]!.name}`}
            label={t('market.skills.update.target')}
            value={String(picked)}
            options={copies.map((copy, index) => ({
              value: String(index),
              label: shared(copy) ? `${label(copy.target)} · ${copy.name}` : label(copy.target),
            }))}
            onChange={(value) => setPicked(Number(value))}
          />
        ) : null}
        {done ? (
          <Note tone="success">{t('market.skills.update.done', { name })}</Note>
        ) : upToDate ? (
          <Note>{t('market.skills.update.upToDate')}</Note>
        ) : readError !== undefined ? (
          <ReadFailure
            retryLabel={t('market.retry')}
            onRetry={() => setReload((value) => value + 1)}
          >
            {t('market.error.load', { error: marketplaceError(readError, t) })}
          </ReadFailure>
        ) : diff === undefined || review === undefined ? (
          <Note>{t('market.skills.update.loading')}</Note>
        ) : (
          <>
            <Note tone="subtle">{t('market.skills.update.manual')}</Note>
            {blocked ? (
              <Callout tone="danger" title={t('market.skills.blockedTitle')} role="alert">
                <FindingList findings={review.findings} t={t} />
              </Callout>
            ) : review.findings.length > 0 ? (
              <Callout tone="warning" title={t('market.skills.warningTitle')} role="note">
                <FindingList findings={review.findings} t={t} />
              </Callout>
            ) : null}
            {review.scripts.length === 0 ? null : (
              <Callout title={t('market.skills.scriptsReview')} role="note">
                <ScriptList scripts={review.scripts} />
              </Callout>
            )}
            <GroupHeading
              label={t('market.skills.update.files')}
              count={diff.files.length}
              quiet
              flush
            />
            <ul {...stylex.props(styles.files)} data-market-skill-changes="">
              {diff.files.map((file) => (
                <FileChange key={file.path} file={file} t={t} />
              ))}
            </ul>
          </>
        )}
      </div>
    </FormDialog>
  );
}

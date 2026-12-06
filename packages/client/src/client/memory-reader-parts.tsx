import { Icon } from './ds/icon.js';
import type { ReactElement, ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';

import { Tooltip } from './ds/tooltip.js';
import type { BotHarnessTranslate } from './locale.js';
import { parseMemoryDiff } from '@botharness/host-client/shared/memory-diff-model';
import { color, space, text } from './ds/tokens.stylex.js';

const styles = stylex.create({
  notice: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: `${space.x2} ${space.x3}`,
    paddingBlock: space.x3,
    paddingInline: space.x4,
    backgroundColor: color.well,
    color: color.muted,
    fontSize: text.metaSize,
  },
  icon: { flexShrink: 0, display: 'flex', color: color.subtle },
  text: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
});

export function MemoryViewIconButton({
  action,
  onClick,
  t,
}: {
  action: 'backToChat' | 'refresh';
  onClick: () => void;
  t: BotHarnessTranslate;
}): ReactElement {
  const label = t(`memory.${action}`);
  return (
    <Tooltip label={label} side="bottom" delayMs={500}>
      <button
        type="button"
        className="bh-memory-view-icon-button"
        aria-label={label}
        onClick={onClick}
      >
        {action === 'backToChat' ? (
          <Icon name="chevron-left" size={16} />
        ) : (
          <Icon name="refresh-cw" size={16} />
        )}
      </button>
    </Tooltip>
  );
}

export function MemoryDiffWrapButton({
  wrap,
  onToggle,
  t,
}: {
  wrap: boolean;
  onToggle: () => void;
  t: BotHarnessTranslate;
}): ReactElement {
  const label = t('memory.autoWrap');
  return (
    <Tooltip label={label} side="bottom" delayMs={500}>
      <button
        type="button"
        className="bh-memory-view-icon-button bh-memory-diff-wrap-button"
        aria-label={label}
        aria-pressed={wrap}
        onClick={onToggle}
      >
        <Icon name="wrap-text" size={16} />
      </button>
    </Tooltip>
  );
}

export function MemoryTruncatedNotice({
  text,
  children,
}: {
  text: string;
  children?: ReactNode;
}): ReactElement {
  return (
    <div role="status" data-memory-truncated="true" {...stylex.props(styles.notice)}>
      <span {...stylex.props(styles.icon)}>
        <Icon name="info" size={16} />
      </span>
      <span {...stylex.props(styles.text)}>{text}</span>
      {children}
    </div>
  );
}

export function MemoryDiffFile({
  path,
  status,
  badge,
  diff,
  label,
  binary = false,
  preview,
  binaryLabel,
  emptyLabel,
  oldLineLabel,
  newLineLabel,
  action,
  notice,
  wrap = true,
}: {
  path: string;
  status: string;
  badge?: string;
  diff: string;
  label: string;
  binary?: boolean;
  preview?: ReactNode;
  binaryLabel: string;
  emptyLabel: string;
  oldLineLabel: string;
  newLineLabel: string;
  action?: ReactNode;
  notice?: ReactNode;
  wrap?: boolean;
}): ReactElement {
  const model = parseMemoryDiff(diff);
  const added = model.lines.filter((line) => line.kind === 'add').length;
  const removed = model.lines.filter((line) => line.kind === 'remove').length;
  return (
    <details className="bh-memory-diff-file" open>
      <summary className="bh-memory-diff-file-header">
        <Icon name="chevron-down" size={16} />
        <strong className="bh-memory-diff-file-name" title={path}>
          {path}
        </strong>
        <span className="bh-memory-change-badge" data-status={status}>
          {badge ?? status}
        </span>
        {added > 0 || removed > 0 ? (
          <span className="bh-memory-diff-stat">
            <span className="bh-memory-diff-stat-add">+{added}</span>
            <span className="bh-memory-diff-stat-remove">-{removed}</span>
          </span>
        ) : null}
        {action === undefined ? null : <span className="bh-memory-diff-file-action">{action}</span>}
      </summary>
      {preview !== undefined ? (
        preview
      ) : binary || model.binary ? (
        <div className="bh-memory-diff-empty">{binaryLabel}</div>
      ) : model.lines.length === 0 ? (
        <div className="bh-memory-diff-empty">{emptyLabel}</div>
      ) : (
        <div className="bh-memory-diff-scroll">
          <table className="bh-memory-diff-table" aria-label={label} data-wrap={wrap}>
            <tbody>
              {model.lines.map((line, index) =>
                line.kind === 'hunk' || line.kind === 'note' ? (
                  <tr key={index} className={`bh-memory-diff-${line.kind}`}>
                    <td colSpan={4}>{line.text}</td>
                  </tr>
                ) : (
                  <tr key={index} className={`bh-memory-diff-${line.kind}`}>
                    <td
                      className="bh-memory-diff-number"
                      aria-label={
                        line.oldLine === undefined ? undefined : `${oldLineLabel} ${line.oldLine}`
                      }
                    >
                      {line.oldLine ?? ''}
                    </td>
                    <td
                      className="bh-memory-diff-number"
                      aria-label={
                        line.newLine === undefined ? undefined : `${newLineLabel} ${line.newLine}`
                      }
                    >
                      {line.newLine ?? ''}
                    </td>
                    <td className="bh-memory-diff-sign" aria-hidden="true">
                      {line.kind === 'add' ? '+' : line.kind === 'remove' ? '-' : ''}
                    </td>
                    <td className="bh-memory-diff-content">{line.text || ' '}</td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      )}
      {notice}
    </details>
  );
}

export function splitMemoryDiffFiles(diff: string): string[] {
  if (diff === '') return [];
  return diff.split(/(?=^diff --git )/m).filter(Boolean);
}

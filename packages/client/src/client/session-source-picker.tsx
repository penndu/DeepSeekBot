import type { ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';
import type { HostSessionRow } from '@botharness/host-protocol/host-sessions';
import { type ImportProduct, sessionActivityAt } from '@botharness/host-client/session-bot';
import { Button } from './ds/button.js';
import { dimension } from './ds/dimensions.stylex.js';
import { Icon } from './ds/icon.js';
import { size as iconSize } from './ds/tobs.stylex.js';
import { border, color, radius, size, space, text } from './ds/tokens.stylex.js';
import type { BotHarnessTranslate } from './locale.js';
import { formatRelativeTime } from './labels.js';
import { ModelBrandIcon, type ModelBrand } from './model-brand.js';

export const IMPORT_PRODUCT_NAMES: Readonly<Record<ImportProduct, string>> = {
  deepseek: 'DeepSeek',
  'claude-code': 'Claude Code',
  codex: 'Codex',
};

export function sessionSummary(
  row: HostSessionRow & { product?: ImportProduct },
  now: number,
  t: BotHarnessTranslate,
): string {
  const when = formatRelativeTime(sessionActivityAt(row), now, t);
  const parts = [
    ...(row.product === undefined || row.product === 'deepseek'
      ? []
      : [IMPORT_PRODUCT_NAMES[row.product]]),
    ...(row.project?.worktree !== undefined
      ? [row.project.worktree]
      : row.folderName === undefined
        ? []
        : [row.folderName]),
    when,
  ];
  return parts.join(' · ');
}

const LOGOS: Readonly<Record<ImportProduct, ModelBrand>> = {
  deepseek: 'deepseek',
  'claude-code': 'claudecode',
  codex: 'codex',
};

const LOGO_SIZE = Number.parseFloat(iconSize.iconLarge);

const styles = stylex.create({
  grid: {
    display: 'grid',
    gridTemplateColumns: `repeat(auto-fit, minmax(${dimension.introToolCardMinWidth}, 1fr))`,
    gap: space.x3,
  },
  card: {
    height: 'auto',
    justifyContent: 'flex-start',
    gap: space.x3,
    paddingBlock: space.x4,
    paddingInline: space.x4,
    borderRadius: radius.lg,
    backgroundColor: { default: color.surface, ':hover': color.hover },
    whiteSpace: 'normal',
    textAlign: 'start',
  },
  chosen: { backgroundColor: { default: color.accentTint, ':hover': color.accentTint } },
  icon: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    width: size.nav,
    height: size.nav,
    borderRadius: radius.md,
    position: 'relative',
    backgroundColor: color.modal,
    color: color.fg,
  },
  check: {
    position: 'absolute',
    insetInlineEnd: `calc(-1 * ${space.x2})`,
    bottom: `calc(-1 * ${space.x2})`,
    display: 'inline-flex',
    padding: border.hairline,
    borderRadius: radius.round,
    backgroundColor: color.accent,
    color: color.onAccent,
  },
  label: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  strong: { fontWeight: text.strong },
  meta: { color: color.muted, fontSize: text.metaSize, lineHeight: text.metaLine },
  found: { color: color.accent },
});

export function SessionSourcePicker<Source extends ImportProduct>({
  sources,
  counts,
  chosen,
  label,
  disabled = false,
  t,
  onToggle,
}: {
  sources: readonly Source[];
  counts: Readonly<Record<ImportProduct, number>> | undefined;
  chosen: readonly Source[];
  label: string;
  disabled?: boolean;
  t: BotHarnessTranslate;
  onToggle(source: Source, on: boolean, found: boolean): void;
}): ReactElement {
  return (
    <div {...stylex.props(styles.grid)} role="group" aria-label={label}>
      {sources.map((id) => {
        const on = chosen.includes(id);
        const count = counts?.[id];
        const found = count !== undefined && count > 0;
        return (
          <Button
            key={id}
            type="button"
            variant="ghost"
            aria-pressed={on}
            disabled={disabled}
            data-import-source={id}
            onClick={() => onToggle(id, !on, found)}
            xstyle={[styles.card, on && styles.chosen]}
          >
            <span {...stylex.props(styles.icon)}>
              <ModelBrandIcon brand={LOGOS[id]} size={LOGO_SIZE} />
              {on ? (
                <span {...stylex.props(styles.check)}>
                  <Icon name="check" size={LOGO_SIZE / 2} />
                </span>
              ) : null}
            </span>
            <span {...stylex.props(styles.label)}>
              <span {...stylex.props(styles.strong)}>{IMPORT_PRODUCT_NAMES[id]}</span>
              {found ? (
                <span {...stylex.props(styles.meta, styles.found)}>
                  {t('intro.import.found', { count })}
                </span>
              ) : (
                <span {...stylex.props(styles.meta)}>{t('intro.import.local')}</span>
              )}
            </span>
          </Button>
        );
      })}
    </div>
  );
}

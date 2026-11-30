import * as stylex from '@stylexjs/stylex';
import { useState, type ReactElement } from 'react';
import type {
  ConnectorAction,
  ConnectorActionSummary,
} from '@botharness/host-protocol/connector-action';
import {
  connectorActionCount,
  connectorActionIncomplete,
  connectorActionOther,
  connectorActionRows,
  connectorActionShortened,
  type ConnectorActionRow,
} from '@botharness/host-client/shared/connector-action';

import { Button } from './ds/button.js';
import { Tag } from './ds/tag.js';
import { hooked } from './ds/hooked.js';
import { RequestDetail, RequestDetails, requestCardStyles as styles } from './ds/request-card.js';
import { accent, space, style, type } from './ds/tobs.stylex.js';
import type { ConnectorActions } from './features/connectors/bridge.js';
import { ConnectorLogo } from './features/connectors/logos.js';
import type { BotHarnessTranslate } from './locale.js';

const ACTIONS_SHOWN = 4;

const local = stylex.create({
  title: { display: 'flex', alignItems: 'center', gap: space.x2, minWidth: 0 },
  value: { display: 'block', unicodeBidi: 'isolate' },
  more: {
    justifySelf: 'start',
    minHeight: style.controlHeight,
    color: accent.ink,
    fontWeight: type.labelWeight,
  },
});

function documentLocale(): string | undefined {
  const language = typeof document === 'undefined' ? '' : document.documentElement.lang;
  return language === '' ? undefined : language;
}

export function connectorActionTitle(action: ConnectorAction, t: BotHarnessTranslate): string {
  return `${action.app} · ${action.verb === undefined ? action.action : t(`approval.action.verb.${action.verb}`)}`;
}

export function connectorActionSentence(
  summary: ConnectorActionSummary,
  t: BotHarnessTranslate,
): string {
  if (summary.unavailable === true) return t('approval.action.useApp');
  const [only, ...rest] = summary.actions;
  return only !== undefined && rest.length === 0 && summary.omitted === 0
    ? connectorActionTitle(only, t)
    : t('approval.action.several', { count: String(connectorActionCount(summary)) });
}

function MoreButton({
  count,
  onClick,
  t,
}: {
  count: number;
  onClick: () => void;
  t: BotHarnessTranslate;
}): ReactElement {
  return (
    <Button type="button" variant="text" xstyle={local.more} onClick={onClick}>
      {t('approval.action.more', { count: String(count) })}
    </Button>
  );
}

function ActionRow({ row, t }: { row: ConnectorActionRow; t: BotHarnessTranslate }): ReactElement {
  return (
    <RequestDetail label={t(`approval.action.field.${row.key}`)}>
      {row.values.map((value, index) => (
        <bdi key={index} {...stylex.props(styles.preview, local.value)}>
          {value}
          {row.marked.includes(index) ? (
            <>
              {' '}
              <span data-address-mark="">
                <Tag tone="warning">{t('approval.action.unusual')}</Tag>
              </span>
            </>
          ) : null}
        </bdi>
      ))}
      {row.hidden ? (
        <span {...stylex.props(styles.preview)}>{t('approval.action.hidden')}</span>
      ) : null}
      {row.omitted === 0 ? null : (
        <span {...stylex.props(styles.preview)}>
          {t('approval.action.inFullCall', { count: String(row.omitted) })}
        </span>
      )}
    </RequestDetail>
  );
}

export function ConnectorActionSubject({
  summary,
  logos,
  onShowCall,
  t,
}: {
  summary: ConnectorActionSummary;
  logos: ConnectorActions['connectorLogos'];
  onShowCall: () => void;
  t: BotHarnessTranslate;
}): ReactElement {
  const [all, setAll] = useState(false);
  const titled = connectorActionCount(summary) > 1;
  const shown = all ? summary.actions : summary.actions.slice(0, ACTIONS_SHOWN);
  const other = connectorActionOther(summary);
  const notes = [
    ...(other === 0 ? [] : [t('approval.action.other', { count: String(other) })]),
    ...(connectorActionShortened(summary) ? [t('approval.action.shortened')] : []),
  ].join(' · ');
  return (
    <div {...hooked('bh-connector-action', styles.group)} data-connector-action="">
      {shown.map((action, index) => {
        const rows = connectorActionRows(action, documentLocale());
        return (
          <div key={index} {...stylex.props(styles.group, styles.well)}>
            {titled ? (
              <span {...stylex.props(styles.prompt, local.title)}>
                <ConnectorLogo service={action.service} size={16} logos={logos} />
                <bdi>{connectorActionTitle(action, t)}</bdi>
              </span>
            ) : null}
            {action.accountUnclear === true ? (
              <span {...stylex.props(styles.caption)}>{t('approval.action.accountUnclear')}</span>
            ) : null}
            {action.incomplete === true ? (
              <span {...stylex.props(styles.caption)}>{t('approval.action.unread')}</span>
            ) : null}
            {rows.length === 0 ? (
              titled || action.incomplete === true ? null : (
                <span {...stylex.props(styles.caption)}>{t('approval.action.noFields')}</span>
              )
            ) : (
              <RequestDetails>
                {rows.map((row) => (
                  <ActionRow key={row.key} row={row} t={t} />
                ))}
              </RequestDetails>
            )}
          </div>
        );
      })}
      {summary.unavailable === true ? (
        <span {...stylex.props(styles.caption)}>{t('approval.action.unread')}</span>
      ) : null}
      {shown.length === summary.actions.length ? null : (
        <MoreButton
          count={summary.actions.length - shown.length}
          onClick={() => setAll(true)}
          t={t}
        />
      )}
      {summary.omitted === 0 ? null : (
        <span {...stylex.props(styles.caption)}>
          {t('approval.action.inFullCall', { count: String(summary.omitted) })}
        </span>
      )}
      {notes === '' ? null : <span {...stylex.props(styles.caption)}>{notes}</span>}
      {connectorActionIncomplete(summary) ? (
        <Button type="button" variant="text" xstyle={local.more} onClick={onShowCall}>
          {t('approval.action.viewCall')}
        </Button>
      ) : null}
    </div>
  );
}

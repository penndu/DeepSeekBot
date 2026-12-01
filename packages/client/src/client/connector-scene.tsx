import * as stylex from '@stylexjs/stylex';
import type { ReactElement } from 'react';
import type {
  ConnectorChatView,
  ConnectorEventView,
  ConnectorSceneView,
} from '@botharness/host-client/shared/connector-scene';

import { MailFact, MailMessage, mailStyles, type MailFactRow } from './connector-mail.js';
import { dimension } from './ds/dimensions.stylex.js';
import { requestCardStyles as styles } from './ds/request-card.js';
import { Tag } from './ds/tag.js';
import { ink, layer, radius, space, status, style, type } from './ds/tobs.stylex.js';
import type { ConnectorActions } from './features/connectors/bridge.js';
import { ConnectorLogo } from './features/connectors/logos.js';
import type { BotHarnessTranslate } from './locale.js';

const local = stylex.create({
  head: {
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0, 1fr)',
    columnGap: space.x4,
    alignItems: 'start',
  },
  text: { display: 'grid', gap: space.x1, minWidth: 0, overflowWrap: 'anywhere' },
  title: {
    margin: 0,
    display: 'grid',
    gap: space.x1,
    color: ink.primary,
    fontSize: type.titleSize,
    lineHeight: type.titleLine,
    fontWeight: type.labelWeight,
  },
  day: {
    display: 'grid',
    justifyItems: 'center',
    width: dimension.sceneDay,
    paddingBlock: space.x2,
    borderRadius: style.radiusContainer,
    backgroundColor: layer.well,
    color: ink.secondary,
    fontSize: type.captionSize,
    lineHeight: type.captionLine,
  },
  month: { color: status.dangerInk, fontWeight: type.labelWeight },
  number: {
    color: ink.primary,
    fontSize: type.headingSize,
    lineHeight: type.headingLine,
    fontWeight: type.headingWeight,
  },
  when: { color: ink.primary, fontSize: type.bodySize, lineHeight: type.bodyLine },
  bubble: {
    padding: space.x4,
    borderRadius: style.radiusContainer,
    borderStartStartRadius: radius.xs,
    backgroundColor: layer.well,
  },
  warning: { color: status.warningInk },
});

interface SceneProps {
  service: string;
  app: string;
  logos: ConnectorActions['connectorLogos'];
  onShowCall: () => void;
  t: BotHarnessTranslate;
}

function accountRow(account: NonNullable<ConnectorEventView['account']>): MailFactRow {
  return {
    key: 'account',
    values: [account.label, ...(account.identity === undefined ? [] : [account.identity])],
    omitted: 0,
    marked: [],
    hidden: false,
    unnamed: 0,
  };
}

function rowLabel(key: string, t: BotHarnessTranslate): string {
  switch (key) {
    case 'event':
    case 'calendar':
    case 'startDate':
    case 'endDate':
    case 'location':
    case 'recurrence':
    case 'to':
      return t(`approval.scene.field.${key}`);
    default:
      return t(`approval.action.field.${key}` as 'approval.action.field.account');
  }
}

function EventTime({
  view,
  t,
}: {
  view: ConnectorEventView;
  t: BotHarnessTranslate;
}): ReactElement | null {
  const { when, issue, raw } = view;
  if (when === undefined)
    return (
      <>
        {raw.map(({ label, value }, index) => (
          <bdi key={index} data-scene-raw="" {...stylex.props(local.when)}>
            {label === undefined ? null : (
              <bdi {...stylex.props(styles.caption)}>{`${label}: `}</bdi>
            )}
            {value}
          </bdi>
        ))}
        {issue !== undefined ? (
          <span role="note" {...stylex.props(styles.caption, local.warning)}>
            {t(`approval.scene.issue.${issue}`)}
          </span>
        ) : view.change === 'delete' ? null : (
          <span {...stylex.props(styles.caption)}>{t('approval.scene.noTime')}</span>
        )}
      </>
    );
  const until =
    when.until === undefined
      ? undefined
      : when.exclusive === true
        ? t('approval.scene.exclusive', { date: when.until })
        : when.until;
  return (
    <>
      <span data-scene-date="" {...stylex.props(local.when)}>
        {when.date}
        {when.time === undefined && until !== undefined ? ` – ${until}` : null}
      </span>
      {when.time === undefined ? null : (
        <span data-scene-time="" {...stylex.props(local.when)}>
          {until === undefined ? when.time : `${when.time} – ${until}`}
        </span>
      )}
      {when.early === true || when.none === true ? (
        <span role="note" {...stylex.props(styles.caption, local.warning)}>
          {t(when.early === true ? 'approval.scene.early' : 'approval.scene.none')}
        </span>
      ) : null}
      {when.allDay === true ? (
        <span {...stylex.props(styles.caption)}>{t('approval.scene.allDay')}</span>
      ) : null}
      {when.zone !== undefined ? (
        <bdi data-scene-zone="" {...stylex.props(styles.caption)}>
          {when.zone}
        </bdi>
      ) : when.time === undefined ? null : (
        <span data-scene-zone="" {...stylex.props(styles.caption, local.warning)}>
          {t('approval.scene.noZone')}
        </span>
      )}
      {when.local === undefined ? null : (
        <span {...stylex.props(styles.caption)}>
          {t('approval.scene.local', { time: when.local })}
        </span>
      )}
    </>
  );
}

function EventScene({
  view,
  service,
  logos,
  onShowCall,
  t,
}: SceneProps & { view: ConnectorEventView }): ReactElement {
  const { account, body, change, title, when } = view;
  const logo = <ConnectorLogo service={service} size={36} logos={logos} />;
  return (
    <section
      aria-label={t('approval.scene.event')}
      data-scene="event"
      {...stylex.props(mailStyles.mail)}
    >
      <div {...stylex.props(local.head)}>
        {when === undefined ? (
          logo
        ) : (
          <span aria-hidden="true" data-scene-day="" {...stylex.props(local.day)}>
            <span {...stylex.props(local.month)}>{when.day.month}</span>
            <span {...stylex.props(local.number)}>{when.day.day}</span>
            <span>{when.day.weekday}</span>
          </span>
        )}
        <div {...stylex.props(local.text)}>
          <h4 {...stylex.props(local.title)}>
            {title === undefined && change !== 'delete' ? (
              <span {...stylex.props(mailStyles.absent)}>{t('approval.scene.noTitle')}</span>
            ) : null}
            {title?.values.map((value, index) => (
              <bdi key={index}>
                {title.labels?.[index] === undefined ? null : (
                  <bdi {...stylex.props(styles.caption)}>{`${title.labels[index]}: `}</bdi>
                )}
                {value}
              </bdi>
            ))}
            {title?.hidden === true ? (
              <span {...stylex.props(mailStyles.absent)}>{t('approval.action.hidden')}</span>
            ) : null}
            {change === 'delete' ? (
              <span {...stylex.props(mailStyles.absent)}>{t('approval.scene.delete')}</span>
            ) : null}
          </h4>
          <EventTime view={view} t={t} />
        </div>
      </div>
      {change === 'update' ? (
        <span role="note" {...stylex.props(styles.caption, local.warning)}>
          {t('approval.scene.update')}
        </span>
      ) : null}
      <dl {...stylex.props(mailStyles.rows)}>
        {account === undefined ? null : (
          <MailFact label={t('approval.action.field.account')} row={accountRow(account)} t={t} />
        )}
        {view.rows.map((row) => (
          <MailFact key={row.key} label={rowLabel(row.key, t)} row={row} t={t} />
        ))}
      </dl>
      {body === undefined ? null : (
        <div {...stylex.props(mailStyles.region)}>
          <span {...stylex.props(styles.caption)}>{t('approval.scene.field.description')}</span>
          <MailMessage
            body={body}
            name={t('approval.scene.field.description')}
            onShowCall={onShowCall}
            t={t}
          />
        </div>
      )}
    </section>
  );
}

function ChatScene({
  view,
  service,
  app,
  logos,
  onShowCall,
  t,
}: SceneProps & { view: ConnectorChatView }): ReactElement {
  const { account, body, to } = view;
  const [value] = to.values;
  return (
    <section
      aria-label={t('approval.scene.chat')}
      data-scene="chat"
      {...stylex.props(mailStyles.mail)}
    >
      <div {...stylex.props(local.head)}>
        <ConnectorLogo service={service} size={36} logos={logos} />
        <div {...stylex.props(local.text)}>
          <span data-scene-to="" {...stylex.props(local.title)}>
            <bdi>{value}</bdi>
          </span>
          {to.marked.length === 0 ? null : (
            <span>
              <Tag tone="warning">{t('approval.action.unusual')}</Tag>
            </span>
          )}
          <span {...stylex.props(styles.caption)}>
            {t(`approval.scene.to.${view.destination}`)}
          </span>
          <span {...stylex.props(styles.caption)}>
            <bdi>{app}</bdi>
            {[account?.label, account?.identity].map((part, index) =>
              part === undefined ? null : (
                <span key={index}>
                  {' · '}
                  <bdi>{part}</bdi>
                </span>
              ),
            )}
          </span>
        </div>
      </div>
      {view.reply ? (
        <span {...stylex.props(styles.caption)}>{t('approval.scene.reply')}</span>
      ) : null}
      <div {...stylex.props(local.bubble)}>
        <MailMessage body={body} onShowCall={onShowCall} t={t} />
      </div>
      {view.rows.length === 0 ? null : (
        <dl {...stylex.props(mailStyles.rows)}>
          {view.rows.map((row) => (
            <MailFact key={row.key} label={rowLabel(row.key, t)} row={row} t={t} />
          ))}
        </dl>
      )}
    </section>
  );
}

export function ConnectorScene({
  view,
  ...rest
}: SceneProps & { view: ConnectorSceneView }): ReactElement {
  return view.kind === 'event' ? (
    <EventScene view={view} {...rest} />
  ) : (
    <ChatScene view={view} {...rest} />
  );
}

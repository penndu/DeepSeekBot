import * as stylex from '@stylexjs/stylex';
import { Fragment, useState, type ReactElement } from 'react';
import type {
  ConnectorMailBody,
  ConnectorMailPart,
} from '@botharness/host-protocol/connector-action';
import type {
  ConnectorMailRow,
  ConnectorMailView,
} from '@botharness/host-client/shared/connector-action';

import { dimension } from './ds/dimensions.stylex.js';
import { Icon } from './ds/icon.js';
import { requestCardStyles as styles } from './ds/request-card.js';
import { Tag } from './ds/tag.js';
import { accent, edge, ink, layer, radius, space, status, style, type } from './ds/tobs.stylex.js';
import type { BotHarnessTranslate } from './locale.js';
import { useMountedResource } from './mounted-resource.js';

const local = stylex.create({
  sheet: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr)',
    gap: space.x4,
    padding: space.x4,
    backgroundColor: layer.well,
    borderRadius: style.radiusContainer,
  },
  subject: {
    margin: 0,
    display: 'grid',
    gap: space.x1,
    color: ink.primary,
    fontSize: type.titleSize,
    lineHeight: type.titleLine,
    fontWeight: type.titleWeight,
    overflowWrap: 'anywhere',
  },
  absent: { color: ink.secondary, fontWeight: type.bodyWeight },
  rows: { display: 'grid', gap: space.x2, margin: 0 },
  row: { display: 'flex', flexWrap: 'wrap', columnGap: space.x3, rowGap: space.x1, minWidth: 0 },
  label: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: dimension.mailLabelWidth,
    paddingBlock: space.x1,
  },
  values: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: dimension.mailValueMinWidth,
    minWidth: 0,
    margin: 0,
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.x2,
  },
  text: { paddingBlock: space.x1 },
  chip: {
    display: 'inline-flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.x2,
    maxWidth: '100%',
    paddingBlock: space.x1,
    paddingInline: space.x3,
    borderRadius: radius.sm,
    backgroundColor: layer.raised,
    color: ink.primary,
    fontSize: type.captionSize,
    lineHeight: type.captionLine,
    overflowWrap: 'anywhere',
  },
  value: { minWidth: 0, unicodeBidi: 'isolate' },
  region: { position: 'relative', display: 'grid', gap: space.x2, minWidth: 0 },
  body: {
    maxHeight: `min(${dimension.mailBodyMaxHeight}, 50vh)`,
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    paddingInline: space.x3,
    paddingBlock: space.x3,
    borderRadius: radius.sm,
    backgroundColor: layer.raised,
    color: ink.primary,
    fontSize: type.bodySize,
    lineHeight: type.bodyLine,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    outline: { default: 'none', ':focus-visible': `${edge.focus} solid ${accent.focus}` },
    outlineOffset: edge.focusOffset,
  },
  fade: {
    maskImage: `linear-gradient(to bottom, black calc(100% - ${dimension.mailFade}), transparent)`,
  },
  more: { display: 'inline-flex', alignItems: 'center', gap: space.x2 },
  notes: { margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: space.x1 },
  warning: { color: status.warningInk },
  link: { textDecoration: 'underline' },
  target: {
    paddingInline: space.x2,
    borderRadius: radius.xs,
    backgroundColor: accent.tint,
    color: accent.ink,
    fontSize: type.captionSize,
  },
  unseen: { backgroundColor: status.warningTint },
});

const PEOPLE: ReadonlySet<string> = new Set(['to', 'cc', 'bcc', 'attendees']);

function MailValues({
  row,
  t,
}: {
  row: Pick<ConnectorMailRow, 'values' | 'labels' | 'marked'>;
  t: BotHarnessTranslate;
}): ReactElement {
  return (
    <>
      {row.values.map((value, index) => (
        <span key={index} data-mail-value="" {...stylex.props(local.chip)}>
          {row.labels?.[index] === undefined ? null : (
            <bdi {...stylex.props(styles.caption)}>{`${row.labels[index]}:`}</bdi>
          )}
          <bdi {...stylex.props(local.value)}>{value}</bdi>
          {row.marked.includes(index) ? (
            <span data-address-mark="">
              <Tag tone="warning">{t('approval.action.unusual')}</Tag>
            </span>
          ) : null}
        </span>
      ))}
    </>
  );
}

function MailFact({
  label,
  row,
  t,
}: {
  label: string;
  row: ConnectorMailRow;
  t: BotHarnessTranslate;
}): ReactElement {
  const plain = row.key !== 'from' && row.key !== 'attachments' && !PEOPLE.has(row.key);
  return (
    <div data-mail-row={row.key} {...stylex.props(local.row)}>
      <dt {...stylex.props(styles.caption, local.label)}>{label}</dt>
      <dd {...stylex.props(styles.caption, local.values)}>
        {plain ? (
          row.values.map((value, index) => (
            <bdi key={index} {...stylex.props(styles.preview)}>
              {row.labels?.[index] === undefined ? value : `${row.labels[index]}: ${value}`}
            </bdi>
          ))
        ) : (
          <MailValues row={row} t={t} />
        )}
        {row.hidden ? <span>{t('approval.action.hidden')}</span> : null}
        {row.unnamed === 0 ? null : (
          <span>{t('approval.mail.unnamed', { count: String(row.unnamed) })}</span>
        )}
        {row.omitted === 0 ? null : (
          <span>{t('approval.action.inFullCall', { count: String(row.omitted) })}</span>
        )}
      </dd>
    </div>
  );
}

function MailPart({ part, t }: { part: ConnectorMailPart; t: BotHarnessTranslate }): ReactElement {
  const { text, link, image, hidden, marked } = part;
  const shown =
    image === true ? (
      <Tag wrap>
        <span>
          {t('approval.mail.image')}
          {text === '' ? '' : ': '}
          <bdi>{text}</bdi>
        </span>
      </Tag>
    ) : text === link ? null : link === undefined ? (
      text
    ) : (
      <bdi {...stylex.props(local.link)}>{text}</bdi>
    );
  return (
    <span data-mail-hidden={hidden} {...stylex.props(hidden === true && local.unseen)}>
      {hidden === true ? (
        <>
          <Tag tone="warning">{t('approval.mail.hidden')}</Tag>{' '}
        </>
      ) : null}
      {shown}
      {link === undefined ? null : (
        <>
          {shown === null || (text === '' && image !== true) ? '' : ' '}
          <span data-mail-link="" {...stylex.props(local.target)}>
            {`${t('approval.mail.link')} `}
            <bdi>{link}</bdi>
          </span>
          {marked === true ? (
            <>
              {' '}
              <Tag tone="warning">{t('approval.action.unusual')}</Tag>
            </>
          ) : null}
        </>
      )}
    </span>
  );
}

function MailMessage({
  body,
  t,
}: {
  body: ConnectorMailBody;
  t: BotHarnessTranslate;
}): ReactElement {
  const [below, setBelow] = useState(false);
  const measure = useMountedResource<HTMLDivElement>(
    (node) => {
      const update = () => setBelow(node.scrollHeight - node.scrollTop - node.clientHeight > 1);
      update();
      node.addEventListener('scroll', update, { passive: true });
      const observer =
        typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update);
      observer?.observe(node);
      return () => {
        node.removeEventListener('scroll', update);
        observer?.disconnect();
      };
    },
    [body],
  );
  const label = t('approval.action.field.body');
  return (
    <div {...stylex.props(local.region)}>
      {body.label === undefined ? null : (
        <span {...stylex.props(styles.caption)}>
          {label} (<bdi>{body.label}</bdi>)
        </span>
      )}
      {body.html !== true && body.notes === undefined ? null : (
        <ul data-mail-notes="" {...stylex.props(styles.caption, local.notes)}>
          {body.html === true ? <li>{t('approval.mail.html')}</li> : null}
          {(body.notes ?? []).map((note) => (
            <li key={note} {...stylex.props(local.warning)}>
              {t(`approval.mail.note.${note}`)}
            </li>
          ))}
        </ul>
      )}
      <div
        ref={measure}
        role="region"
        tabIndex={0}
        dir="auto"
        aria-label={label}
        data-mail-body=""
        {...stylex.props(local.body, below && local.fade)}
      >
        {body.blank === true
          ? t('approval.action.hidden')
          : body.parts.map((part, index) => <MailPart key={index} part={part} t={t} />)}
      </div>
      {below ? (
        <span data-mail-more="" {...stylex.props(styles.caption, local.more)}>
          <Icon name="chevron-down" size={12} />
          {t('approval.mail.more')}
        </span>
      ) : null}
      {body.cut === true ? (
        <span data-mail-cut="" {...stylex.props(styles.caption, local.warning)}>
          {t('approval.mail.cut')}
        </span>
      ) : null}
    </div>
  );
}

export function ConnectorMail({
  view,
  t,
}: {
  view: ConnectorMailView;
  t: BotHarnessTranslate;
}): ReactElement {
  const { account, attachments, mail, rows, subject } = view;
  const absent = (text: string) => <span {...stylex.props(local.absent)}>{text}</span>;
  return (
    <section
      aria-label={t('approval.mail.label')}
      data-mail-sheet=""
      {...stylex.props(local.sheet)}
    >
      <h4 {...stylex.props(local.subject)}>
        {subject === undefined ? absent(t('approval.mail.noSubject')) : null}
        {subject?.values.map((value, index) => (
          <bdi key={index}>
            {subject.labels?.[index] === undefined ? null : (
              <bdi {...stylex.props(styles.caption)}>{`${subject.labels[index]}: `}</bdi>
            )}
            {value}
          </bdi>
        ))}
        {subject?.hidden === true ? absent(t('approval.action.hidden')) : null}
      </h4>
      {mail.reply === true ? (
        <span {...stylex.props(styles.caption)}>{t('approval.mail.thread')}</span>
      ) : null}
      <dl {...stylex.props(local.rows)}>
        {account === undefined ? null : (
          <div data-mail-row="account" {...stylex.props(local.row)}>
            <dt {...stylex.props(styles.caption, local.label)}>
              {t('approval.mail.field.account')}
            </dt>
            <dd {...stylex.props(styles.caption, local.values, local.text)}>
              {account.identity === undefined ? null : (
                <Fragment>
                  <bdi {...stylex.props(styles.preview)}>{account.identity}</bdi>
                  {' · '}
                </Fragment>
              )}
              <bdi>{account.label}</bdi>
            </dd>
          </div>
        )}
        {rows.map((row) => (
          <MailFact
            key={row.key}
            label={t(
              row.key === 'from' || row.key === 'attachments'
                ? `approval.mail.field.${row.key}`
                : `approval.action.field.${row.key}`,
            )}
            row={row}
            t={t}
          />
        ))}
        {view.addressed ? null : (
          <div data-mail-row="none" {...stylex.props(local.row)}>
            <dt {...stylex.props(styles.caption, local.label)}>{t('approval.action.field.to')}</dt>
            <dd {...stylex.props(styles.caption, local.values)}>
              {t('approval.mail.noRecipient')}
            </dd>
          </div>
        )}
      </dl>
      {mail.bodies.length === 0 ? (
        <span {...stylex.props(styles.caption)}>{t('approval.mail.noBody')}</span>
      ) : (
        mail.bodies.map((body, index) => <MailMessage key={index} body={body} t={t} />)
      )}
      {attachments === undefined ? null : (
        <dl {...stylex.props(local.rows)}>
          <MailFact label={t('approval.mail.field.attachments')} row={attachments} t={t} />
        </dl>
      )}
    </section>
  );
}

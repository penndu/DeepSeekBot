import * as stylex from '@stylexjs/stylex';
import { useId, useMemo, useState, type MouseEvent, type ReactElement } from 'react';
import type {
  ConnectorMailBody,
  ConnectorMailPart,
} from '@botharness/host-protocol/connector-action';
import type {
  ConnectorMailRow,
  ConnectorMailView,
} from '@botharness/host-client/shared/connector-action';
import {
  connectorMailPreview,
  connectorMailWarnings,
  type ConnectorMailWarnings,
} from '@botharness/host-client/shared/connector-mail';

import { Button } from './ds/button.js';
import { dimension } from './ds/dimensions.stylex.js';
import { Icon } from './ds/icon.js';
import { requestCardStyles as styles } from './ds/request-card.js';
import { Tag } from './ds/tag.js';
import {
  accent,
  edge,
  ink,
  layer,
  line,
  radius,
  space,
  status,
  style,
  type,
} from './ds/tobs.stylex.js';
import type { BotHarnessTranslate } from './locale.js';

export const mailStyles = stylex.create({
  mail: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: space.x4 },
  subject: {
    margin: 0,
    display: 'grid',
    gap: space.x1,
    color: ink.primary,
    fontSize: type.headingSize,
    lineHeight: type.headingLine,
    fontWeight: type.headingWeight,
    overflowWrap: 'anywhere',
  },
  absent: { color: ink.secondary, fontWeight: type.bodyWeight },
  sender: {
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0, 1fr)',
    alignItems: 'center',
    columnGap: space.x4,
    margin: 0,
  },
  avatar: {
    display: 'grid',
    placeItems: 'center',
    width: dimension.mailAvatar,
    height: dimension.mailAvatar,
    borderRadius: radius.full,
    backgroundColor: layer.well,
    color: ink.primary,
    fontSize: type.titleSize,
    fontWeight: type.labelWeight,
  },
  identity: { display: 'grid', minWidth: 0, margin: 0, overflowWrap: 'anywhere' },
  name: {
    color: ink.primary,
    fontSize: type.bodySize,
    lineHeight: type.bodyLine,
    fontWeight: type.labelWeight,
  },
  divider: { height: edge.hairline, backgroundColor: line.divider },
  rows: { display: 'grid', gap: space.x3, margin: 0 },
  row: { display: 'flex', flexWrap: 'wrap', columnGap: space.x4, rowGap: space.x1, minWidth: 0 },
  label: { flexGrow: 0, flexShrink: 0, flexBasis: dimension.mailLabelWidth },
  values: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: dimension.mailValueMinWidth,
    minWidth: 0,
    margin: 0,
    display: 'grid',
    justifyItems: 'start',
    gap: space.x1,
  },
  files: { display: 'flex', flexWrap: 'wrap', gap: space.x2 },
  value: { color: ink.primary, overflowWrap: 'anywhere', unicodeBidi: 'isolate' },
  toggle: {
    justifySelf: 'start',
    minHeight: style.controlHeight,
    color: accent.ink,
    fontWeight: type.labelWeight,
  },
  region: { display: 'grid', gap: space.x3, minWidth: 0 },
  body: {
    color: ink.primary,
    fontSize: type.bodySize,
    lineHeight: type.bodyLine,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
  },
  fade: {
    maskImage: `linear-gradient(to bottom, black calc(100% - ${dimension.mailFade}), transparent)`,
  },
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
  together: { whiteSpace: 'nowrap' },
});

function MailToggle({
  open,
  controls,
  onToggle,
  t,
}: {
  open: boolean;
  controls: string;
  onToggle: () => void;
  t: BotHarnessTranslate;
}): ReactElement {
  return (
    <Button
      type="button"
      variant="text"
      xstyle={mailStyles.toggle}
      aria-expanded={open}
      aria-controls={controls}
      onClick={(event: MouseEvent<HTMLButtonElement>) => {
        onToggle();
        const button = event.currentTarget;
        if (open) window.requestAnimationFrame(() => button.scrollIntoView({ block: 'nearest' }));
      }}
    >
      {t(open ? 'approval.mail.collapse' : 'approval.mail.expand')}
      <Icon name={open ? 'chevron-up' : 'chevron-down'} size={12} />
    </Button>
  );
}

function MailValue({
  row,
  index,
  t,
}: {
  row: MailFactRow;
  index: number;
  t: BotHarnessTranslate;
}): ReactElement {
  const label = row.labels?.[index];
  const text = (
    <>
      {label === undefined ? null : <bdi {...stylex.props(styles.caption)}>{`${label}: `}</bdi>}
      <bdi {...stylex.props(mailStyles.value)}>{row.values[index]}</bdi>
    </>
  );
  return (
    <span data-mail-value="">
      {row.key === 'attachments' ? <Tag wrap>{text}</Tag> : text}
      {row.marked.includes(index) ? (
        <span data-address-mark="">
          {' '}
          <Tag tone="warning">{t('approval.action.unusual')}</Tag>
        </span>
      ) : null}
    </span>
  );
}

export type MailFactRow = Omit<ConnectorMailRow, 'key'> & { key: string };

export function MailFact({
  label,
  row,
  t,
}: {
  label: string;
  row: MailFactRow;
  t: BotHarnessTranslate;
}): ReactElement {
  return (
    <div data-mail-row={row.key} {...stylex.props(mailStyles.row)}>
      <dt {...stylex.props(styles.caption, mailStyles.label)}>{label}</dt>
      <dd
        {...stylex.props(
          styles.caption,
          mailStyles.values,
          row.key === 'attachments' && mailStyles.files,
        )}
      >
        {row.values.map((_value, index) => (
          <MailValue key={index} row={row} index={index} t={t} />
        ))}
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

function MailTarget({ link, t }: { link: string; t: BotHarnessTranslate }): ReactElement {
  return (
    <span
      data-mail-link=""
      role="group"
      aria-label={t('approval.mail.a11y.link')}
      {...stylex.props(mailStyles.target)}
    >
      <span {...stylex.props(mailStyles.together)}>{t('approval.mail.link')}</span>{' '}
      <bdi>{link}</bdi>
    </span>
  );
}

function MailNotes({
  body,
  warnings,
  onShowCall,
  t,
}: {
  body: ConnectorMailBody;
  warnings: ConnectorMailWarnings;
  onShowCall: () => void;
  t: BotHarnessTranslate;
}): ReactElement | null {
  const notes = [
    ...(body.html === true ? [t('approval.mail.html')] : []),
    ...(body.source === undefined ? [] : [t(`approval.mail.source.${body.source}`)]),
    ...(body.also === undefined
      ? []
      : [
          t('approval.mail.also', {
            items: body.also
              .map(({ kind, count }) => t(`approval.mail.also.${kind}`, { count: String(count) }))
              .join(t('approval.preview.join')),
          }),
        ]),
  ];
  const links = [
    ...(warnings.misleading ? [t('approval.mail.misleading')] : []),
    ...(warnings.unusual ? [t('approval.mail.unusual')] : []),
  ];
  if (notes.length === 0 && links.length === 0) return null;
  return (
    <ul data-mail-notes="" {...stylex.props(styles.caption, mailStyles.notes)}>
      {notes.map((note) => (
        <li key={note}>{note}</li>
      ))}
      {notes.length === 0 ? null : (
        <li>
          <Button type="button" variant="text" xstyle={mailStyles.toggle} onClick={onShowCall}>
            {t('approval.action.viewCall')}
          </Button>
        </li>
      )}
      {links.map((note) => (
        <li key={note} {...stylex.props(mailStyles.warning)}>
          {note}
        </li>
      ))}
      {warnings.links.map(({ text, link, unusual }, index) => (
        <li key={index} data-mail-flagged="">
          {text === '' ? null : <bdi {...stylex.props(mailStyles.link)}>{text}</bdi>}{' '}
          <MailTarget link={link} t={t} />
          {unusual ? (
            <>
              {' '}
              <Tag tone="warning">{t('approval.action.unusual')}</Tag>
            </>
          ) : null}
        </li>
      ))}
      {warnings.more === 0 ? null : (
        <li>{t('approval.mail.moreLinks', { count: String(warnings.more) })}</li>
      )}
    </ul>
  );
}

function MailPart({ part, t }: { part: ConnectorMailPart; t: BotHarnessTranslate }): ReactElement {
  const { text, link, image, control, marked } = part;
  const chip = image === true ? 'image' : control === true ? 'control' : undefined;
  const shown =
    chip !== undefined ? (
      <Tag wrap role="group" aria-label={t(`approval.mail.a11y.${chip}`)}>
        <span>
          {t(`approval.mail.${chip}`)}
          {text === '' ? '' : ': '}
          <bdi>{text}</bdi>
        </span>
      </Tag>
    ) : text === link ? null : link === undefined ? (
      text
    ) : (
      <bdi {...stylex.props(mailStyles.link)}>{text}</bdi>
    );
  if (link === undefined) return <span>{shown}</span>;
  return (
    <span>
      {shown}
      {shown === null || (text === '' && chip === undefined) ? '' : ' '}
      <MailTarget link={link} t={t} />
      {marked === true ? (
        <>
          {' '}
          <Tag tone="warning">{t('approval.action.unusual')}</Tag>
        </>
      ) : null}
    </span>
  );
}

export function MailMessage({
  body,
  name,
  onShowCall,
  t,
}: {
  body: ConnectorMailBody;
  name?: string;
  onShowCall: () => void;
  t: BotHarnessTranslate;
}): ReactElement {
  const id = useId();
  const [open, setOpen] = useState(false);
  const preview = useMemo(() => connectorMailPreview(body), [body]);
  const warnings = useMemo(() => connectorMailWarnings(body), [body]);
  const folded = preview !== undefined && !open;
  const label = name ?? t('approval.action.field.body');
  return (
    <div {...stylex.props(mailStyles.region)}>
      {body.label === undefined ? null : (
        <span {...stylex.props(styles.caption)}>
          {label} (<bdi>{body.label}</bdi>)
        </span>
      )}
      <MailNotes body={body} warnings={warnings} onShowCall={onShowCall} t={t} />
      <div
        id={id}
        role="group"
        dir="auto"
        aria-label={label}
        data-mail-body={folded ? 'collapsed' : 'whole'}
        {...stylex.props(mailStyles.body, folded && mailStyles.fade)}
      >
        {body.blank === true
          ? t('approval.action.hidden')
          : (folded ? preview : body.parts).map((part, index) => (
              <MailPart key={index} part={part} t={t} />
            ))}
        {folded ? '…' : ''}
      </div>
      {body.cut === true ? (
        <span data-mail-cut="" {...stylex.props(styles.caption, mailStyles.warning)}>
          {`${t('approval.mail.cut')} `}
          <Button type="button" variant="text" xstyle={mailStyles.toggle} onClick={onShowCall}>
            {t('approval.action.viewCall')}
          </Button>
        </span>
      ) : null}
      {preview === undefined ? null : (
        <MailToggle open={open} controls={id} onToggle={() => setOpen(!open)} t={t} />
      )}
    </div>
  );
}

export function ConnectorMail({
  view,
  onShowCall,
  t,
}: {
  view: ConnectorMailView;
  onShowCall: () => void;
  t: BotHarnessTranslate;
}): ReactElement {
  const { account, attachments, mail, rows, subject } = view;
  const absent = (text: string) => <span {...stylex.props(mailStyles.absent)}>{text}</span>;
  const divider = <div aria-hidden="true" {...stylex.props(mailStyles.divider)} />;
  return (
    <section aria-label={t('approval.mail.label')} data-mail="" {...stylex.props(mailStyles.mail)}>
      <h4 {...stylex.props(mailStyles.subject)}>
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
      {account === undefined ? null : (
        <div data-mail-row="account" {...stylex.props(mailStyles.sender)}>
          <span aria-hidden="true" {...stylex.props(mailStyles.avatar)}>
            {[...account.label][0]?.toUpperCase()}
          </span>
          <span {...stylex.props(mailStyles.identity)}>
            <bdi {...stylex.props(mailStyles.name)}>{account.label}</bdi>
            <span {...stylex.props(styles.caption)}>
              {t('approval.mail.field.account')}
              {account.identity === undefined ? null : (
                <>
                  {' · '}
                  <bdi>{account.identity}</bdi>
                </>
              )}
            </span>
          </span>
        </div>
      )}
      {divider}
      <dl {...stylex.props(mailStyles.rows)}>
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
          <div data-mail-row="none" {...stylex.props(mailStyles.row)}>
            <dt {...stylex.props(styles.caption, mailStyles.label)}>
              {t('approval.action.field.to')}
            </dt>
            <dd {...stylex.props(styles.caption, mailStyles.values)}>
              {t('approval.mail.noRecipient')}
            </dd>
          </div>
        )}
      </dl>
      {divider}
      {mail.bodies.length === 0 ? (
        <span {...stylex.props(styles.caption)}>{t('approval.mail.noBody')}</span>
      ) : (
        mail.bodies.map((body, index) => (
          <MailMessage key={index} body={body} onShowCall={onShowCall} t={t} />
        ))
      )}
      {attachments === undefined ? null : (
        <>
          {divider}
          <dl {...stylex.props(mailStyles.rows)}>
            <MailFact label={t('approval.mail.field.attachments')} row={attachments} t={t} />
          </dl>
        </>
      )}
    </section>
  );
}

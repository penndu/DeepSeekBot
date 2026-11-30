import * as stylex from '@stylexjs/stylex';
import { useId, useState, type MouseEvent, type ReactElement } from 'react';
import type {
  ConnectorMailBody,
  ConnectorMailPart,
} from '@botharness/host-protocol/connector-action';
import type {
  ConnectorMailRow,
  ConnectorMailView,
} from '@botharness/host-client/shared/connector-action';
import {
  connectorMailLinks,
  connectorMailPreview,
  connectorMailShown,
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

const local = stylex.create({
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
  region: { display: 'grid', gap: space.x2, minWidth: 0 },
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
  unseen: { backgroundColor: status.warningTint },
});

function MailToggle({
  open,
  controls,
  closed,
  onToggle,
  t,
}: {
  open: boolean;
  controls: string;
  closed: string;
  onToggle: () => void;
  t: BotHarnessTranslate;
}): ReactElement {
  return (
    <Button
      type="button"
      variant="text"
      xstyle={local.toggle}
      aria-expanded={open}
      aria-controls={controls}
      onClick={(event: MouseEvent<HTMLButtonElement>) => {
        onToggle();
        const button = event.currentTarget;
        if (open) window.requestAnimationFrame(() => button.scrollIntoView({ block: 'nearest' }));
      }}
    >
      {open ? t('approval.mail.collapse') : closed}
      <Icon name={open ? 'chevron-up' : 'chevron-down'} size={12} />
    </Button>
  );
}

function MailValue({
  row,
  index,
  t,
}: {
  row: ConnectorMailRow;
  index: number;
  t: BotHarnessTranslate;
}): ReactElement {
  const label = row.labels?.[index];
  const text = (
    <>
      {label === undefined ? null : <bdi {...stylex.props(styles.caption)}>{`${label}: `}</bdi>}
      <bdi {...stylex.props(local.value)}>{row.values[index]}</bdi>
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

function MailFact({
  label,
  row,
  t,
}: {
  label: string;
  row: ConnectorMailRow;
  t: BotHarnessTranslate;
}): ReactElement {
  const id = useId();
  const [open, setOpen] = useState(false);
  const few = connectorMailShown(row);
  const shown = few === undefined || open ? row.values.map((_value, index) => index) : few;
  return (
    <div data-mail-row={row.key} {...stylex.props(local.row)}>
      <dt {...stylex.props(styles.caption, local.label)}>{label}</dt>
      <dd
        id={id}
        {...stylex.props(styles.caption, local.values, row.key === 'attachments' && local.files)}
      >
        {shown.map((index) => (
          <MailValue key={index} row={row} index={index} t={t} />
        ))}
        {row.hidden ? <span>{t('approval.action.hidden')}</span> : null}
        {row.unnamed === 0 ? null : (
          <span>{t('approval.mail.unnamed', { count: String(row.unnamed) })}</span>
        )}
        {row.omitted === 0 ? null : (
          <span>{t('approval.action.inFullCall', { count: String(row.omitted) })}</span>
        )}
        {few === undefined ? null : (
          <MailToggle
            open={open}
            controls={id}
            closed={t('approval.mail.showAll', { count: String(row.values.length) })}
            onToggle={() => setOpen(!open)}
            t={t}
          />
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
            <span {...stylex.props(local.together)}>{t('approval.mail.link')}</span>{' '}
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
  onShowCall,
  t,
}: {
  body: ConnectorMailBody;
  onShowCall: () => void;
  t: BotHarnessTranslate;
}): ReactElement {
  const id = useId();
  const [open, setOpen] = useState(false);
  const preview = connectorMailPreview(body);
  const folded = preview !== undefined && !open;
  const links = connectorMailLinks(body);
  const label = t('approval.action.field.body');
  const warnings = [
    ...(body.notes ?? []),
    ...(links.misleading ? (['misleading'] as const) : []),
    ...(links.unusual ? (['unusual'] as const) : []),
  ];
  return (
    <div {...stylex.props(local.region)}>
      {body.label === undefined ? null : (
        <span {...stylex.props(styles.caption)}>
          {label} (<bdi>{body.label}</bdi>)
        </span>
      )}
      {body.html !== true && warnings.length === 0 ? null : (
        <ul data-mail-notes="" {...stylex.props(styles.caption, local.notes)}>
          {body.html === true ? <li>{t('approval.mail.html')}</li> : null}
          {warnings.map((note) => (
            <li key={note} {...stylex.props(local.warning)}>
              {t(`approval.mail.note.${note}`)}
            </li>
          ))}
        </ul>
      )}
      <div
        id={id}
        role="group"
        dir="auto"
        aria-label={label}
        data-mail-body={folded ? 'collapsed' : 'whole'}
        {...stylex.props(local.body, folded && local.fade)}
      >
        {body.blank === true
          ? t('approval.action.hidden')
          : (folded ? preview : body.parts).map((part, index) => (
              <MailPart key={index} part={part} t={t} />
            ))}
        {folded ? '…' : ''}
      </div>
      {body.cut === true && !folded ? (
        <span data-mail-cut="" {...stylex.props(styles.caption, local.warning)}>
          {`${t('approval.mail.cut')} `}
          <Button type="button" variant="text" xstyle={local.toggle} onClick={onShowCall}>
            {t('approval.action.viewCall')}
          </Button>
        </span>
      ) : null}
      {preview === undefined ? null : (
        <MailToggle
          open={open}
          controls={id}
          closed={t('approval.mail.expand')}
          onToggle={() => setOpen(!open)}
          t={t}
        />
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
  const absent = (text: string) => <span {...stylex.props(local.absent)}>{text}</span>;
  const divider = <div aria-hidden="true" {...stylex.props(local.divider)} />;
  return (
    <section aria-label={t('approval.mail.label')} data-mail="" {...stylex.props(local.mail)}>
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
      {account === undefined ? null : (
        <div data-mail-row="account" {...stylex.props(local.sender)}>
          <span aria-hidden="true" {...stylex.props(local.avatar)}>
            {[...account.label][0]?.toUpperCase()}
          </span>
          <span {...stylex.props(local.identity)}>
            <bdi {...stylex.props(local.name)}>{account.label}</bdi>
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
      <dl {...stylex.props(local.rows)}>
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
      {divider}
      {mail.bodies.length === 0 ? (
        <span {...stylex.props(styles.caption)}>{t('approval.mail.noBody')}</span>
      ) : (
        mail.bodies.map((body, index) => (
          <MailMessage key={index} body={body} onShowCall={onShowCall} t={t} />
        ))
      )}
      {attachments === undefined ? null : (
        <dl {...stylex.props(local.rows)}>
          <MailFact label={t('approval.mail.field.attachments')} row={attachments} t={t} />
        </dl>
      )}
      {divider}
    </section>
  );
}

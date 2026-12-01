import type {
  ConnectorAction,
  ConnectorActionSummary,
  ConnectorMail,
  ConnectorMailBody,
  ConnectorMailList,
} from '@botharness/host-protocol/connector-action';

import { reviewerMailSelectors } from './reviewer-mail-input.js';

const REPLACED = '�';

const whole = (texts: readonly string[]): boolean =>
  texts.every((text) => !text.includes(REPLACED));

function wholeList(list: ConnectorMailList): boolean {
  return (
    list.values.length > 0 &&
    (list.omitted ?? 0) === 0 &&
    list.truncated !== true &&
    (list.marked ?? []).length === 0 &&
    (list.unnamed ?? 0) === 0 &&
    whole(list.values)
  );
}

function wholeBody(body: ConnectorMailBody): boolean {
  return (
    body.cut !== true &&
    body.altered !== true &&
    body.blank !== true &&
    body.html !== true &&
    body.source === undefined &&
    body.also === undefined &&
    body.parts.length > 0 &&
    body.parts.every(
      ({ text, link, image, control, marked }) =>
        link === undefined &&
        image !== true &&
        control !== true &&
        marked !== true &&
        whole([text]),
    )
  );
}

function onlySelectors(
  { other, otherKeys, otherMore }: ConnectorMail,
  selectors: ReadonlySet<string>,
): boolean {
  if (other === 0) return otherKeys === undefined;
  return (
    otherKeys !== undefined &&
    (otherMore ?? 0) === 0 &&
    otherKeys.every((name) => selectors.has(name))
  );
}

function wholeMail(action: ConnectorAction, selectors: ReadonlySet<string>): boolean {
  const { fields, mail } = action;
  if (mail === undefined || action.incomplete === true || action.accountUnclear === true)
    return false;
  const bodies = fields.filter(({ key }) => key === 'body').flatMap(({ values }) => values);
  return (
    mail.reply !== true &&
    mail.attachments === undefined &&
    onlySelectors(mail, selectors) &&
    (mail.from === undefined || wholeList(mail.from)) &&
    mail.bodies.length > 0 &&
    mail.bodies.length === bodies.length &&
    mail.bodies.every(wholeBody) &&
    fields.every(
      ({ key, values, omitted, truncated, hidden, marked }) =>
        (omitted ?? 0) === 0 &&
        hidden !== true &&
        (marked ?? []).length === 0 &&
        (key === 'body' || (truncated !== true && whole(values))),
    )
  );
}

export function shortenedMail(summary: ConnectorActionSummary): boolean {
  return summary.actions.some(({ fields }) =>
    fields.some(({ key, truncated }) => key === 'body' && truncated === true),
  );
}

export function reviewerSeesMail(
  toolName: string,
  input: string,
  summary: ConnectorActionSummary,
): boolean {
  const selectors = reviewerMailSelectors(toolName, input, summary.actions.length);
  return (
    selectors !== undefined &&
    summary.unavailable !== true &&
    summary.omitted === 0 &&
    (summary.other ?? 0) === 0 &&
    summary.actions.length > 0 &&
    summary.actions.every((action) => wholeMail(action, selectors))
  );
}

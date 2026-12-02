import type {
  ConnectorAction,
  ConnectorActionSummary,
} from '@botharness/host-protocol/connector-action';
import {
  connectorRuleAccount,
  type ConnectorRuleName,
} from '@botharness/host-protocol/connector-rule';
import {
  connectorActionCount,
  connectorActionOthers,
  connectorActionRows,
  connectorActionShortened,
  connectorActionUnread,
  connectorMailView,
  connectorSceneUsed,
  type ConnectorMailView,
} from '@botharness/host-client/shared/connector-action';
import { connectorActionName } from '@botharness/host-client/shared/connector-action-names';
import {
  connectorSceneView,
  type ConnectorSceneView,
} from '@botharness/host-client/shared/connector-scene';

import { locale, t } from '../strings';

const ACTIONS_SHOWN = 3;

export interface ConnectorActionLine {
  key: string;
  label?: string;
  value: string;
  service?: string;
  mail?: ConnectorMailView;
  scene?: { view: ConnectorSceneView; service: string; app: string };
}

function actionTitle(action: ConnectorAction): string {
  return action.verb === undefined && connectorSceneUsed(action)?.kind === 'chat'
    ? `${action.app} · ${t.scene.sendMessage}`
    : connectorRuleTitle({ ...action, account: '' });
}

export function connectorRuleTitle(rule: ConnectorRuleName): string {
  return `${rule.app} · ${
    rule.verb === undefined ? connectorActionName(rule.action, locale) : t.action.verb[rule.verb]
  }`;
}

export function connectorRuleText(rule: ConnectorRuleName): string {
  return `${connectorRuleTitle(rule)} · ${connectorRuleAccount(rule)}`;
}

function othersText(source: ConnectorAction | ConnectorActionSummary): string {
  const { names, more } = connectorActionOthers(source);
  return [
    ...(names.length === 0 ? [] : [names.join(', ')]),
    ...(more === 0 ? [] : [`+${more}`]),
  ].join(' ');
}

export function connectorActionSentence(summary: ConnectorActionSummary): string {
  if (summary.unavailable === true) return t.action.useApp;
  const count = connectorActionCount(summary);
  const only = summary.actions[0];
  return count === 1 && only !== undefined ? actionTitle(only) : t.action.several(count);
}

function actionLines(action: ConnectorAction, index: number): ConnectorActionLine[] {
  const mail = connectorMailView(action, locale);
  if (mail !== undefined) return [{ key: `${index}-mail`, value: '', mail }];
  const scene = connectorSceneView(action, locale);
  if (scene !== undefined)
    return [
      {
        key: `${index}-scene`,
        value: '',
        scene: { view: scene, service: action.service, app: action.app },
      },
    ];
  return connectorActionRows(action, locale).map((row) => ({
    key: `${index}-${row.key}`,
    label: t.action.field[row.key],
    value: [
      ...row.values.map((value, at) => {
        const label = row.labels?.[at];
        const shown = label === undefined ? value : `${label}: ${value}`;
        return row.marked.includes(at) ? `${shown} (${t.action.unusual})` : shown;
      }),
      ...(row.hidden ? [t.action.hidden] : []),
      ...(row.omitted === 0 ? [] : [t.action.inFullCall(row.omitted)]),
    ].join('\n'),
  }));
}

export function connectorActionMail(summary: ConnectorActionSummary): boolean {
  return summary.actions.some(
    (action) =>
      connectorMailView(action, locale) !== undefined || connectorSceneUsed(action) !== undefined,
  );
}

export function connectorActionFolded(summary: ConnectorActionSummary): boolean {
  return summary.actions.length > ACTIONS_SHOWN;
}

export type ConnectorActionPart = 'card' | 'folded' | 'all';

export function connectorActionLines(
  summary: ConnectorActionSummary,
  part: ConnectorActionPart,
): ConnectorActionLine[] {
  const from = part === 'folded' ? ACTIONS_SHOWN : 0;
  const actions =
    part === 'card' ? summary.actions.slice(0, ACTIONS_SHOWN) : summary.actions.slice(from);
  const titled = connectorActionCount(summary) > 1;
  const lines = actions.flatMap((action, at): ConnectorActionLine[] => {
    const index = from + at;
    return [
      ...(titled
        ? [{ key: `${index}-title`, value: actionTitle(action), service: action.service }]
        : []),
      ...(action.accountUnclear === true
        ? [{ key: `${index}-account-unclear`, value: t.action.accountUnclear }]
        : []),
      ...actionLines(action, index),
      ...(othersText(action) === ''
        ? []
        : [{ key: `${index}-other`, value: t.action.other(othersText(action)) }]),
    ];
  });
  if (part === 'folded') return lines;
  const folded = summary.actions.length - actions.length;
  const other = othersText(summary);
  return [
    ...lines,
    ...(folded === 0 ? [] : [{ key: 'folded', value: t.action.moreInDetails(folded) }]),
    ...(summary.omitted === 0
      ? []
      : [{ key: 'omitted', value: t.action.inFullCall(summary.omitted) }]),
    ...(other === '' ? [] : [{ key: 'other', value: t.action.otherBatch(other) }]),
    ...(summary.metadata === undefined
      ? []
      : [{ key: 'settings', value: t.action.settings(summary.metadata.join(', ')) }]),
    ...(connectorActionUnread(summary) ? [{ key: 'unread', value: t.action.unread }] : []),
    ...(connectorActionShortened(summary) ? [{ key: 'shortened', value: t.action.shortened }] : []),
  ];
}

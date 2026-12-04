import type {
  ConnectorAction,
  ConnectorMailBody,
} from '@botharness/host-protocol/connector-action';
import type {
  ConnectorScene,
  ConnectorSceneFactKey,
} from '@botharness/host-protocol/connector-scene';

import {
  connectorActionRows,
  connectorSceneUsed,
  type ConnectorActionRow,
} from './connector-action';
import { connectorWhen, type ConnectorWhen } from './connector-when';

export interface ConnectorSceneRow extends Omit<ConnectorActionRow, 'key'> {
  key: ConnectorActionRow['key'] | ConnectorSceneFactKey;
  unnamed: number;
}

interface ConnectorSceneAccount {
  label: string;
  identity?: string;
}

export interface ConnectorEventView extends ConnectorWhen {
  kind: 'event';
  change: 'create' | 'update' | 'delete';
  title?: ConnectorActionRow;
  account?: ConnectorSceneAccount;
  rows: ConnectorSceneRow[];
  body?: ConnectorMailBody;
}

export interface ConnectorChatView {
  kind: 'chat';
  to: ConnectorSceneRow;
  destination: 'id' | 'name';
  reply: boolean;
  rows: ConnectorSceneRow[];
  account?: ConnectorSceneAccount;
  body: ConnectorMailBody;
}

export type ConnectorSceneView = ConnectorEventView | ConnectorChatView;

const CHANGES = {
  'create-event': 'create',
  'update-event': 'update',
  'delete-event': 'delete',
} as const;

function accountOf(action: ConnectorAction, scene: ConnectorScene) {
  const label = action.fields.find(({ key }) => key === 'account')?.values.join(', ');
  if (label === undefined) return {};
  const { identity } = scene;
  return {
    account: { label, ...(identity === undefined || identity === label ? {} : { identity }) },
  };
}

function factRow(fact: ConnectorScene['facts'][number]): ConnectorSceneRow {
  return {
    key: fact.key,
    values: fact.values,
    omitted: fact.omitted ?? 0,
    marked: fact.marked ?? [],
    hidden: false,
    unnamed: fact.unnamed ?? 0,
  };
}

const MARKUP =
  /(^|[\s([{"'“‘*_~])(\*\*|__|~~|\*|_|~)(?=[^\s*_~])([^\n]*?[^\s*_~])\2(?=$|[\s)\]}"'”’.,!?;:，。！？；：、*_~])/gu;

export function plainChatText(text: string): string {
  let plain = text;
  for (let pass = 0; pass < 3; pass++) {
    const next = plain.replace(MARKUP, '$1$3');
    if (next === plain) break;
    plain = next;
  }
  return plain;
}

function plainBody(body: ConnectorMailBody): ConnectorMailBody {
  return {
    ...body,
    parts: body.parts.map((part) =>
      part.link === undefined && part.image !== true && part.control !== true
        ? { ...part, text: plainChatText(part.text) }
        : part,
    ),
  };
}

export function connectorSceneView(
  action: ConnectorAction,
  locale: string | undefined,
): ConnectorSceneView | undefined {
  const { verb } = action;
  const scene = connectorSceneUsed(action);
  if (scene === undefined) return undefined;
  const rows = connectorActionRows(action, locale);
  const [body] = scene.bodies;
  if (scene.kind === 'chat') {
    const to = scene.facts.find(({ key }) => key === 'to');
    if (to === undefined || body === undefined || scene.destination === undefined) return undefined;
    return {
      kind: 'chat',
      to: factRow(to),
      destination: scene.destination,
      reply: scene.reply === true,
      rows: rows.filter(({ key }) => key !== 'account').map((row) => ({ ...row, unnamed: 0 })),
      ...accountOf(action, scene),
      body: plainBody(body),
    };
  }
  const change =
    verb === 'create-event' || verb === 'update-event' || verb === 'delete-event'
      ? CHANGES[verb]
      : undefined;
  if (change === undefined) return undefined;
  const title = rows.find(({ key }) => key === 'title');
  const when = connectorWhen(action, locale);
  const placed = when.when !== undefined;
  return {
    kind: 'event',
    change,
    ...when,
    ...(title === undefined ? {} : { title }),
    ...accountOf(action, scene),
    rows: [
      ...rows
        .filter(
          ({ key }) =>
            key !== 'account' &&
            key !== 'title' &&
            !(placed && key === 'timezone') &&
            key !== 'time',
        )
        .map((row) => ({ ...row, unnamed: 0 })),
      ...scene.facts.filter(({ key }) => key !== 'startDate' && key !== 'endDate').map(factRow),
    ],
    ...(body === undefined ? {} : { body }),
  };
}

import { connectorOriginLabel } from '@botharness/host-protocol/connector-request-origin';
import { visibleInput } from './connector-action';

export interface ConnectorRequestView {
  service: string;
  name: string;
  access: 'read' | 'write';
  accessBySignIn?: true;
  reason: string;
  account?: { accountId: string; label: string; identity?: string; holder: 'shared' | 'bot' };
}

export type ConnectorRequestChoice = 'persistent' | 'once' | 'deny';

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

export function parseConnectorRequest(value: unknown): ConnectorRequestView | undefined {
  const source = record(value);
  if (
    source === undefined ||
    typeof source['service'] !== 'string' ||
    typeof source['name'] !== 'string' ||
    typeof source['reason'] !== 'string' ||
    (source['access'] !== 'read' && source['access'] !== 'write')
  )
    return undefined;
  const account = record(source['account']);
  const holder = account?.['holder'];
  const parsedAccount: ConnectorRequestView['account'] =
    account !== undefined &&
    typeof account['accountId'] === 'string' &&
    typeof account['label'] === 'string' &&
    (holder === 'shared' || holder === 'bot')
      ? {
          accountId: account['accountId'],
          label: account['label'],
          ...(typeof account['identity'] === 'string' ? { identity: account['identity'] } : {}),
          holder,
        }
      : undefined;
  return {
    service: source['service'],
    name: source['name'],
    access: source['access'],
    ...(source['accessBySignIn'] === true ? { accessBySignIn: true } : {}),
    reason: source['reason'],
    ...(parsedAccount === undefined ? {} : { account: parsedAccount }),
  };
}

export function connectorRequestView(request: {
  toolName: string;
  input: string;
  connectorRequest?: ConnectorRequestView | undefined;
}): ConnectorRequestView | undefined {
  if (request.toolName !== 'connector_request') return undefined;
  if (request.connectorRequest !== undefined) return request.connectorRequest;
  let args: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(request.input);
    args = record(parsed) ?? {};
  } catch {
    return undefined;
  }
  const service = typeof args['service'] === 'string' ? args['service'] : '';
  const accountId = typeof args['account_id'] === 'string' ? args['account_id'] : undefined;
  return {
    service,
    name: service,
    access: args['access'] === 'write' ? 'write' : 'read',
    reason: typeof args['reason'] === 'string' ? args['reason'] : '',
    ...(accountId === undefined ? {} : { account: { accountId, label: '', holder: 'shared' } }),
  };
}

export function connectorRequestLogo(request: {
  connectorRequest?: ConnectorRequestView | undefined;
}): string | undefined {
  const asked = request.connectorRequest;
  if (asked === undefined || asked.service === '') return undefined;
  return asked.account === undefined && asked.name === asked.service ? undefined : asked.service;
}

const BOT_NAME_LIMIT = 64;

export function connectorRequestBotName(name: string | undefined): string | undefined {
  const label = connectorOriginLabel(name);
  if (label === undefined) return undefined;
  const shown = [...visibleInput(label)];
  return shown.length <= BOT_NAME_LIMIT
    ? shown.join('')
    : `${shown.slice(0, BOT_NAME_LIMIT).join('').trimEnd()}…`;
}

export function connectorRequestAccess(
  request: ConnectorRequestView,
  found?: { provider: string; access?: 'read' | 'write' | undefined } | undefined,
): 'read' | 'write' | undefined {
  if (request.accessBySignIn === true) return undefined;
  if (!request.service.startsWith('mcp_') && found?.provider !== 'mcp') return request.access;
  const signedIn = request.account === undefined ? found?.access : request.access;
  return signedIn === 'write' ? 'write' : undefined;
}

export function connectorRequestText(text: string): string {
  return visibleInput(text.replace(/\s+/gu, ' ').trim());
}

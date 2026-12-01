import { afterEach, expect, it } from 'vitest';

import {
  connectorRequestAccess,
  parseConnectorRequest,
} from '@botharness/host-client/shared/connector-request';
import { connectorFixture } from './connector-approval-fixtures.js';

const open: Array<{ close(): Promise<void> }> = [];
afterEach(async () => {
  for (const f of open.splice(0)) await f.close();
});

function books() {
  const f = connectorFixture();
  open.push(f);
  const { accountId } = f.store.createAccount({
    provider: 'mcp',
    service: 'mcp_ledgerly',
    label: 'Books',
    externalId: 'https://ledger.example/mcp',
  });
  const preview = (access: 'read' | 'write') =>
    f.service.requestPreview('ada', { account_id: accountId, access, reason: '' });
  return { store: f.store, accountId, preview };
}

it('leaves the access of a remote MCP account to its sign-in unless it is active with write', () => {
  const { store, accountId, preview } = books();
  for (const [status, access, asked, shown] of [
    ['active', 'write', 'read', 'write'],
    ['active', 'read', 'write', undefined],
    ['expired', 'write', 'write', undefined],
    ['expired', 'read', 'read', undefined],
  ] as const) {
    store.updateAccount(accountId, { status, access });
    const request = preview(asked);
    expect(request?.accessBySignIn).toBe(shown === undefined ? true : undefined);
    expect(connectorRequestAccess(parseConnectorRequest(request)!)).toBe(shown);
  }
});

it('never claims the access of a remote MCP account the Host does not know', () => {
  const { store, accountId, preview } = books();
  store.updateAccount(accountId, { status: 'active' });
  const request = preview('write');
  expect(request).toMatchObject({ access: 'write', accessBySignIn: true });
  expect(connectorRequestAccess(parseConnectorRequest(request)!)).toBeUndefined();
});

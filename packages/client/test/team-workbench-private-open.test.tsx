// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fakeTeamMode } from '../../host-client/test/reader-fixtures.js';
import type { BridgeCall } from '../src/client/bridge.js';
import { zhTranslate } from '../src/client/locale.js';
import { TeamWorkbench } from '../src/client/team-workbench.js';
import { buttonNamed, dialog, fieldNamed, typeInto } from './primitive-mocks.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).dialogPrimitives(),
}));

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const lobbyAccess = {
  slug: 'lobby',
  ownerHumanId: 'owner',
  audience: 'everyone',
  roles: [],
  invitedMembers: [],
};

function workbench(opens: Record<string, unknown>[]) {
  return vi.fn<BridgeCall>(async (method, args) => {
    if (method === 'teamMode') return { ok: true, value: { ...fakeTeamMode(), enabled: true } };
    if (method === 'roles') return { ok: true, value: [] };
    if (method === 'permissionCatalog') return { ok: true, value: [] };
    if (method === 'members') return { ok: true, value: [] };
    if (method === 'botAccessDirectory')
      return {
        ok: true,
        value: [
          { slug: 'lobby', displayName: 'Lobby' },
          { slug: 'diary', displayName: 'Diary', requiresAudit: true },
        ],
      };
    if (method === 'botAccessRoles') return { ok: true, value: lobbyAccess };
    if (method === 'channels') return { ok: true, value: { channels: [] } };
    if (method === 'channelWorkbenchDirectory')
      return {
        ok: true,
        value: [{ id: 'g9', name: 'Board', visibility: 'private', requiresAudit: true }],
      };
    if (method === 'privateContentOpen') {
      opens.push(args);
      return {
        ok: true,
        value: {
          viewId: 'view-1',
          object: { objectId: args['objectId'], profile: { description: 'Private notes' } },
          messages: [
            {
              id: 'm1',
              at: '2026-11-15T00:00:00.000Z',
              author: { displayName: 'Ann' },
              body: 'hello',
            },
          ],
          memoryFiles: [
            { path: '.botharness/bot.json', body: '{"name":"Diary"}' },
            { path: 'MEMORY.md', body: 'remember this' },
          ],
        },
      };
    }
    throw new Error(method);
  });
}

async function select(selector: string): Promise<void> {
  await act(async () => host.querySelector<HTMLButtonElement>(selector)!.click());
}

it('opens a flagged Bot only after the audit confirmation and shows the read-only view', async () => {
  const opens: Record<string, unknown>[] = [];
  await act(async () => root.render(<TeamWorkbench call={workbench(opens)} t={zhTranslate} />));
  await select('[data-team-nav="bots"]');
  expect(host.querySelector('[data-team-bot="diary"]')?.textContent).toContain('需审计');
  await select('[data-team-bot="diary"]');
  const detail = host.querySelector('[data-team-audited-detail="bot:diary"]');
  expect(detail?.textContent).toContain('此操作会记入审计');
  await act(async () => buttonNamed('查看Diary', host).click());
  expect(dialog().textContent).toContain('此操作会记入审计');
  expect(opens).toEqual([]);
  await typeInto(fieldNamed('原因（可选）', dialog()), 'incident review');
  await act(async () => dialog().querySelector('form')!.requestSubmit());
  expect(opens).toEqual([{ kind: 'bot', objectId: 'diary', reason: 'incident review' }]);
  expect(dialog().textContent).toContain('Private notes');
  expect(dialog().querySelector('[data-private-memory="view-1"]')?.textContent).toContain(
    'remember this',
  );
  expect(dialog().textContent).not.toContain('.botharness/bot.json');
  expect(dialog().querySelector('[data-private-view="view-1"]')?.textContent).toContain('hello');
});

it('lists a flagged Channel without reading its details and cancels without an audited open', async () => {
  const opens: Record<string, unknown>[] = [];
  const call = workbench(opens);
  await act(async () => root.render(<TeamWorkbench call={call} t={zhTranslate} />));
  await select('[data-team-nav="channels"]');
  expect(host.querySelector('[data-team-channel="g9"]')?.textContent).toContain('需审计');
  expect(host.querySelector('[data-team-audited-detail="channel:g9"]')).not.toBeNull();
  expect(call.mock.calls.map(([method]) => method)).not.toContain('channelGet');
  await act(async () => buttonNamed('查看Board', host).click());
  await act(async () => buttonNamed('取消', dialog()).click());
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(opens).toEqual([]);
});

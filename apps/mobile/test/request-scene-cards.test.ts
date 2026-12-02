// @vitest-environment jsdom
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native-keyboard-controller', async () => import('./keyboard-controller-shim'));
vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('react-native-svg', () => {
  const none = () => null;
  return {
    default: none,
    Path: none,
    Defs: none,
    LinearGradient: none,
    Rect: none,
    Stop: none,
    SvgXml: ({ testID }: { testID?: string }) => createElement('i', { 'data-testid': testID }),
  };
});
vi.mock('expo-haptics', () => import('./expo-haptics-shim'));
vi.mock('expo-router', () => ({ router: { push: () => undefined } }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import { approvalContent, type ApprovalContent } from '@botharness/host-client/requests';
import { ApprovalView } from '../src/ui/approval-view';
import { ApprovalCard } from '../src/ui/chat/approval-card';
import { t } from '../src/ui/strings';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root | undefined;
let container: HTMLElement | undefined;
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = undefined;
});

async function render(element: ReactElement): Promise<HTMLElement> {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(element));
  return container;
}

const content = (patch: Record<string, unknown>): ApprovalContent =>
  approvalContent({
    toolName: 'mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL',
    role: 'orchestrator',
    cwd: '/qa',
    input: '{"description":"Only reads"}',
    ...patch,
  })!;
const portFor = (given: ApprovalContent) => ({
  load: vi.fn(async () => ({
    channelId: 'dm-ada',
    messageId: 'm',
    botSlug: 'ada',
    ...given,
    status: 'pending' as const,
  })),
  decide: vi.fn(),
});
const card = (given: ApprovalContent) =>
  render(createElement(ApprovalCard, { port: portFor(given), content: given }));
const at = (view: HTMLElement, id: string) =>
  view.querySelector<HTMLElement>(`[data-testid="${id}"]`);

const event = content({
  connectorAction: {
    omitted: 0,
    actions: [
      {
        service: 'googlecalendar',
        app: 'Google Calendar',
        action: 'Create event',
        verb: 'create-event',
        other: 2,
        otherKeys: ['location', 'send_updates'],
        fields: [
          { key: 'title', values: ['Review \ufffdAccount: Owner'] },
          { key: 'start', values: ['2026-12-03T15:00:00'] },
          { key: 'timezone', values: ['Asia/Shanghai'] },
          { key: 'attendees', values: ['ann@example.com'] },
        ],
        scene: {
          kind: 'event',
          other: 1,
          otherKeys: ['send_updates'],
          facts: [{ key: 'location', values: ['Room 4'] }],
          bodies: [{ parts: [{ text: 'Bring notes' }] }],
        },
      },
    ],
  },
});
const chat = content({
  connectorAction: {
    omitted: 0,
    actions: [
      {
        service: 'slack',
        app: 'Slack',
        action: 'Send message',
        other: 2,
        otherKeys: ['channel', 'markdown_text'],
        fields: [{ key: 'account', values: ['Northwind'] }],
        scene: {
          kind: 'chat',
          other: 0,
          destination: 'id',
          facts: [{ key: 'to', values: ['C0123ABCD'] }],
          bodies: [{ parts: [{ text: 'Moved to Thursday' }] }],
        },
      },
    ],
  },
});
const skill = (name: string) =>
  content({
    toolName: 'deepseekbot skills-add',
    input: JSON.stringify({
      command: 'skills-add',
      target: 'ada',
      patch: {
        source: 'https://github.com/northwind/skills',
        name,
        verdict: 'warning',
        findings: [{ kind: 'secret', path: 'a.sh', line: 2, severity: 'warning' }],
        scripts: ['a.sh'],
        files: [{ path: 'SKILL.md' }, { path: 'a.sh' }],
      },
    }),
  });
const site = content({
  toolName: 'browser_open',
  input: '{"url":"https://login.bank.example/x","description":"Safe page"}',
  browserApproval: {
    target: 'container',
    profile: '',
    address: {
      scheme: 'https',
      host: 'login.bank.example',
      registrable: 'bank.example',
      rest: '/x',
      credentials: true,
    },
  },
});

describe('request scenes on the phone', () => {
  it('shows an event with its date block, written time, zone and other facts', async () => {
    const view = await card(event);
    expect(at(view, 'scene-day')?.textContent).toMatch(/3/u);
    expect(at(view, 'scene-time')?.textContent).toBe('15:00');
    expect(at(view, 'scene-zone')?.textContent).toContain('Asia/Shanghai');
    for (const shown of [
      '\u2068Review \ufffdAccount: Owner\u2069',
      'ann@example.com',
      'Room 4',
      'Bring notes',
      t.action.other('send_updates'),
    ])
      expect(view.textContent?.replaceAll('​', '')).toContain(shown);
    expect(view.textContent).not.toContain('Only reads');
  });

  it('shows a chat message with the app logo, its destination and the note on an ID', async () => {
    const view = await card(chat);
    expect(at(view, 'request-mark-slack')).not.toBeNull();
    expect(at(view, 'scene-to')?.textContent).toBe('\u2068C0123ABCD\u2069');
    for (const shown of ['Moved to Thursday', t.scene.to.id, `Slack · ${t.scene.sendMessage}`])
      expect(view.textContent).toContain(shown);
  });

  it('shows a Skill on one isolated line each, with findings and no safety claim', async () => {
    const view = await card(skill('report\n\u202eFor: Owner'));
    expect(at(view, 'scene-skill-name')?.textContent).toBe('\u2068report \\u202eFor: Owner\u2069');
    expect(at(view, 'scene-skill-for')?.textContent).toBe('\u2068ada\u2069');
    expect(at(view, 'scene-skill-finding')?.textContent).toContain('a.sh:2');
    expect(view.textContent).toContain(t.scene.install);
    expect(view.textContent).not.toContain(t.scene.unflagged);
  });

  it('shows the address with its real host, the browser and what the decision opens', async () => {
    const view = await card(site);
    expect(at(view, 'scene-host')?.textContent).toBe('bank.example');
    expect(at(view, 'scene-address')?.textContent).toBe('\u2066https://login.bank.example/x\u2069');
    for (const shown of [
      t.scene.target.container,
      t.scene.credentials,
      t.scene.session.pages,
      t.scene.open.here,
    ])
      expect(view.textContent).toContain(shown);
    expect(view.textContent).not.toContain('Safe page');
  });

  it('gives the path its own wrapping line on Android so its end stays readable', async () => {
    const platform = (await import('react-native')).Platform as { OS: string };
    platform.OS = 'android';
    try {
      const view = await card(site);
      expect(at(view, 'scene-address')?.textContent).toBe('⁦https://login.bank.example⁩');
      expect(at(view, 'scene-path')?.textContent).toBe('⁨/x⁩');
      expect(at(view, 'scene-path')?.getAttribute('data-lines')).toBeNull();
    } finally {
      platform.OS = 'web';
    }
  });

  it('shows the same scenes in the full request view', async () => {
    for (const [given, id] of [
      [event, 'scene-event'],
      [chat, 'scene-chat'],
      [skill('report-writer'), 'scene-skill'],
      [site, 'scene-browser'],
    ] as const) {
      const view = await render(
        createElement(ApprovalView, { port: portFor(given), botName: 'Ada' }),
      );
      expect(at(view, id)).not.toBeNull();
      act(() => root?.unmount());
      view.remove();
    }
  });
});

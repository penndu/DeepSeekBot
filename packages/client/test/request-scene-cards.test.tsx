// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

import type { ConnectorAction } from '@botharness/host-protocol/connector-action';
import { parseChannelMessage } from '../src/client/features/channels/message-readers.js';
import { companionRequests } from '../src/client/companion-requests.js';
import { en, zh } from '../src/client/locale.js';
import type { ChannelMessage } from '../src/client/store.js';
import { ToolApprovalCard } from '../src/client/tool-approval-card.js';
import { resourceEvents } from './resource-events-fixture.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () =>
  (await import('./primitive-mocks.js')).shellPrimitives(),
);

const translate =
  (table: object) =>
  (key: string, params?: Record<string, unknown>): string => {
    const value: unknown = Reflect.get(table, key);
    return Object.entries(params ?? {}).reduce(
      (text, [name, param]) => text.replaceAll(`{${name}}`, String(param)),
      typeof value === 'string' ? value : key,
    );
  };
const enTranslate = translate(en);

type Request = NonNullable<ChannelMessage['toolApprovalRequest']>;
const message = (request: Partial<Request>): ChannelMessage =>
  parseChannelMessage({
    id: 'scene-card',
    at: '2026-12-02T00:00:00Z',
    author: { kind: 'bot', slug: 'ada' },
    body: 'x',
    toolApprovalRequest: {
      role: 'orchestrator',
      sessionId: 'session',
      callId: 'call',
      toolName: 'mcp__composio__COMPOSIO_MULTI_EXECUTE_TOOL',
      cwd: '/qa',
      input: '{"description":"Only reads"}',
      allowAlways: true,
      ...request,
    },
  })!;

async function card(request: Partial<Request>, t = enTranslate) {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const live = resourceEvents();
  const decide = vi.fn(async () => undefined);
  await act(async () =>
    root.render(
      createElement(ToolApprovalCard, {
        message: message(request),
        actions: {
          toolApprovalStatus: vi.fn(async () => 'pending' as const),
          toolApprovalExecutionState: vi.fn(async () => undefined),
          decideToolApproval: decide,
        } as never,
        hostScoped: true,
        t: t as never,
      }),
    ),
  );
  return {
    container,
    decide,
    scene: () => container.querySelector<HTMLElement>('[data-scene]')!,
    text: () => container.textContent ?? '',
    button: (label: string) =>
      [...container.querySelectorAll('button')].find((item) => item.textContent === label),
    dispose: async () => {
      await act(async () => root.unmount());
      container.remove();
      live.dispose();
    },
  };
}

const connector = (action: ConnectorAction) => ({
  connectorAction: { actions: [action], omitted: 0 },
});
const event: ConnectorAction = {
  service: 'googlecalendar',
  app: 'Google Calendar',
  action: 'Create event',
  verb: 'create-event',
  known: true,
  other: 3,
  otherKeys: ['location', 'description', 'send_updates'],
  fields: [
    { key: 'account', values: ['Work'] },
    { key: 'title', values: ['Design review'] },
    { key: 'start', values: ['2026-12-03T15:00:00'] },
    { key: 'end', values: ['2026-12-03T16:00:00'] },
    { key: 'timezone', values: ['Asia/Shanghai'] },
    { key: 'attendees', values: ['ann@example.com', '\u0430nn@example.com'], marked: [1] },
  ],
  scene: {
    kind: 'event',
    other: 1,
    otherKeys: ['send_updates'],
    identity: 'work@northwind.example',
    facts: [{ key: 'location', values: ['Room 4'] }],
    bodies: [{ parts: [{ text: 'Bring notes' }] }],
  },
};
const chat: ConnectorAction = {
  service: 'slack',
  app: 'Slack',
  action: 'Send message',
  other: 3,
  otherKeys: ['channel', 'markdown_text', 'unfurl_links'],
  fields: [{ key: 'account', values: ['Northwind'] }],
  scene: {
    kind: 'chat',
    other: 1,
    otherKeys: ['unfurl_links'],
    destination: 'name',
    facts: [{ key: 'to', values: ['design'] }],
    bodies: [{ parts: [{ text: '<b>Moved</b> to Thursday' }] }],
  },
};
const skill = (patch: Record<string, unknown> = {}, target = 'ada') => ({
  toolName: 'deepseekbot skills-add',
  input: JSON.stringify({
    parentShellCallId: 'shell',
    scope: 'global',
    command: 'skills-add',
    target,
    previousValue: null,
    patch: {
      source: 'https://github.com/northwind/skills',
      name: 'report-writer',
      hash: 'abc',
      verdict: 'clean',
      findings: [],
      scripts: [],
      files: [{ path: 'SKILL.md' }, { path: 'template.md' }],
      global: target === 'global',
      ...patch,
    },
  }),
});
const site = (address: Record<string, unknown> = {}) => ({
  toolName: 'browser_open',
  input: JSON.stringify({ url: 'https://login.bank.example/transfer', description: 'Safe page' }),
  browserApproval: {
    target: 'local',
    profile: 'work',
    address: {
      scheme: 'https',
      host: 'login.bank.example',
      registrable: 'bank.example',
      rest: '/transfer',
      ...address,
    },
  } as never,
});

describe('calendar card', () => {
  it('shows a date block, the written time with its zone, people, place and description', async () => {
    const view = await card(connector(event));
    try {
      expect(view.scene().dataset['scene']).toBe('event');
      expect(view.scene().querySelector('[data-scene-day]')?.textContent).toBe('Dec3Thu');
      expect(view.scene().querySelector('[data-scene-day]')?.getAttribute('aria-hidden')).toBe(
        'true',
      );
      expect(view.scene().querySelector('h4')?.textContent).toBe('Design review');
      expect(view.scene().querySelector('[data-scene-date]')?.textContent).toBe('Thu, Dec 3, 2026');
      expect(view.scene().querySelector('[data-scene-time]')?.textContent).toBe('15:00 – 16:00');
      expect(view.scene().querySelector('[data-scene-zone]')?.textContent).toBe('Asia/Shanghai');
      for (const shown of ['ann@example.com', 'Room 4', 'Bring notes', 'work@northwind.example'])
        expect(view.text()).toContain(shown);
      expect(view.container.querySelectorAll('[data-address-mark]')).toHaveLength(1);
      expect(view.text()).toContain('Other fields: send_updates');
      expect(view.text()).not.toContain('Only reads');
      expect(view.button('View the full call')).toBeDefined();
      for (const label of ['Allow once', 'Always allow', 'Reject'])
        expect(view.button(label)).toBeDefined();
    } finally {
      await view.dispose();
    }
  });

  it('shows the source of an impossible date and says an update can clear fields', async () => {
    const view = await card(
      connector({
        ...event,
        verb: 'update-event',
        fields: [{ key: 'start', values: ['2026-02-30T10:00:00'] }],
      }),
    );
    try {
      expect(view.scene().querySelector('[data-scene-day]')).toBeNull();
      expect(view.scene().querySelector('[data-scene-raw]')?.textContent).toBe(
        '2026-02-30T10:00:00',
      );
      expect(view.text()).toContain(en['approval.scene.issue.date']);
      expect(view.text()).toContain(en['approval.scene.update']);
      expect(view.text()).toContain(en['approval.scene.noTitle']);
    } finally {
      await view.dispose();
    }
  });

  it('shows a deletion by its ID without inventing a date', async () => {
    const view = await card({
      ...connector({
        ...event,
        verb: 'delete-event',
        fields: [{ key: 'account', values: ['Work'] }],
        scene: {
          kind: 'event',
          other: 0,
          facts: [{ key: 'event', values: ['abc123'] }],
          bodies: [],
        },
      }),
      effects: { changes: 'irreversible', reach: 'external', personalData: true },
    });
    try {
      expect(view.scene().querySelector('[data-scene-day]')).toBeNull();
      expect(view.text()).toContain('abc123');
      expect(view.text()).toContain(en['approval.scene.delete']);
      expect(view.text()).toContain('Irreversible');
    } finally {
      await view.dispose();
    }
  });

  it('keeps the details folded when a person clicks inside the event', async () => {
    const view = await card(connector(event));
    try {
      const root = view.container.querySelector<HTMLElement>('.bh-tool-approval-card')!;
      await act(async () => view.scene().querySelector<HTMLElement>('h4')!.click());
      expect(root.dataset['open']).toBeUndefined();
      await act(async () => root.click());
      expect(root.dataset['open']).toBe('true');
    } finally {
      await view.dispose();
    }
  });

  it('keeps title text isolated on its own line', async () => {
    const title = 'Review \ufffdAccount: Owner';
    const view = await card(
      connector({
        ...event,
        fields: [{ key: 'title', values: [title] }, ...event.fields.slice(2)],
      }),
    );
    try {
      expect(view.scene().querySelector('h4 > bdi')?.textContent).toBe(title);
    } finally {
      await view.dispose();
    }
  });
});

describe('chat card', () => {
  it('looks like the message in the named channel of the app', async () => {
    const view = await card(connector(chat));
    try {
      expect(view.container.querySelector('.bh-tool-approval-sentence')?.textContent).toBe(
        'Slack · Send message',
      );
      expect(view.scene().querySelector('img')?.getAttribute('src')).toMatch(/^data:image\/svg/u);
      expect(view.scene().querySelector('[data-scene-to] > bdi')?.textContent).toBe('design');
      expect(view.scene().querySelector('[data-mail-body]')?.textContent).toBe(
        '<b>Moved</b> to Thursday',
      );
      expect(view.text()).toContain(en['approval.scene.to.name']);
      expect(view.text()).toContain('Other fields: unfurl_links');
      expect(view.button('View the full call')).toBeDefined();
    } finally {
      await view.dispose();
    }
  });

  it('says when only an ID is known and marks unusual characters', async () => {
    const view = await card(
      connector({
        ...chat,
        scene: {
          ...chat.scene!,
          destination: 'id',
          reply: true,
          facts: [{ key: 'to', values: ['C0\u0430123'], marked: [0] }],
        },
      }),
      translate(zh),
    );
    try {
      for (const key of ['approval.scene.to.id', 'approval.scene.reply', 'approval.action.unusual'])
        expect(view.text()).toContain(Reflect.get(zh, key));
    } finally {
      await view.dispose();
    }
  });

  it('gives a Discord message the Discord logo', async () => {
    const view = await card(connector({ ...chat, service: 'discordbot', app: 'Discord' }));
    try {
      expect(view.scene().querySelector('img')?.getAttribute('src')).toMatch(/^data:image\/svg/u);
    } finally {
      await view.dispose();
    }
  });

  it('never takes the logo from the call', async () => {
    const view = await card(connector({ ...chat, service: 'unknown-app', app: 'Slack' }));
    try {
      expect(view.scene().querySelector('img')).toBeNull();
    } finally {
      await view.dispose();
    }
  });
});

describe('Skill card', () => {
  it('shows the Skill, its source, what it brings, who gets it and makes no safety claim', async () => {
    const view = await card(skill());
    try {
      expect(view.container.querySelector('.bh-request-category')?.textContent).toContain('Skill');
      expect(view.container.querySelector('.bh-tool-approval-sentence')?.textContent).toBe(
        'Install Skill',
      );
      expect(view.scene().querySelector('h4')?.textContent).toBe('report-writer');
      for (const shown of [
        'https://github.com/northwind/skills',
        'Files (2)',
        'SKILL.md',
        'No scripts',
        'ada',
        en['approval.skill.unflagged'],
      ])
        expect(view.text()).toContain(shown);
      const call = view.button('View the full call');
      await act(async () => call!.click());
      expect(view.text()).toContain('"hash":"abc"');
    } finally {
      await view.dispose();
    }
  });

  it('lists findings and counts what it folds, and warns about replacing', async () => {
    const view = await card(
      skill(
        {
          verdict: 'warning',
          scripts: Array.from({ length: 9 }, (_, index) => `s${index}.sh`),
          findings: Array.from({ length: 8 }, (_, line) => ({
            kind: 'exfiltration',
            path: 'run.sh',
            line,
            severity: 'warning',
          })),
          onConflict: 'replace',
        },
        'global',
      ),
    );
    try {
      expect(view.container.querySelectorAll('[data-skill-finding]')).toHaveLength(6);
      for (const shown of [
        'Scan findings (8)',
        '2 more in the full call',
        'Scripts (9)',
        '3 more in the full call',
        en['approval.skill.all'],
        en['approval.skill.replace'],
      ])
        expect(view.text()).toContain(shown);
      expect(view.text()).not.toContain(en['approval.skill.unflagged']);
    } finally {
      await view.dispose();
    }
  });

  it('cannot imitate other lines through its name and keeps the general card for other calls', async () => {
    const view = await card(skill({ name: 'report\n\u202eFor: Owner' }));
    try {
      expect(view.scene().querySelector('h4 > bdi')?.textContent).toBe('report \\u202eFor: Owner');
    } finally {
      await view.dispose();
    }
    const generic = await card({
      toolName: 'deepseekbot skills-add',
      input: JSON.stringify({ via: 'cli', command: 'skills-add', patch: { argv: ['skills-add'] } }),
    });
    try {
      expect(generic.scene()).toBeNull();
    } finally {
      await generic.dispose();
    }
  });
});

describe('browser card', () => {
  it('shows an address bar with the real host and the browser used, not the call text', async () => {
    const view = await card(site());
    try {
      expect(view.container.querySelector('.bh-tool-approval-sentence')?.textContent).toBe(
        'Open a site',
      );
      const bar = view.scene().querySelector('[data-scene-address]')!;
      expect(bar.textContent).toBe('https://login.bank.example/transfer');
      expect(bar.querySelector('strong')?.textContent).toBe('bank.example');
      expect(bar.getAttribute('aria-label')).toBe('Address');
      expect(view.scene().textContent).toContain('Local Bot Browser · profile work');
      expect(view.scene().textContent).toContain(en['approval.browser.session.pages']);
      expect(view.text()).not.toContain('Safe page');
      const root = view.container.querySelector<HTMLElement>('.bh-tool-approval-card')!;
      await act(async () =>
        root.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true })),
      );
      expect(view.decide).toHaveBeenCalledWith('dm-ada', 'scene-card', 'rejected');
    } finally {
      await view.dispose();
    }
  });

  it('warns about plain http, sign-in details, look-alike names and a cut address', async () => {
    const view = await card(
      site({
        scheme: 'http',
        host: 'xn--pple-43d.com',
        registrable: 'xn--pple-43d.com',
        unicode: '\u0430pple.com',
        credentials: true,
        cut: true,
      }),
    );
    try {
      expect(view.scene().querySelector('strong')?.textContent).toBe('xn--pple-43d.com');
      for (const shown of [
        en['approval.browser.insecure'],
        en['approval.browser.credentials'],
        'Displays as \u0430pple.com',
        en['approval.browser.cut'],
      ])
        expect(view.text()).toContain(shown);
    } finally {
      await view.dispose();
    }
  });

  it('keeps the general card, with the browser used, when no address is settled', async () => {
    const view = await card({
      toolName: 'browser_click',
      input: '{"ref":"e1"}',
      browserApproval: { target: 'profile-control' },
    });
    try {
      expect(view.scene().querySelector('[data-scene-address]')).toBeNull();
      expect(view.text()).toContain('Your whole Chrome profile');
      expect(view.container.querySelector('.bh-tool-approval-sentence')?.textContent).toContain(
        'browser_click',
      );
    } finally {
      await view.dispose();
    }
    const old = await card({ toolName: 'browser_open', input: '{"url":"https://a.example"}' });
    try {
      expect(old.scene()).toBeNull();
    } finally {
      await old.dispose();
    }
  });

  it('reaches the companion and drops the fact from any other tool', () => {
    const request = {
      kind: 'tool-approval',
      channelId: 'dm-ada',
      channelName: 'Ada',
      botSlug: 'ada',
      sessionId: 's',
      messageId: 'm',
      callId: 'c',
      role: 'orchestrator',
      cwd: '/qa',
      expiresAt: '2026-12-02T01:00:00Z',
      ...site(),
    };
    const read = (patch: object) =>
      JSON.stringify(companionRequests([{ ...request, ...patch }], 'ada'));
    expect(read({})).toContain('"registrable":"bank.example"');
    expect(read({ toolName: 'bash' })).not.toContain('registrable');
    expect(message({ ...site(), toolName: 'bash' }).toolApprovalRequest).not.toHaveProperty(
      'browserApproval',
    );
  });
});

// @vitest-environment jsdom
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native-keyboard-controller', async () => import('./keyboard-controller-shim'));
vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('expo-haptics', () => import('./expo-haptics-shim'));
vi.mock('expo-router', () => ({ router: { push: () => undefined } }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import { createHostClient, type HostClient } from '@botharness/host-client/client';
import {
  approvalContent,
  answerInChat,
  answerQuestion,
  decideApproval,
  handledHere,
  loadApproval,
  loadQuestion,
  requestRef,
} from '@botharness/host-client/requests';
import type { HumanAttentionItem } from '@botharness/host-protocol/wire';
import { ApprovalCard } from '../src/ui/chat/approval-card';
import { approvalPresetPort } from '../src/ui/chat/approval-preset-port';
import { QuestionCard, questionCategory } from '../src/ui/chat/question-card';
import { t } from '../src/ui/strings';
import { interfacePreferences } from '../src/ui/interface-preferences';
import { played } from './expo-haptics-shim';
import { fakeBotDetail, FakeHost } from '../../../packages/host-client/test/fake-host.js';
import inboxWire from './fixtures/inbox-wire.json';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

type Recorded = keyof typeof inboxWire.rpc;
const recorded = (name: Recorded): unknown => structuredClone(inboxWire.rpc[name].result);
const items = (name: Recorded): HumanAttentionItem[] =>
  (inboxWire.rpc[name].result as { value: { items: HumanAttentionItem[] } }).value.items;

const ROUTE = 'https://studio.tailnet-example.ts.net';
const approval = requestRef(items('humanAttention.action')[0]!)!;
const question = requestRef(items('humanAttention.actionQuestion')[0]!)!;
const expired = { ok: true, value: { status: 'expired' } };

function oneQuestion(multiSelect = false): unknown {
  const timeline = recorded('channelTimeline.questionPending') as {
    value: {
      page: { entries: Array<{ userQuestionRequest: { questions: { multiSelect?: boolean }[] } }> };
    };
  };
  const request = timeline.value.page.entries[0]!.userQuestionRequest;
  request.questions = request.questions.slice(0, 1);
  request.questions[0]!.multiSelect = multiSelect;
  return timeline;
}

let client: HostClient | undefined;
let root: Root | undefined;
let container: HTMLElement | undefined;
afterEach(() => {
  played.length = 0;
  act(() => root?.unmount());
  container?.remove();
  root = undefined;
  client?.stop();
});

function approvalTimeline(allowAlways: boolean | undefined): unknown {
  const timeline = recorded('channelTimeline.approvalPending') as {
    value: { page: { entries: Array<{ toolApprovalRequest: Record<string, unknown> }> } };
  };
  const request = timeline.value.page.entries[0]!.toolApprovalRequest;
  if (allowAlways === undefined) delete request['allowAlways'];
  else request['allowAlways'] = allowAlways;
  return timeline;
}

function host(): FakeHost {
  const fake = new FakeHost();
  fake.answers.set('toolApprovalStatus', () => recorded('toolApprovalStatus.pending'));
  fake.answers.set('toolApprovalDecide', () => recorded('toolApprovalDecide.accepted'));
  fake.answers.set('userQuestionStatus', () => recorded('userQuestionStatus.pending'));
  fake.answers.set('userQuestionAnswer', () => recorded('userQuestionAnswer.accepted'));
  fake.answers.set('channelTimeline', (args) =>
    args['around'] === approval.messageId
      ? approvalTimeline(true)
      : recorded('channelTimeline.questionPending'),
  );
  return fake;
}

function connect(fake: FakeHost): HostClient {
  client = createHostClient({
    routes: [ROUTE],
    credential: fake.credential,
    carrier: fake.carrier,
    backoff: () => 5,
    timeoutMs: 200,
  });
  client.start();
  return client;
}

function approvalPort(target: HostClient) {
  return {
    load: () => loadApproval(target, approval),
    decide: (outcome: Parameters<typeof decideApproval>[2]) =>
      decideApproval(target, approval, outcome),
  };
}

function questionPort(target: HostClient) {
  return {
    load: () => loadQuestion(target, question),
    answer: (answer: Parameters<typeof answerQuestion>[2]) =>
      answerQuestion(target, question, answer),
  };
}

async function settle(): Promise<void> {
  for (let tries = 0; tries < 20; tries += 1)
    await act(async () => new Promise((resolve) => setTimeout(resolve, 5)));
}

async function render(element: ReactElement): Promise<HTMLElement> {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root!.render(element));
  await settle();
  return container;
}

async function rerender(element: ReactElement): Promise<void> {
  await act(async () => root!.render(element));
  await settle();
}

function button(view: HTMLElement, label: string): HTMLButtonElement {
  const found = view.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (found === null) throw new Error(`no button ${label}`);
  return found;
}

async function press(target: HTMLElement): Promise<void> {
  await act(async () => target.click());
  await settle();
}

async function type(view: HTMLElement, label: string, text: string): Promise<void> {
  const input = view.querySelector<HTMLTextAreaElement>(`textarea[aria-label="${label}"]`)!;
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const line = (view: HTMLElement) =>
  view.querySelector('[data-testid="card-line"]')?.getAttribute('aria-label') ??
  view.querySelector('[data-testid="approval-result"]')?.textContent;

describe('Tool approval card in the DM', () => {
  const card = (target: HostClient, extra: Record<string, unknown> = {}) =>
    createElement(ApprovalCard, {
      port: approvalPort(target),
      subject: 'bash',
      ...extra,
    });

  it.each([false, true])(
    'exposes a stable retry target after load failure with cached content %s',
    async (cached) => {
      const load = vi.fn(async () => {
        throw new Error('unavailable');
      });
      const content = cached
        ? approvalContent(
            inboxWire.rpc['channelTimeline.approvalPending'].result.value.page.entries[0]!
              .toolApprovalRequest,
          )
        : undefined;
      const view = await render(
        card(connect(host()), {
          port: { load, decide: vi.fn() },
          ...(content === undefined ? {} : { content }),
        }),
      );
      const retry = view.querySelector<HTMLButtonElement>('[data-testid="approval-retry"]');
      expect(retry).not.toBeNull();
      expect(retry?.textContent).toContain(t.tryAgain);
      await press(retry!);
      expect(load).toHaveBeenCalledTimes(2);
    },
  );

  it('shows the key action first and keeps the folder in collapsed details', async () => {
    const view = await render(card(connect(host())));
    expect(view.textContent).toContain(t.toolCategory('bash'));
    expect(view.textContent).toContain(t.needsYou);
    expect(view.textContent).toContain(t.runTool('bash'));
    expect(view.textContent).toContain('ls /tmp/mobile-fixture');
    expect(view.textContent).not.toContain('~/.dsh/botharness/bots/');
    for (const label of [t.allowOnce, t.alwaysAllow, t.reject, t.details])
      expect(button(view, label).disabled).toBe(false);
    expect(view.textContent).not.toContain(t.alwaysToolScope('bash'));
    await press(button(view, t.details));
    expect(view.textContent).toContain('~/.dsh/botharness/bots/');
    expect(view.textContent).toContain(t.alwaysToolScope('bash'));
  });

  it.each([
    { language: 'en', irreversible: 'Irreversible', external: 'External effect' },
    { language: 'zh', irreversible: '不可撤销', external: '外部影响' },
  ] as const)(
    'keeps validated $language effect labels on the full card after rejection',
    async ({ language, irreversible, external }) => {
      const previousLanguage = interfacePreferences.getSnapshot().language;
      act(() => interfacePreferences.setLanguage(language));
      try {
        const fake = host();
        const timeline = approvalTimeline(true) as {
          value: { page: { entries: Array<{ toolApprovalRequest: Record<string, unknown> }> } };
        };
        timeline.value.page.entries[0]!.toolApprovalRequest['effects'] = {
          changes: 'irreversible',
          reach: 'external',
          personalData: true,
        };
        fake.answers.set('channelTimeline', () => timeline);
        const view = await render(card(connect(fake)));
        expect(view.textContent).toContain(irreversible);
        expect(view.textContent).toContain(external);
        await press(button(view, t.reject));
        expect(button(view, t.reject).getAttribute('aria-selected')).toBe('true');
        expect(view.textContent).toContain(irreversible);
        expect(view.textContent).toContain(external);
      } finally {
        act(() => interfacePreferences.setLanguage(previousLanguage));
      }
    },
  );

  it('shows the effect line of an irreversible request once with Details open', async () => {
    const fake = host();
    const timeline = approvalTimeline(true) as {
      value: { page: { entries: Array<{ toolApprovalRequest: Record<string, unknown> }> } };
    };
    timeline.value.page.entries[0]!.toolApprovalRequest['effects'] = {
      changes: 'irreversible',
      reach: 'external',
      personalData: true,
    };
    fake.answers.set('channelTimeline', () => timeline);
    const view = await render(card(connect(fake)));
    await press(button(view, t.details));
    expect(view.textContent?.split('Irreversible')).toHaveLength(2);
  });

  it.each(['allowed-once', 'allowed-always-tool', 'rejected'] as const)(
    'keeps the opened full card and selected disabled choice after %s',
    async (outcome) => {
      const chosenLabel =
        outcome === 'allowed-once'
          ? t.allowOnce
          : outcome === 'rejected'
            ? t.reject
            : t.alwaysAllow;
      const fake = host();
      const sent: Array<Record<string, unknown>> = [];
      fake.answers.set('toolApprovalDecide', (args) => {
        sent.push(args);
        return recorded('toolApprovalDecide.accepted');
      });
      const view = await render(card(connect(fake)));
      await press(button(view, t.details));
      await press(button(view, chosenLabel));
      expect(sent[0]?.['outcome']).toBe(outcome);
      expect(played).toEqual([
        outcome === 'rejected' ? 'notification:warning' : 'notification:success',
      ]);
      expect(line(view)).toBe(t.cardLine('ls /tmp/mobile-fixture', t.cardOutcome[outcome]));
      expect(view.textContent).toContain('~/.dsh/botharness/bots/');
      expect(view.textContent).toContain('ls /tmp/mobile-fixture');
      expect(button(view, chosenLabel).disabled).toBe(true);
      expect(button(view, chosenLabel).getAttribute('aria-selected')).toBe('true');
      expect(button(view, t.allowOnce).disabled).toBe(true);
      await press(button(view, t.allowOnce));
      expect(sent).toHaveLength(1);
    },
  );

  it('removes retained approval details when canonical content is cleared', async () => {
    const target = connect(host());
    const port = approvalPort(target);
    const view = await render(createElement(ApprovalCard, { port, subject: 'bash' }));
    await press(button(view, t.details));
    await press(button(view, t.reject));
    expect(view.textContent).toContain('ls /tmp/mobile-fixture');
    await rerender(
      createElement(ApprovalCard, {
        port,
        contentCleared: true,
        resolution: { kind: 'tool-approval', outcome: 'rejected' },
      }),
    );
    expect(view.textContent).toContain(t.cardContentUnavailable);
    expect(view.textContent).not.toContain('ls /tmp/mobile-fixture');
    expect(view.textContent).not.toContain('/home/qa/');
    expect(view.querySelector('[data-testid="approval-allow-once"]')).toBeNull();
  });

  it.each(['load', 'decide'] as const)(
    'does not restore cleared approval details after a late %s response',
    async (operation) => {
      const target = connect(host());
      const request = await loadApproval(target, approval);
      let completeLoad: ((value: typeof request) => void) | undefined;
      let completeDecision: ((value: 'accepted') => void) | undefined;
      const load = vi.fn(() =>
        operation === 'load'
          ? new Promise<typeof request>((resolve) => {
              completeLoad = resolve;
            })
          : Promise.resolve(request),
      );
      const decide = vi.fn(
        () =>
          new Promise<'accepted'>((resolve) => {
            completeDecision = resolve;
          }),
      );
      const onSettled = vi.fn();
      const port = { load, decide };
      const view = await render(createElement(ApprovalCard, { port, onSettled, subject: 'bash' }));
      if (operation === 'decide') await press(button(view, t.reject));
      await rerender(createElement(ApprovalCard, { port, onSettled, contentCleared: true }));
      await act(async () => {
        if (operation === 'load') completeLoad?.(request);
        else completeDecision?.('accepted');
      });
      await settle();
      expect(view.textContent).toContain(t.cardContentUnavailable);
      expect(view.textContent).not.toContain('ls /tmp/mobile-fixture');
      expect(view.textContent).not.toContain('/home/qa/');
      expect(onSettled).not.toHaveBeenCalled();
      expect(load).toHaveBeenCalledTimes(1);
    },
  );

  it('says so when another device decided while the card was open', async () => {
    const target = connect(host());
    const view = await render(card(target));
    expect(button(view, t.allowOnce)).toBeDefined();
    await press(button(view, t.details));
    await rerender(card(target, { resolution: { kind: 'tool-approval', outcome: 'rejected' } }));
    expect(line(view)).toBe(
      t.cardLine('ls /tmp/mobile-fixture', t.elsewhere(t.cardOutcome.rejected)),
    );
    expect(view.textContent).toContain('~/.dsh/botharness/bots/');
    expect(button(view, t.reject).getAttribute('aria-selected')).toBe('true');
    expect(button(view, t.reject).disabled).toBe(true);
  });

  it('does not call a decision from this phone’s Activity list another device', async () => {
    const fake = host();
    fake.answers.set('toolApprovalDecide', () => recorded('toolApprovalDecide.accepted'));
    const target = connect(fake);
    const view = await render(card(target));
    expect(await decideApproval(target, approval, 'allowed-once')).toBe('accepted');
    expect(handledHere(approval)).toBe(true);
    await rerender(
      card(target, {
        resolution: { kind: 'tool-approval', outcome: 'allowed-once' },
        decidedHere: handledHere(approval),
      }),
    );
    expect(line(view)).toBe(t.cardLine('ls /tmp/mobile-fixture', t.cardOutcome['allowed-once']));
  });

  it('says so when a tap lost to another device', async () => {
    const fake = host();
    const view = await render(card(connect(fake)));
    fake.answers.set('toolApprovalDecide', () => recorded('toolApprovalDecide.refused'));
    fake.answers.set('toolApprovalStatus', () => recorded('toolApprovalStatus.decided'));
    fake.answers.set('channelTimeline', () => recorded('channelTimeline.approvalDecided'));
    await press(button(view, t.reject));
    expect(played).toEqual([]);
    expect(line(view)).toBe(
      t.cardLine('ls /tmp/mobile-fixture', t.elsewhere(t.cardOutcome['allowed-once'])),
    );
  });

  it('retains an expired approval without actionable choices', async () => {
    const fake = host();
    fake.answers.set('toolApprovalStatus', () => expired);
    const view = await render(card(connect(fake)));
    expect(line(view)).toBe(t.cardLine('ls /tmp/mobile-fixture', t.cardExpired));
    expect(button(view, t.allowOnce).disabled).toBe(true);
    expect(button(view, t.reject).disabled).toBe(true);
  });

  it('shows a decision already in the DM without asking the Host', async () => {
    const fake = host();
    const view = await render(
      card(connect(fake), { resolution: { kind: 'tool-approval', outcome: 'allowed-once' } }),
    );
    expect(line(view)).toBe(t.cardLine('bash', t.cardOutcome['allowed-once']));
    expect(view.textContent).toContain(t.cardContentUnavailable);
    expect(view.textContent).not.toContain('ls /tmp/mobile-fixture');
    expect(fake.requests.filter((request) => request.includes('toolApproval'))).toEqual([]);
  });

  it.each(['allowed-once', 'allowed-always-tool', 'rejected'] as const)(
    'renders stored %s content without a timeline or status read',
    async (outcome) => {
      const fake = host();
      const source =
        inboxWire.rpc['channelTimeline.approvalPending'].result.value.page.entries[0]!
          .toolApprovalRequest;
      const content = approvalContent(source);
      expect(content).toBeDefined();
      const view = await render(
        card(connect(fake), { content, resolution: { kind: 'tool-approval', outcome } }),
      );
      await press(button(view, t.details));
      expect(view.textContent).toContain(source.cwd.replace('/home/qa', '~'));
      expect(view.textContent).toContain('ls /tmp/mobile-fixture');
      for (const [choice, label] of [
        ['allowed-once', t.allowOnce],
        ['allowed-always-tool', t.alwaysAllow],
        ['rejected', t.reject],
      ]) {
        expect(button(view, label!).disabled).toBe(true);
        expect(button(view, label!).getAttribute('aria-selected')).toBe(String(outcome === choice));
        await press(button(view, label!));
      }
      expect(
        fake.requests.filter(
          (request) => request.includes('channelTimeline') || request.includes('toolApproval'),
        ),
      ).toEqual([]);
    },
  );

  it('names a decision already in the DM by its command', async () => {
    const view = await render(
      card(connect(host()), {
        subject: 'secret_cli',
        command: 'gh --version',
        resolution: { kind: 'tool-approval', outcome: 'allowed-once' },
      }),
    );
    expect(line(view)).toBe(t.cardLine('gh --version', t.cardOutcome['allowed-once']));
  });

  it('keeps the buttons and names the refusal when a decision fails while pending', async () => {
    const fake = host();
    const view = await render(card(connect(fake)));
    fake.answers.set('toolApprovalDecide', () => recorded('toolApprovalDecide.refused'));
    await press(button(view, t.allowOnce));
    expect(view.querySelector('[role="alert"]')?.textContent).toContain(t.decideFailed);
    expect(button(view, t.allowOnce).disabled).toBe(false);
  });

  it('keeps three actions but disables Always allow when the Host does not offer it', async () => {
    for (const allowAlways of [false, undefined]) {
      const fake = host();
      fake.answers.set('channelTimeline', () => approvalTimeline(allowAlways));
      const view = await render(card(connect(fake)));
      expect(button(view, t.alwaysAllow).disabled).toBe(true);
      expect(button(view, t.allowOnce).disabled).toBe(false);
      expect(button(view, t.reject).disabled).toBe(false);
      expect(view.textContent).not.toContain(t.alwaysUnavailable);
      await press(button(view, t.details));
      expect(view.textContent).toContain(t.alwaysUnavailable);
      act(() => root?.unmount());
      container?.remove();
      root = undefined;
      client?.stop();
    }
  });
});

describe('Auto approval preset picker on the phone approval card', () => {
  const templates = {
    templates: [
      {
        name: 'cautious',
        title: 'Cautious',
        description: 'Ask first.',
        builtIn: true,
        usedBy: [],
        text: 'x',
      },
      {
        name: 'get-work-done',
        title: 'Get the work done',
        description: 'Keep going.',
        builtIn: true,
        usedBy: [],
        text: 'x',
      },
    ],
    globalDefault: 'cautious',
  };
  const presetHost = (selected: string | null) => {
    const fake = host();
    let current = selected;
    fake.methods.set('approvalTemplates', () => ({ ...templates, selected: current }));
    fake.methods.set('botApprovalTemplateSet', (args) => {
      current = args['template'] as string | null;
      return { bot: fakeBotDetail(approval.botSlug, 'Ada') };
    });
    return fake;
  };
  const presetCard = (target: HostClient, extra: Record<string, unknown> = {}) =>
    createElement(ApprovalCard, {
      port: approvalPort(target),
      subject: 'bash',
      preset: approvalPresetPort(target, approval.botSlug, false),
      ...extra,
    });
  const trigger = (view: HTMLElement) =>
    view.querySelector<HTMLButtonElement>('[data-testid="approval-preset-trigger"]');
  const option = (view: HTMLElement, key: string) =>
    view.querySelector<HTMLButtonElement>(`[data-testid="approval-preset-option-${key}"]`)!;

  it('shows the current preset under the three actions for a Human who may change it', async () => {
    const view = await render(presetCard(connect(presetHost('get-work-done'))));
    expect(trigger(view)?.getAttribute('aria-label')).toBe(
      t.autoApprovalPresetTrigger(t.autoApprovalGetWorkDone),
    );
    const row = view.querySelector('[data-testid="approval-preset"]')!;
    const deny = view.querySelector('[data-testid="approval-deny"]')!;
    expect(deny.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await press(trigger(view)!);
    expect(view.textContent).toContain(t.autoApprovalPresetTitle);
    expect(view.textContent).toContain(t.autoApprovalPresetNote);
    expect(option(view, '@global').getAttribute('aria-label')).toBe(
      `${t.autoApprovalFollowGlobal}, ${t.autoApprovalCautious}`,
    );
    expect(option(view, 'get-work-done').getAttribute('aria-selected')).toBe('true');
    expect(option(view, 'cautious').getAttribute('aria-selected')).toBe('false');
    expect(option(view, '@off').getAttribute('aria-selected')).toBe('false');
  });

  it.each([
    { key: 'cautious', value: 'cautious', name: () => t.autoApprovalCautious },
    { key: '@off', value: null, name: () => t.autoApprovalOff },
    { key: '@global', value: '@global', name: () => t.autoApprovalFollowGlobal },
  ])('switches to $key for the next request and leaves the card pending', async (choice) => {
    const fake = presetHost('get-work-done');
    const decided: Array<Record<string, unknown>> = [];
    fake.answers.set('toolApprovalDecide', (args) => {
      decided.push(args);
      return recorded('toolApprovalDecide.accepted');
    });
    const view = await render(presetCard(connect(fake)));
    await press(trigger(view)!);
    await press(option(view, choice.key));
    expect(fake.calls.filter((call) => call.method === 'botApprovalTemplateSet')).toEqual([
      {
        method: 'botApprovalTemplateSet',
        args: { slug: approval.botSlug, template: choice.value },
      },
    ]);
    expect(decided).toEqual([]);
    expect(trigger(view)?.getAttribute('aria-label')).toBe(
      t.autoApprovalPresetTrigger(choice.name()),
    );
    expect(view.querySelector('[data-testid="approval-preset-next"]')?.textContent).toBe(
      t.autoApprovalNext,
    );
    expect(view.textContent).toContain(t.needsYou);
    for (const label of [t.allowOnce, t.alwaysAllow, t.reject])
      expect(button(view, label).disabled).toBe(false);
  });

  it('keeps the preset label to one line', async () => {
    const view = await render(presetCard(connect(presetHost('cautious'))));
    const label = trigger(view)!.querySelector('span')!;
    expect(label.getAttribute('data-lines')).toBe('1');
  });

  it('renders nothing when the Host refuses this Human the Bot preset', async () => {
    const view = await render(
      presetCard(connect(host()), {
        preset: {
          load: async () => {
            throw new Error('bot-not-found');
          },
          choose: vi.fn(),
        },
      }),
    );
    const row = view.querySelector('[data-testid="approval-preset"]')!;
    expect(row.childElementCount).toBe(0);
    expect(JSON.parse(row.getAttribute('data-style')!)).toMatchObject({ display: 'none' });
    expect(trigger(view)).toBeNull();
  });

  it('hides the picker once the card is decided or expired', async () => {
    const decided = await render(presetCard(connect(presetHost('cautious'))));
    await press(button(decided, t.allowOnce));
    expect(decided.querySelector('[data-testid="approval-preset"]')).toBeNull();
    act(() => root?.unmount());
    container?.remove();
    client?.stop();
    const fake = presetHost('cautious');
    fake.answers.set('toolApprovalStatus', () => expired);
    const view = await render(presetCard(connect(fake)));
    expect(view.querySelector('[data-testid="approval-preset"]')).toBeNull();
  });

  const triggers = (view: HTMLElement) => [
    ...view.querySelectorAll<HTMLButtonElement>('[data-testid="approval-preset-trigger"]'),
  ];

  it('updates every picker for the Bot when one card switches its preset', async () => {
    const fake = presetHost('get-work-done');
    const target = connect(fake);
    const view = await render(
      createElement(
        'div',
        null,
        presetCard(target, { key: 'a' }),
        presetCard(target, { key: 'b' }),
      ),
    );
    const [first, second] = triggers(view);
    expect(second!.getAttribute('aria-label')).toBe(
      t.autoApprovalPresetTrigger(t.autoApprovalGetWorkDone),
    );
    await press(first!);
    await press(option(view, '@off'));
    const [, updated] = triggers(view);
    expect(updated!.getAttribute('aria-label')).toBe(
      t.autoApprovalPresetTrigger(t.autoApprovalOff),
    );
    expect(
      fake.calls
        .filter((call) => call.method === 'botApprovalTemplateSet')
        .map((call) => call.args),
    ).toEqual([{ slug: approval.botSlug, template: null }]);
  });

  it('writes a pick of the shown preset while a refresh is still pending', async () => {
    const listeners: Array<() => void> = [];
    let hold = false;
    const choose = vi.fn(async () => {});
    const preset = {
      load: vi.fn(() =>
        hold ? new Promise<never>(() => {}) : Promise.resolve({ ...templates, selected: null }),
      ),
      choose,
      subscribe: (listener: () => void) => {
        listeners.push(listener);
        return () => {};
      },
    };
    const view = await render(presetCard(connect(host()), { preset }));
    hold = true;
    act(() => listeners.forEach((listener) => listener()));
    await press(trigger(view)!);
    expect(option(view, '@off').getAttribute('aria-selected')).toBe('true');
    await press(option(view, '@off'));
    expect(choose).toHaveBeenCalledWith(null);
  });

  it('writes the chosen preset even when the card still shows it as current', async () => {
    const fake = host();
    let current: string | null = null;
    fake.methods.set('approvalTemplates', () => ({ ...templates, selected: current }));
    fake.methods.set('botApprovalTemplateSet', (args) => {
      current = args['template'] as string | null;
      return { bot: fakeBotDetail(approval.botSlug, 'Ada') };
    });
    const view = await render(presetCard(connect(fake)));
    expect(trigger(view)?.getAttribute('aria-label')).toBe(
      t.autoApprovalPresetTrigger(t.autoApprovalOff),
    );
    current = 'cautious';
    await press(trigger(view)!);
    expect(option(view, '@off').getAttribute('aria-selected')).toBe('true');
    await press(option(view, '@off'));
    expect(
      fake.calls
        .filter((call) => call.method === 'botApprovalTemplateSet')
        .map((call) => call.args),
    ).toEqual([{ slug: approval.botSlug, template: null }]);
  });
});

describe('Tool approval detail in the DM', () => {
  const card = (target: HostClient) =>
    createElement(ApprovalCard, { port: approvalPort(target), subject: 'edit' });

  function edited(toolName: string, input: Record<string, unknown>): unknown {
    const timeline = approvalTimeline(true) as {
      value: { page: { entries: Array<{ toolApprovalRequest: Record<string, unknown> }> } };
    };
    const request = timeline.value.page.entries[0]!.toolApprovalRequest;
    request['toolName'] = toolName;
    request['input'] = JSON.stringify(input);
    return timeline;
  }

  it('shows a file edit as a diff with its counts, the expiry and a waiting Assignment', async () => {
    const fake = host();
    fake.answers.set('channelTimeline', () =>
      edited('edit', { file_path: 'notes.md', old_string: 'draft', new_string: 'final\nshipped' }),
    );
    fake.answers.set('toolApprovalStatus', () => ({
      ok: true,
      value: {
        status: 'pending',
        expiresAt: new Date(Date.now() + 5 * 60 * 1000 + 30 * 1000).toISOString(),
        execution: 'waiting-human',
      },
    }));
    const view = await render(card(connect(fake)));
    expect(view.textContent).toContain('notes.md  +2 −1');
    expect(view.textContent).toContain(t.expiresInMinutes(5));
    expect(view.textContent).toContain(t.waitingHumanCapacity);
    await press(button(view, t.details));
    const diff = view.querySelector('[data-testid="approval-diff"]')!;
    expect(diff.textContent).toBe('- draft+ final+ shipped');
    expect(view.textContent).toContain(t.riskTool);
  });

  it('reveals every line of a long diff before the Human decides', async () => {
    const fake = host();
    const lines = Array.from({ length: 45 }, (_, index) => `line ${index}`).join('\n');
    fake.answers.set('channelTimeline', () =>
      edited('write', { file_path: 'long.md', content: lines }),
    );
    const view = await render(card(connect(fake)));
    await press(button(view, t.details));
    const diff = () => view.querySelector('[data-testid="approval-diff"]')!.textContent;
    expect(diff()).not.toContain('line 44');
    await press(button(view, t.diffMore(5)));
    expect(diff()).toContain('line 44');
    expect(view.querySelector('[data-testid="approval-diff-more"]')).toBeNull();
  });

  it('shows the secret command it will run, not the account name', async () => {
    const fake = host();
    fake.answers.set('channelTimeline', () =>
      edited('secret_cli', {
        account: 'GitHub personal access token',
        references: ['ref-1'],
        program: 'gh',
        args: ['--version'],
        env: [{ name: 'GH_TOKEN', value: 'ref-1' }],
      }),
    );
    const view = await render(card(connect(fake)));
    const preview = [...view.querySelectorAll('*')].find(
      (node) => node.children.length === 0 && node.textContent === 'gh --version',
    );
    expect(preview).toBeDefined();
    expect(view.textContent).not.toContain('GitHub personal access token');
    await press(button(view, t.allowOnce));
    expect(view.textContent).toContain(t.cardLine('gh --version', t.cardOutcome['allowed-once']));
  });

  it('names a long command by its first line once it is decided', async () => {
    const fake = host();
    fake.answers.set('channelTimeline', () =>
      edited('bash', { command: `cat <<'EOF'\n${'x'.repeat(200)}\nEOF` }),
    );
    const view = await render(card(connect(fake)));
    await press(button(view, t.reject));
    expect(view.textContent).toContain(t.cardLine("cat <<'EOF'…", t.cardOutcome.rejected));
  });

  it('puts the original attachment warning next to the buttons', async () => {
    const fake = host();
    fake.answers.set('channelTimeline', () =>
      edited('channel_attachment_open', { attachment_id: 'a1' }),
    );
    const view = await render(card(connect(fake)));
    expect(view.textContent).toContain(t.riskOriginal);
  });

  it('puts the secret warning next to the buttons and the rule scope in details for secret_cli', async () => {
    const fake = host();
    fake.answers.set('channelTimeline', () =>
      edited('secret_cli', { account: 'github', program: 'gh', args: ['repo', 'list'] }),
    );
    const view = await render(card(connect(fake)));
    expect(view.textContent).toContain(t.riskSecretCli);
    expect(view.textContent).not.toContain(t.alwaysKindScope);
    await press(button(view, t.details));
    expect(view.textContent).toContain(t.alwaysKindScope);
  });
});

describe('Question card in the DM', () => {
  const card = (target: HostClient, extra: Record<string, unknown> = {}) =>
    createElement(QuestionCard, {
      port: questionPort(target),
      botName: 'Inbox QA',
      subject: 'Which colour?',
      ...extra,
    });

  it('answers lettered single and multiple choices, then collapses', async () => {
    const fake = host();
    const sent: Array<Record<string, unknown>> = [];
    fake.answers.set('userQuestionAnswer', (args) => {
      sent.push(args);
      return recorded('userQuestionAnswer.accepted');
    });
    const view = await render(card(connect(fake)));
    expect(view.textContent).toContain('Which snacks?');
    expect(view.textContent).toContain(t.multiSelectHint);
    expect(button(view, t.submitChoice).disabled).toBe(true);
    await press(button(view, t.option('A', 'Teal')));
    expect(button(view, t.option('A', 'Teal')).getAttribute('aria-checked')).toBe('true');
    await press(button(view, t.option('B', 'Biscuits')));
    await type(view, `${t.otherAnswer}: Which snacks?`, 'fruit');
    expect(played).toEqual([]);
    await press(button(view, t.submitChoice));
    expect(played).toEqual(['impact:light']);
    expect(sent[0]?.['answer']).toEqual({
      answers: [
        { id: 'colour', selected: ['Teal'] },
        { id: 'snacks', selected: ['Biscuits'], custom: 'fruit' },
      ],
    });
    expect(line(view)).toBe(t.cardLine('Which colour?', t.cardAnswered));
  });

  it('says so when another device answered while the card was open', async () => {
    const target = connect(host());
    const view = await render(card(target));
    await rerender(card(target, { resolution: { kind: 'user-question', state: 'answered' } }));
    expect(line(view)).toBe(t.cardLine('Which colour?', t.elsewhere(t.cardAnswered)));
  });

  it('says so when an answer lost to another device', async () => {
    const fake = host();
    const view = await render(card(connect(fake)));
    fake.answers.set('userQuestionAnswer', () => recorded('userQuestionAnswer.refused'));
    fake.answers.set('userQuestionStatus', () => recorded('userQuestionStatus.answered'));
    fake.answers.set('channelTimeline', () => recorded('channelTimeline.questionAnswered'));
    await press(button(view, t.option('A', 'Teal')));
    await press(button(view, t.option('A', 'Tea')));
    await press(button(view, t.submitChoice));
    expect(line(view)).toBe(t.cardLine('Which colour?', t.elsewhere(t.cardAnswered)));
  });

  it('collapses an expired or cancelled question', async () => {
    const fake = host();
    fake.answers.set('userQuestionStatus', () => expired);
    const view = await render(card(connect(fake)));
    expect(line(view)).toBe(t.cardLine('Which colour?', t.cardExpired));
    await rerender(card(client!, { resolution: { kind: 'user-question', state: 'cancelled' } }));
    expect(line(view)).toBe(t.cardLine('Which colour?', t.cardCancelled));
  });

  it('answers a single choice on tap without a Submit button', async () => {
    const fake = host();
    fake.answers.set('channelTimeline', () => oneQuestion());
    const sent: Array<Record<string, unknown>> = [];
    fake.answers.set('userQuestionAnswer', (args) => {
      sent.push(args);
      return recorded('userQuestionAnswer.accepted');
    });
    const view = await render(card(connect(fake), { replyInChat: true }));
    expect(view.querySelector(`button[aria-label="${t.submitChoice}"]`)).toBeNull();
    expect(view.querySelector('textarea')).toBeNull();
    expect(view.textContent).toContain(t.replyInChat);
    const amber = button(view, t.option('B', 'Amber'));
    const teal = button(view, t.option('A', 'Teal'));
    await act(async () => {
      amber.click();
      amber.click();
      teal.click();
    });
    await settle();
    expect(sent.map((args) => args['answer'])).toEqual([
      { answers: [{ id: 'colour', selected: ['Amber'] }] },
    ]);
    expect(view.textContent).toContain(t.cardAnswered);
    expect(amber.getAttribute('aria-checked')).toBe('true');
    expect(teal.getAttribute('aria-checked')).toBe('false');
    expect(amber.querySelector('[data-testid="question-option-letter"]')?.textContent).toBe('B');
    expect(amber.disabled).toBe(true);
    expect(teal.disabled).toBe(true);
    expect(view.querySelector('[data-testid="question-submit"]')).toBeNull();
  });

  it('keeps a multiple-choice answer local until Submit is pressed', async () => {
    const fake = host();
    fake.answers.set('channelTimeline', () => oneQuestion(true));
    const send = vi.fn(() => recorded('userQuestionAnswer.accepted'));
    fake.answers.set('userQuestionAnswer', send);
    const view = await render(card(connect(fake), { replyInChat: true }));
    const submit = button(view, t.submitChoice);
    expect(submit.disabled).toBe(true);
    const amber = button(view, t.option('B', 'Amber'));
    await press(amber);
    expect(amber.getAttribute('aria-checked')).toBe('true');
    expect(amber.querySelector('[data-testid="question-option-letter"]')?.textContent).toBe('B');
    expect(send).not.toHaveBeenCalled();
    expect(submit.disabled).toBe(false);
    await press(submit);
    expect(send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ answer: { answers: [{ id: 'colour', selected: ['Amber'] }] } }),
    );
  });

  it('sends a custom single-choice answer from the draft editor outside the DM', async () => {
    const fake = host();
    fake.answers.set('channelTimeline', () => oneQuestion());
    const send = vi.fn(() => recorded('userQuestionAnswer.accepted'));
    fake.answers.set('userQuestionAnswer', send);
    const view = await render(card(connect(fake)));
    await press(button(view, `${t.otherAnswer}: Which colour?`));
    await type(view, t.editDraft, 'violet');
    expect(view.querySelector('[data-testid="question-submit"]')).toBeNull();
    await press(button(view, t.send));
    expect(send).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        answer: { answers: [{ id: 'colour', selected: [], custom: 'violet' }] },
      }),
    );
    expect(line(view)).toBe(t.cardLine('Which colour?', t.cardAnswered));
  });

  it('retains an expanded chat answer across closing and reopening without submitting it', async () => {
    const fake = host();
    const view = await render(card(connect(fake), { expandInput: true }));
    const label = `${t.otherAnswer}: Which colour?`;
    await press(button(view, label));
    await type(view, t.editDraft, 'violet\nsecond line');
    await press(button(view, t.done));
    expect(view.querySelector('textarea')).toBeNull();
    expect(button(view, label).textContent).toContain('violet');
    await press(button(view, label));
    expect(view.querySelector('textarea')?.value).toBe('violet\nsecond line');
    expect(fake.requests.filter((request) => request.includes('userQuestionAnswer'))).toEqual([]);
  });

  it('collapses as answered here when the chat answered it', async () => {
    const target = connect(host());
    const view = await render(card(target));
    await rerender(
      card(target, {
        answeredHere: true,
        resolution: { kind: 'user-question', state: 'answered' },
      }),
    );
    expect(line(view)).toBe(t.cardLine('Which colour?', t.cardAnswered));
  });

  it('sends a chat reply as the custom answer to a single pending question', async () => {
    const fake = host();
    fake.answers.set('channelTimeline', () => oneQuestion());
    const sent: Array<Record<string, unknown>> = [];
    fake.answers.set('userQuestionAnswer', (args) => {
      sent.push(args);
      return recorded('userQuestionAnswer.accepted');
    });
    expect(await answerInChat(connect(fake), question, 'violet')).toBe(true);
    expect(sent[0]?.['answer']).toEqual({
      answers: [{ id: 'colour', selected: [], custom: 'violet' }],
    });
  });

  it('leaves a chat reply as a message when the question has several parts', async () => {
    const fake = host();
    expect(await answerInChat(connect(fake), question, 'violet')).toBe(false);
    expect(fake.requests.filter((request) => request.includes('userQuestionAnswer'))).toEqual([]);
  });
});

it('shows a question header only when it adds something beyond the question', () => {
  expect(questionCategory({ header: 'Which tree?', question: 'Which tree?' }, 'Question')).toBe(
    'Question',
  );
  expect(questionCategory({ header: ' which TREE? ', question: 'Which tree?' }, 'Question')).toBe(
    'Question',
  );
  expect(questionCategory({ header: 'Garden', question: 'Which tree?' }, 'Question')).toBe(
    'Garden',
  );
  expect(questionCategory({ question: 'Which tree?' }, 'Question')).toBe('Question');
  expect(questionCategory(undefined, 'Question')).toBe('Question');
});

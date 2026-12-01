// @vitest-environment jsdom
import { type Root } from 'react-dom/client';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BridgeActions } from '../src/client/actions.js';
import { approvalCountdown } from '../src/client/approval-countdown.js';
import {
  approvalFileChange,
  approvalShellCommand,
  diffLines,
} from '@botharness/host-client/shared/approval-diff';
import { zhTranslate } from '../src/client/locale.js';
import { store, type ChannelMessage } from '../src/client/store.js';
import { ToolApprovalCard } from '../src/client/tool-approval-card.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
}));

const message = (toolName = 'bash', input = '{"command":"echo QA"}'): ChannelMessage =>
  ({
    id: 'request',
    at: '2026-10-14T08:00:00Z',
    author: { kind: 'bot', slug: 'ada' },
    body: 'Approve',
    toolApprovalRequest: {
      sessionId: 'session',
      callId: 'call',
      toolName,
      allowAlways: true,
      role: 'orchestrator',
      cwd: '/qa',
      input,
    },
  }) as ChannelMessage;

let root: Root;
let node: HTMLDivElement;
let decisions: string[];
let expiresAt: string | undefined;

const actions = (): BridgeActions =>
  ({
    toolApprovalStatus: async () => (decisions.length === 0 ? 'pending' : 'expired'),
    toolApprovalState: async () =>
      decisions.length === 0 ? { status: 'pending', expiresAt } : { status: 'expired' },
    decideToolApproval: async (_channel: string, _message: string, outcome: string) => {
      decisions.push(outcome);
    },
  }) as unknown as BridgeActions;

const render = async (
  value: ChannelMessage = message(),
  overrides: Partial<BridgeActions> = {},
  decision?: Parameters<typeof ToolApprovalCard>[0]['decision'],
): Promise<HTMLElement> => {
  await act(async () => {
    root.render(
      createElement(ToolApprovalCard, {
        message: value,
        ...(decision === undefined ? {} : { decision }),
        actions: { ...actions(), ...overrides },
        t: zhTranslate,
      }),
    );
  });
  await act(async () => {
    await Promise.resolve();
  });
  return node.querySelector<HTMLElement>('.bh-tool-approval-card')!;
};

const press = async (target: HTMLElement, key: string): Promise<void> => {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });
};

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  store.select({ kind: 'inbox' });
  decisions = [];
  expiresAt = undefined;
  node = document.createElement('div');
  document.body.append(node);
  root = createRoot(node);
});

afterEach(() => {
  act(() => root.unmount());
  node.remove();
  vi.useRealTimers();
});

async function infoTip(card: HTMLElement): Promise<string> {
  const info = card.querySelector<HTMLButtonElement>('button[aria-label="详细信息"]')!;
  await act(async () => info.click());
  const text = document.querySelector('[role="tooltip"]')?.textContent ?? '';
  await act(async () => info.click());
  return text;
}

describe('Tool approval card layout', () => {
  it.each([
    'allowed-once',
    'allowed-always-tool',
    'allowed-always-exact',
    'allowed-always-all',
    'rejected',
  ] as const)(
    'keeps stored %s content and selected controls without resubmitting',
    async (decision) => {
      const card = await render(message(), {}, decision);
      await act(async () => card.querySelector<HTMLButtonElement>('.bh-request-summary')!.click());
      expect(await infoTip(card)).toContain('/qa');
      expect(card.textContent).toContain('echo QA');
      const choices = [
        ...card.querySelectorAll<HTMLButtonElement>('.bh-tool-approval-actions button'),
      ];
      expect(choices.every((choice) => choice.disabled)).toBe(true);
      expect(choices.map((choice) => choice.getAttribute('aria-pressed'))).toEqual([
        String(decision === 'allowed-once'),
        String(decision.startsWith('allowed-always')),
        String(decision === 'rejected'),
      ]);
      await press(card, 'y');
      expect(decisions).toEqual([]);
    },
  );

  it.each([
    { kind: 'template-unavailable', reason: 'The selected approval template could not be read.' },
    {
      kind: 'review',
      template: 'cautious',
      version: 'version',
      reason: 'Automatic review unavailable (settings-invalid).',
      fallback: 'settings-invalid',
    },
  ] as const)(
    'localizes system fallback guidance for $kind without exposing diagnostic codes',
    async (review) => {
      const value = message();
      value.toolApprovalRequest!.approvalReview = review;
      const card = await render(value);
      const tip = await infoTip(card);
      expect(card.textContent).not.toContain('审批');
      expect(tip).not.toContain(review.reason);
      expect(tip).toContain('审批');
      expect(tip).not.toContain('settings-invalid');
    },
  );

  it('leads with the key phrase and keeps details, extra choices and key hints out of the way', async () => {
    const card = await render(
      message(
        'edit',
        JSON.stringify({ file_path: '/qa/notes.md', old_string: 'a', new_string: 'b' }),
      ),
    );
    expect(card.querySelector('.bh-request-category')?.textContent).toBe('文件');
    expect(card.querySelector('.bh-request-pill')?.textContent).toBe('需要你确认');
    expect(card.querySelector('.bh-tool-approval-sentence')?.textContent).toBe('修改文件');
    expect(card.querySelector('.bh-tool-approval-line')?.textContent).toBe('/qa/notes.md +1 −1');
    expect(card.querySelector('.bh-request-summary')?.getAttribute('aria-expanded')).toBe('false');
    expect(card.querySelector('.bh-tool-approval-details-body')).toBeNull();
    expect(card.querySelector('details')).toBeNull();
    expect(
      [...card.querySelectorAll('.bh-tool-approval-card > .bh-tool-approval-actions button')].map(
        (button) => button.textContent,
      ),
    ).toEqual(['允许这次', '总是允许', '拒绝']);
    expect(card.querySelector('kbd')).toBeNull();
  });
  it('shows an engine shell request like a Terminal card, command and reason inline', async () => {
    const card = await render(
      message(
        'shell',
        JSON.stringify({
          command: 'curl -sI https://example.com | head -1',
          cwd: '/work',
          reason: 'May I run the command with network access?',
        }),
      ),
    );
    expect(card.querySelector('.bh-request-category')?.textContent).toBe('终端');
    expect(card.querySelector('.bh-tool-approval-sentence')?.textContent).toBe(
      'May I run the command with network access?',
    );
    expect(card.querySelector('.bh-tool-approval-line')?.textContent).toBe(
      'curl -sI https://example.com | head -1',
    );
    expect(card.querySelector('.bh-tool-approval-details-body')).toBeNull();
  });
  it('shows every line of a multi-line command on the closed card', async () => {
    const card = await render(
      message('shell', JSON.stringify({ command: 'pwd\nrm -rf ./data', reason: 'Clean up' })),
    );
    expect(card.querySelector('.bh-tool-approval-line')?.textContent).toBe('pwd\nrm -rf ./data');
    expect(card.querySelector('.bh-tool-approval-details-body')).toBeNull();
  });
  it('closes as Session stopped when the Human stopped the asking Session', async () => {
    const card = await render(message(), {
      toolApprovalStatus: async () => 'stopped',
      toolApprovalState: async () => ({ status: 'stopped' }),
    } satisfies Partial<BridgeActions>);
    const done = card.querySelector('.bh-request-done');
    expect(done?.getAttribute('data-state')).toBe('stopped');
    expect(done?.textContent).toBe('终端 · 会话已停止');
    expect(done?.getAttribute('title')).toBe('会话已停止，这次调用不会执行');
    expect(card.querySelector('.bh-tool-approval-actions')).toBeNull();
  });
  it('previews the new Bot on a bot_create card', async () => {
    const value = message(
      'bot_create',
      JSON.stringify({
        display_name: 'Tim',
        description: '翻译发布说明',
        tags: ['translator', 'zh-en'],
        soul: '# Tim\n冷静\n准确\n第四行',
        memory_location: '/data/bots',
      }),
    );
    value.toolApprovalRequest!.botCreatePreview = {
      memoryFolder: '/data/bots/<new-bot-id>',
      defaultLocation: false,
    };
    const card = await render(value);
    expect(card.querySelector('.bh-request-category')?.textContent).toBe('新 Bot');
    expect(card.querySelector('.bh-tool-approval-sentence')?.textContent).toBe('创建 Bot「Tim」');
    expect(card.querySelector('.bh-bot-create-preview dl')).toBeNull();
    expect(card.querySelector('.bh-bot-create-name')?.textContent).toBe('Tim');
    await act(async () => card.querySelector<HTMLButtonElement>('.bh-request-summary')!.click());
    const preview = card.querySelector('.bh-bot-create-preview')!;
    expect(preview.querySelector('.bh-bot-create-name')?.textContent).toBe('Tim');
    expect(preview.querySelector('.bh-bot-create-bio')?.textContent).toBe('翻译发布说明');
    expect(preview.textContent).toContain('translator');
    expect(preview.textContent).toContain('zh-en');
    expect(Array.from(preview.querySelectorAll('dl dt'), (item) => item.textContent)).toEqual([
      'SOUL.md',
      'MEMORY.md',
      zhTranslate('approval.botCreate.memoryFolder'),
    ]);
    expect(preview.querySelectorAll('dl dt + dd')).toHaveLength(3);
    const excerpts = [...preview.querySelectorAll('.bh-bot-create-excerpt')];
    expect(excerpts.map((item) => item.textContent)).toEqual(['# Tim\n冷静\n准确\n…']);
    expect(preview.textContent).toContain('使用默认的核心记忆模板');
    expect(preview.querySelector('.bh-bot-create-path')?.textContent).toBe(
      '/data/bots/<new-bot-id>',
    );
  });

  it('opens and closes the details from anywhere on the card except its buttons', async () => {
    const card = await render();
    await act(async () => card.querySelector<HTMLElement>('.bh-request-head')!.click());
    expect(card.querySelector('.bh-tool-approval-details-body')?.textContent).toContain('echo QA');
    expect(card.querySelector('.bh-request-summary')?.getAttribute('aria-expanded')).toBe('true');
    await act(async () =>
      card.querySelector<HTMLElement>('.bh-tool-approval-details-body > div')!.click(),
    );
    expect(card.querySelector('.bh-tool-approval-details-body')).not.toBeNull();
    await act(async () => card.querySelector<HTMLButtonElement>('.bh-request-summary')!.click());
    expect(card.querySelector('.bh-tool-approval-details-body')).toBeNull();
    await act(async () =>
      card
        .querySelector<HTMLButtonElement>('.bh-tool-approval-actions button:nth-child(2)')!
        .click(),
    );
    expect(decisions).toEqual(['allowed-always-tool']);
    expect(card.querySelector('[role="dialog"]')).toBeNull();
    expect(card.querySelector('.bh-tool-approval-details-body')).toBeNull();
  });
  it.each([
    ['y', 'allowed-once'],
    ['a', 'allowed-always-tool'],
    ['n', 'rejected'],
  ])('retains the full card and opened input after %s', async (key, outcome) => {
    const card = await render();
    await act(async () => card.querySelector<HTMLButtonElement>('.bh-request-summary')!.click());
    await press(card, key);
    expect(card.querySelector('.bh-tool-approval-sentence')).not.toBeNull();
    expect(card.querySelector('.bh-tool-approval-details-body')?.textContent).toContain('echo QA');
    expect(card.querySelector('.bh-request-summary')?.getAttribute('aria-expanded')).toBe('true');
    const choices = [
      ...card.querySelectorAll<HTMLButtonElement>('.bh-tool-approval-actions button'),
    ];
    expect(choices).toHaveLength(3);
    expect(choices.every((button) => button.disabled)).toBe(true);
    expect(choices.map((button) => button.getAttribute('aria-pressed'))).toEqual(
      ['allowed-once', 'allowed-always-tool', 'rejected'].map((value) => String(value === outcome)),
    );
    await press(card, 'y');
    await act(async () => choices[0]!.click());
    expect(decisions).toEqual([outcome]);
  });
});

describe('Tool approval recovery and duplicate clicks', () => {
  const button = (card: HTMLElement, label: string): HTMLButtonElement => {
    const found = [...card.querySelectorAll<HTMLButtonElement>('button')].find(
      (candidate) => candidate.textContent === label,
    );
    expect(found, `Expected button: ${label}`).toBeDefined();
    return found!;
  };

  it('lets a Channel card retry a failed status read without calling it expired', async () => {
    const readState = vi
      .fn<NonNullable<BridgeActions['toolApprovalState']>>()
      .mockRejectedValueOnce(new Error('Connection interrupted'))
      .mockResolvedValue({ status: 'pending' });
    const card = await render(message(), { toolApprovalState: readState });

    expect(card.textContent).not.toContain(zhTranslate('approval.outcome.expired'));
    expect(card.textContent).toContain(zhTranslate('companion.requestUnavailable'));
    expect(card.querySelector('.bh-tool-approval-actions')).toBeNull();
    await act(async () => button(card, zhTranslate('companion.retryRequest')).click());

    expect(readState).toHaveBeenCalledTimes(2);
    expect(button(card, zhTranslate('approval.allowAlways')).disabled).toBe(false);
    expect(decisions).toEqual([]);
    await act(async () => button(card, zhTranslate('approval.allowAlways')).click());
    expect(decisions).toEqual(['allowed-always-tool']);
  });

  it('revalidates after failed submission and status reads without replaying the decision', async () => {
    const submit = vi
      .fn<BridgeActions['decideToolApproval']>()
      .mockRejectedValueOnce(new Error('Response lost'))
      .mockResolvedValue(undefined);
    const readState = vi
      .fn<NonNullable<BridgeActions['toolApprovalState']>>()
      .mockResolvedValue({ status: 'pending' });
    const readStatus = vi
      .fn<BridgeActions['toolApprovalStatus']>()
      .mockRejectedValueOnce(new Error('Still offline'));
    const card = await render(message(), {
      decideToolApproval: submit,
      toolApprovalState: readState,
      toolApprovalStatus: readStatus,
    });
    await act(async () => button(card, zhTranslate('approval.allowAlways')).click());

    expect(submit).toHaveBeenCalledTimes(1);
    expect(card.textContent).not.toContain(zhTranslate('approval.outcome.expired'));
    expect(card.textContent).toContain(zhTranslate('companion.requestUnavailable'));
    await act(async () => button(card, zhTranslate('companion.retryRequest')).click());

    expect(readState).toHaveBeenCalledTimes(2);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(button(card, zhTranslate('approval.allowAlways')).disabled).toBe(false);
    await act(async () => button(card, zhTranslate('approval.allowAlways')).click());
    expect(submit).toHaveBeenCalledTimes(2);
    expect(submit).toHaveBeenLastCalledWith('dm-ada', 'request', 'allowed-always-tool');
  });

  it('does not replay an accepted decision when its response was lost and revalidation says expired', async () => {
    const submit = vi.fn<BridgeActions['decideToolApproval']>(
      async (_channel, _message, outcome) => {
        decisions.push(outcome);
        throw new Error('Accepted by Host, but response lost');
      },
    );
    const readState = vi.fn<NonNullable<BridgeActions['toolApprovalState']>>(async () =>
      decisions.length === 0 ? { status: 'pending' } : { status: 'expired' },
    );
    const readStatus = vi
      .fn<BridgeActions['toolApprovalStatus']>()
      .mockRejectedValueOnce(new Error('Connection still unavailable'));
    const card = await render(message(), {
      decideToolApproval: submit,
      toolApprovalState: readState,
      toolApprovalStatus: readStatus,
    });
    await act(async () => button(card, zhTranslate('approval.allowAlways')).click());

    expect(decisions).toEqual(['allowed-always-tool']);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(card.textContent).toContain(zhTranslate('companion.requestUnavailable'));
    expect(card.textContent).not.toContain(zhTranslate('approval.outcome.expired'));
    await act(async () => button(card, zhTranslate('companion.retryRequest')).click());

    expect(readState).toHaveBeenCalledTimes(2);
    expect(card.textContent).toContain(zhTranslate('approval.outcome.expired'));
    expect(card.querySelector('.bh-tool-approval-actions')).toBeNull();
    expect(card.querySelector('.bh-request-summary')).not.toBeNull();
    await press(card, 'a');
    expect(submit).toHaveBeenCalledTimes(1);
    expect(decisions).toEqual(['allowed-always-tool']);
  });

  it('submits a same-tick double click once and visibly shows the pending decision', async () => {
    let finish: (() => void) | undefined;
    const submit = vi.fn<BridgeActions['decideToolApproval']>(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const card = await render(message(), { decideToolApproval: submit });
    const always = button(card, zhTranslate('approval.allowAlways'));
    await act(async () => {
      always.click();
      always.click();
    });

    expect(submit).toHaveBeenCalledTimes(1);
    expect(submit).toHaveBeenCalledWith('dm-ada', 'request', 'allowed-always-tool');
    expect(always.disabled).toBe(true);
    expect(always.getAttribute('aria-busy')).toBe('true');
    expect(always.textContent).toBe(zhTranslate('approval.allowAlways'));
    expect(always.getAttribute('aria-busy')).toBe('true');
    expect(
      [...card.querySelectorAll<HTMLButtonElement>('.bh-tool-approval-actions button')].every(
        (candidate) => candidate.disabled,
      ),
    ).toBe(true);
    await act(async () => finish!());
    expect(
      [...card.querySelectorAll<HTMLButtonElement>('.bh-tool-approval-actions button')].every(
        (button) => button.disabled,
      ),
    ).toBe(true);
    expect(submit).toHaveBeenCalledTimes(1);
  });
});

describe('Tool approval card keyboard', () => {
  it('focuses a new pending card and allows it once with Y or Enter', async () => {
    const card = await render();
    expect(document.activeElement).toBe(card);
    expect(card.getAttribute('aria-keyshortcuts')).toContain('Y');
    await press(card, 'Enter');
    expect(decisions).toEqual(['allowed-once']);
  });

  it.each(['n', 'Escape'])('rejects with %s', async (key) => {
    const card = await render();
    await press(card, key);
    expect(decisions).toEqual(['rejected']);
  });

  it('shows exactly three decisions and remembers only the current tool with A', async () => {
    const card = await render();
    expect(
      [...card.querySelectorAll('.bh-tool-approval-actions button')].map(
        (button) => button.textContent,
      ),
    ).toEqual(['允许这次', '总是允许', '拒绝']);
    await press(card, 'a');
    expect(decisions).toEqual(['allowed-always-tool']);
    expect(card.querySelector('[role="group"]')).toBeNull();
  });

  it('keeps three actions but disables Always allow for an individually confirmed operation', async () => {
    const value = message();
    value.toolApprovalRequest!.allowAlways = false;
    const card = await render(value);
    const buttons = [
      ...card.querySelectorAll<HTMLButtonElement>('.bh-tool-approval-actions button'),
    ];
    expect(buttons.map((button) => button.textContent)).toEqual(['允许这次', '总是允许', '拒绝']);
    expect(buttons[1]?.disabled).toBe(true);
    await press(card, 'a');
    expect(decisions).toEqual([]);
    expect(card.textContent).not.toContain('每次都要单独确认');
    expect(await infoTip(card)).toContain('每次都要单独确认');
  });

  it('ignores keys with modifiers and keys typed into fields', async () => {
    const card = await render();
    await act(async () => {
      card.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true }));
    });
    const input = document.createElement('input');
    card.append(input);
    await press(input, 'y');
    expect(decisions).toEqual([]);
  });

  it('does not take focus from a field the Human is typing in', async () => {
    const field = document.createElement('textarea');
    document.body.append(field);
    field.focus();
    await render();
    expect(document.activeElement).toBe(field);
    field.remove();
  });
});

describe('Tool approval countdown', () => {
  it('labels the time left and turns urgent in the last 15 minutes', () => {
    const now = Date.parse('2026-10-14T08:00:00Z');
    expect(approvalCountdown('2026-10-15T08:00:00Z', now)).toMatchObject({
      key: 'approval.expiresInHours',
      count: 24,
      urgent: false,
    });
    expect(approvalCountdown('2026-10-14T08:12:30Z', now)).toMatchObject({
      key: 'approval.expiresInMinutes',
      count: 12,
      urgent: true,
    });
    expect(approvalCountdown('2026-10-14T08:00:30Z', now)).toMatchObject({
      key: 'approval.expiresSoon',
    });
    expect(approvalCountdown('2026-10-14T07:59:00Z', now)).toBeUndefined();
  });

  it('shows the countdown on a pending card', async () => {
    expiresAt = new Date(Date.now() + 12 * 60 * 1000 + 30_000).toISOString();
    const card = await render();
    await act(async () => {
      await Promise.resolve();
    });
    const label = card.querySelector('.bh-request-pill');
    expect(label?.textContent).toBe('12 分钟后过期');
    expect(label?.hasAttribute('data-urgent')).toBe(true);
  });
});

describe('Tool approval shell command', () => {
  it('shows the command as shell text with its description and folds a long one', async () => {
    const command =
      "printf '%s\\n' " + Array.from({ length: 80 }, (_, i) => `'line ${i}'`).join(' ');
    const card = await render(
      message('bash', JSON.stringify({ command, description: 'Write notes' })),
    );
    expect(card.querySelector('.bh-tool-approval-sentence')?.textContent).toBe('Write notes');
    expect(card.querySelector('.bh-tool-approval-line')?.textContent).toBe(command);
    expect(card.querySelector('.bh-tool-approval-shell figcaption')).toBeNull();
    expect(card.querySelector('.bh-tool-approval-shell')).toBeNull();
    await act(async () => card.querySelector<HTMLButtonElement>('.bh-request-summary')!.click());
    const pre = card.querySelector('.bh-tool-approval-shell pre')!;
    expect(pre.textContent).toContain("printf '%s\\n'");
    expect(pre.textContent).not.toContain('"command"');
    expect(pre.textContent!.endsWith('…')).toBe(true);
    await act(async () => card.querySelector<HTMLButtonElement>('.bh-tool-approval-fold')!.click());
    expect(pre.textContent).toContain("'line 79'");
  });
});

describe('Tool approval file diff', () => {
  it('diffs an edit line by line', () => {
    expect(diffLines('a\nb\nc\n', 'a\nB\nc\nd\n')).toEqual([
      { kind: 'context', text: 'a' },
      { kind: 'remove', text: 'b' },
      { kind: 'add', text: 'B' },
      { kind: 'context', text: 'c' },
      { kind: 'add', text: 'd' },
    ]);
  });

  it('reads native write, edit and str_replace_editor inputs', () => {
    expect(
      approvalFileChange('write', JSON.stringify({ file_path: 'a.ts', content: 'x\ny\n' })),
    ).toMatchObject({ path: 'a.ts', added: 2, removed: 0 });
    expect(
      approvalFileChange(
        'edit',
        JSON.stringify({ file_path: 'b.ts', old_string: 'one', new_string: 'two' }),
      ),
    ).toMatchObject({ path: 'b.ts', added: 1, removed: 1 });
    expect(
      approvalFileChange(
        'str_replace_editor',
        JSON.stringify({ command: 'str_replace', path: 'c.ts', old_str: 'x', new_str: 'y' }),
      ),
    ).toMatchObject({ path: 'c.ts', added: 1, removed: 1 });
    expect(approvalFileChange('bash', '{"command":"ls"}')).toBeUndefined();
    expect(approvalShellCommand('bash', '{"command":"ls -la","description":"List"}')).toEqual({
      command: 'ls -la',
      description: 'List',
    });
    expect(
      approvalShellCommand(
        'shell',
        JSON.stringify({ command: 'curl -sI https://example.com', reason: 'Needs network' }),
      ),
    ).toEqual({ command: 'curl -sI https://example.com', description: 'Needs network' });
    expect(approvalShellCommand('edit', '{"command":"ls"}')).toBeUndefined();
    expect(approvalFileChange('edit', 'not json')).toBeUndefined();
  });

  it('reads a reviewed Tob Memory diff with its base revision', () => {
    const base = 'a'.repeat(40);
    const save = approvalFileChange(
      'deepseekbot memory-save',
      JSON.stringify({
        command: 'memory-save',
        target: 'research',
        previousValue: { path: 'SOUL.md', revision: base },
        patch: {
          path: 'SOUL.md',
          expectedHead: base,
          diff: '--- a/SOUL.md\n+++ b/SOUL.md\n@@ -1,2 +1,2 @@\n # Soul\n-old\n+new\n',
        },
      }),
    );
    expect(save).toEqual({
      path: 'research · SOUL.md @ aaaaaaa',
      added: 1,
      removed: 1,
      lines: [
        { kind: 'context', text: '@@ -1,2 +1,2 @@' },
        { kind: 'context', text: '# Soul' },
        { kind: 'remove', text: 'old' },
        { kind: 'add', text: 'new' },
      ],
    });
    expect(
      approvalFileChange(
        'deepseekbot memory-restore-commit',
        JSON.stringify({
          target: 'research',
          patch: {
            sha: 'b'.repeat(40),
            expectedHead: base,
            diff: 'diff --git a/n.md b/n.md\nindex 1..2 100644\n--- a/n.md\n+++ b/n.md\n@@ -1 +1 @@\n-second\n+first\n',
          },
        }),
      ),
    ).toMatchObject({
      path: 'research · aaaaaaa → bbbbbbb',
      added: 1,
      removed: 1,
      lines: [
        { kind: 'context', text: 'diff --git a/n.md b/n.md' },
        { kind: 'context', text: '@@ -1 +1 @@' },
        { kind: 'remove', text: 'second' },
        { kind: 'add', text: 'first' },
      ],
    });
  });

  it('keeps a tool card to its summary and the choices, with the scope and details behind the info icon', async () => {
    const value = message();
    value.toolApprovalRequest!.effects = {
      changes: 'reversible',
      reach: 'workspace',
      personalData: false,
    };
    const card = await render(value);
    expect(card.querySelector('.bh-tool-approval-sentence')?.textContent).toBe('运行命令');
    expect(card.textContent).not.toContain('/qa');
    expect(card.textContent).not.toContain('可撤销更改');
    expect(card.textContent).not.toContain('换参数也一样');
    expect(card.textContent).not.toContain('不再询问');
    const tip = await infoTip(card);
    expect(tip).toContain('bash');
    expect(tip).toContain('工作目录：/qa');
    expect(tip).toContain('可撤销更改 · 工作区');
    expect(tip).toContain('换参数也一样');
    value.toolApprovalRequest!.effects = {
      changes: 'irreversible',
      reach: 'external',
      personalData: false,
    };
    const risky = await render(value);
    expect(risky.querySelector('.bh-tool-approval-effects')?.textContent).toBe(
      '不可撤销 · 外部影响',
    );
  });

  it('keeps the Host access warning and the scope behind the info icon, between the command and the choices', async () => {
    const value = message();
    value.approval = {
      masked: false,
      kind: 'tool-approval',
      botSlug: 'ada',
      state: 'pending',
      requestedAt: '2026-11-16T01:00:00Z',
      opaque: true,
    };
    const rows = (card: HTMLElement) =>
      [...card.children].map((row) =>
        ['bh-request-head', 'bh-request-summary', 'bh-tool-approval-actions'].find((hook) =>
          row.classList.contains(hook),
        ),
      );
    const card = await render(value);
    expect(rows(card)).toEqual([
      'bh-request-head',
      'bh-request-summary',
      'bh-tool-approval-actions',
    ]);
    expect(card.textContent).not.toContain(zhTranslate('approval.opaqueWarning'));
    const tip = await infoTip(card);
    expect(tip).toContain(zhTranslate('approval.opaqueWarning'));
    expect(tip).toContain('换参数也一样');
    const decided = await render(value, {}, 'allowed-once');
    expect(decided.textContent).not.toContain(zhTranslate('approval.opaqueWarning'));
  });

  it('keeps a Memory edit card to its summary and diff, with details behind the info icon', async () => {
    const value = message(
      'deepseekbot memory-save',
      JSON.stringify({
        command: 'memory-save',
        target: 'research',
        patch: {
          path: 'SOUL.md',
          expectedHead: 'a'.repeat(40),
          diff: '--- a/SOUL.md\n+++ b/SOUL.md\n@@ -1 +1 @@\n-old\n+new\n',
        },
      }),
    );
    value.toolApprovalRequest!.effects = {
      changes: 'reversible',
      reach: 'memory',
      personalData: false,
    };
    const card = await render(value);
    expect(card.querySelector('.bh-request-category')?.textContent).toBe('记忆');
    expect(card.querySelector('.bh-tool-approval-sentence')?.textContent).toBe(
      '修改 research 的记忆',
    );
    expect(card.querySelector('.bh-tool-approval-line')?.textContent).toBe('SOUL.md +1 −1');
    expect(card.querySelectorAll('.bh-tool-approval-diff-line')).toHaveLength(3);
    expect(card.querySelector('figcaption')).toBeNull();
    expect(card.textContent).not.toContain('/qa');
    expect(card.textContent).not.toContain('可撤销更改');
    expect(card.textContent).not.toContain('不再询问');
    const info = card.querySelector<HTMLButtonElement>('button[aria-label="详细信息"]')!;
    await act(async () => info.click());
    const tip = document.querySelector('[role="tooltip"]')?.textContent ?? '';
    expect(tip).toContain('research · SOUL.md @ aaaaaaa');
    expect(tip).not.toContain('/qa');
    expect(tip).toContain('可撤销更改 · 记忆');
    expect(tip).toContain('deepseekbot memory-save');
    expect(tip).toContain('选「总是允许」后，这个 Bot 修改你的 Bot 的记忆时不再问你。');
    expect(card.querySelectorAll('.bh-tool-approval-actions button')).toHaveLength(3);
  });

  it('renders the diff and folds long input', async () => {
    const content = Array.from({ length: 30 }, (_, index) => 'line ' + index).join('\n');
    const card = await render(
      message('write', JSON.stringify({ file_path: '/qa/notes.md', content }, null, 2)),
    );
    await act(async () => card.querySelector<HTMLButtonElement>('.bh-request-summary')!.click());
    expect(card.querySelector('figcaption')?.textContent).toBe('/qa/notes.md+30−0');
    expect(card.querySelectorAll('.bh-tool-approval-diff-line')).toHaveLength(12);
    const toggle = card.querySelector<HTMLButtonElement>('.bh-tool-approval-fold')!;
    expect(toggle.textContent).toBe('展开全部');
    await act(async () => toggle.click());
    expect(card.querySelectorAll('.bh-tool-approval-diff-line')).toHaveLength(30);
  });
});

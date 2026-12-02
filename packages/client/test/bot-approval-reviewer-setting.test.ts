// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { BotReviewerView, HostReviewerView } from '@botharness/host-client/approval-reviewer';
import type { BridgeCall } from '../src/client/bridge.js';
import { ApprovalReviewerModelSetting } from '../src/client/approval-reviewer-model-setting.js';
import { BotApprovalReviewerSetting } from '../src/client/bot-approval-reviewer-setting.js';
import { BridgeCallError } from '../src/client/bridge.js';
import { zhTranslate as t } from '../src/client/locale.js';
import type { ModelMenuItem } from '../src/client/model-menu.js';
import { refreshTeamMode } from '../src/client/team-state.js';
import { fakeTeamMode } from '../../host-client/test/reader-fixtures.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
  ...(await import('./primitive-mocks.js')).comboboxPrimitives(),
}));
vi.mock('../src/client/model-trigger.js', () => ({
  ModelTrigger: (props: {
    label: string;
    items: readonly ModelMenuItem[];
    value: string;
    placeholder: string;
    disabled?: boolean;
    onSelect(value: string): void;
  }) =>
    createElement(
      'div',
      { 'data-picker': props.value, 'data-label': props.label },
      props.items.find((item) => item.value === props.value)?.name ?? props.placeholder,
      props.items.map((item) =>
        createElement(
          'button',
          {
            key: item.value,
            disabled: props.disabled,
            onClick: () => props.onSelect(item.value),
          },
          item.name,
        ),
      ),
    ),
}));

const swift = { provider: 'alpha', model: 'swift' };
const steady = { provider: 'alpha', model: 'steady' };
const entry = (model: string) => ({
  provider: 'alpha',
  providerName: 'Alpha',
  model,
  modelName: model,
  efforts: [],
});
const refuse = (code: string, details: Record<string, unknown> = {}) => ({
  ok: false as const,
  error: { code, message: code, details },
});

let root: Root;
let host: HTMLDivElement;
let bot: BotReviewerView;
let hostView: HostReviewerView;
let viewer: { kind: 'owner' | 'member'; permissions: string[] };
let overrides: Partial<Record<string, BridgeCall>>;
let call: ReturnType<typeof vi.fn<BridgeCall>>;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  hostView = { follows: 'model', model: swift, available: true };
  bot = { override: null, effective: { ...hostView, source: 'host' } };
  viewer = { kind: 'owner', permissions: [] };
  overrides = {};
  call = vi.fn<BridgeCall>(async (method, payload) => {
    const override = overrides[method];
    if (override !== undefined) return override(method, payload);
    if (method === 'teamMode') return { ok: true, value: fakeTeamMode(viewer) };
    if (method === 'botApprovalReviewerModel') return { ok: true, value: bot };
    if (method === 'approvalReviewerModel') return { ok: true, value: hostView };
    if (method === 'modelCatalog')
      return { ok: true, value: { models: [entry('swift'), entry('steady')] } };
    throw new Error(`Unexpected ${method}`);
  });
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function show(): Promise<void> {
  await act(async () =>
    root.render(
      createElement(BotApprovalReviewerSetting, {
        botSlug: 'ada',
        actions: { teamCall: call },
        t,
      }),
    ),
  );
}

function option(name: string): HTMLButtonElement {
  const match = [...host.querySelectorAll('button')].find((node) => node.textContent === name);
  if (match === undefined) throw new Error(`Missing ${name}`);
  return match;
}

const row = () => host.querySelector('[data-bot-approval-reviewer]');
const calls = (method: string) => call.mock.calls.filter(([name]) => name === method);

it('never asks the Host about a Bot for a member without the permission', async () => {
  viewer = { kind: 'member', permissions: ['bots.manageAll'] };
  await show();
  expect(row()).toBeNull();
  expect(calls('botApprovalReviewerModel')).toHaveLength(0);
});

it.each(['bot-not-found', 'permission-required', 'method-not-found'])(
  'hides the row when the Host answers %s',
  async (code) => {
    viewer = { kind: 'member', permissions: ['approvals.reviewer'] };
    overrides['botApprovalReviewerModel'] = async () => refuse(code);
    await show();
    expect(row()).toBeNull();
    expect(host.textContent).toBe('');
  },
);

it('shows a member with the permission nothing until the Host confirms the Bot', async () => {
  viewer = { kind: 'member', permissions: ['approvals.reviewer'] };
  overrides['botApprovalReviewerModel'] = () => new Promise(() => {});
  await show();
  expect(row()).toBeNull();
});

it('shows the Owner a disabled loading row while the Host answers', async () => {
  overrides['botApprovalReviewerModel'] = () => new Promise(() => {});
  await show();
  expect(row()?.getAttribute('data-bot-approval-reviewer')).toBe('loading');
  expect(host.textContent).toContain(t('autoApproval.loading'));
});

it('offers the Host value, the own model and the catalog, and names the source', async () => {
  viewer = { kind: 'member', permissions: ['approvals.reviewer'] };
  await show();
  expect(host.querySelector('[data-picker]')?.getAttribute('data-picker')).toBe('@host');
  expect([...host.querySelectorAll('button')].map((node) => node.textContent)).toEqual([
    '跟随 Host（swift）',
    '使用这个 Bot 自己的模型',
    'swift',
    'steady',
  ]);
  expect(host.textContent).toContain('现在用 swift，跟随 Host。');
});

it('keeps naming the Host value after the Bot picks its own model', async () => {
  overrides['botApprovalReviewerModelSet'] = async () => ({
    ok: true,
    value: {
      override: 'bot',
      effective: { follows: 'bot', model: steady, available: true, source: 'bot' },
    },
  });
  await show();
  await act(async () => option('使用这个 Bot 自己的模型').click());
  expect(calls('botApprovalReviewerModelSet')[0]?.[1]).toEqual({ slug: 'ada', model: 'bot' });
  expect(host.textContent).toContain('现在用 steady，这个 Bot 自己的模型。');
  expect(option('跟随 Host（swift）').disabled).toBe(false);
});

it('sends a named model and resets to the Host with null', async () => {
  overrides['botApprovalReviewerModelSet'] = async (_method, payload) => {
    const model = (payload as { model: typeof steady | null }).model;
    return {
      ok: true,
      value:
        model === null
          ? bot
          : {
              override: model,
              effective: { follows: 'model', model, available: true, source: 'bot' },
            },
    };
  };
  await show();
  await act(async () => option('steady').click());
  expect(host.textContent).toContain('现在用 steady，单独指定。');
  await act(async () => option('跟随 Host（swift）').click());
  expect(calls('botApprovalReviewerModelSet').map(([, payload]) => payload)).toEqual([
    { slug: 'ada', model: steady },
    { slug: 'ada', model: null },
  ]);
  expect(host.textContent).toContain('现在用 swift，跟随 Host。');
});

it('says an unavailable choice falls back to the Host and keeps the choice listed', async () => {
  bot = {
    override: { provider: 'alpha', model: 'gone' },
    effective: { ...hostView, source: 'host' },
  };
  await show();
  expect(row()?.getAttribute('data-bot-approval-reviewer')).toBe('fallback');
  expect(host.querySelector('[role="status"]')?.textContent).toContain(
    '选的模型现在不可用，先用 Host 的设置：swift。',
  );
  expect(host.textContent).toContain('alpha / gone（不可用）');
});

it('says approvals go to a Human when no reviewer model can run', async () => {
  hostView = { follows: 'model', model: swift, available: false, unavailableReason: 'x' };
  bot = { override: null, effective: { ...hostView, source: 'host' } };
  await show();
  expect(host.textContent).toContain('审批模型现在不可用，所有审批都会发卡片给你。');
  expect(host.textContent).toContain('跟随 Host（不可用）');
});

it('names following each Bot when the Host does not name a model', async () => {
  hostView = { follows: 'bot', model: null };
  bot = { override: null, effective: { follows: 'bot', model: null, source: 'host' } };
  await show();
  expect(host.textContent).toContain('跟随 Host（每个 Bot 自己的模型）');
  expect(host.textContent).toContain('现在用 这个 Bot 自己的模型，跟随 Host。');
});

it('reads again after a failed read', async () => {
  let failing = true;
  overrides['botApprovalReviewerModel'] = async () =>
    failing ? refuse('internal') : { ok: true, value: bot };
  await show();
  expect(host.textContent).toContain('读取审批模型失败。');
  failing = false;
  await act(async () => option(t('autoApproval.reload')).click());
  expect(host.textContent).toContain('现在用 swift，跟随 Host。');
});

it.each([
  ['model-not-allowed', undefined, '你或这个 Bot 的 Owner 不能用这个模型，换一个。', false],
  ['permission-required', { permission: 'models.use' }, '你没有使用模型的权限', false],
  ['permission-required', { permission: 'approvals.reviewer' }, '你没有管理审批模型的权限', true],
  ['bot-not-found', undefined, '找不到这个 Bot', true],
  ['internal', undefined, '保存失败，再试一次。', false],
] as const)('explains a %s save refusal', async (code, details, text, locked) => {
  overrides['botApprovalReviewerModelSet'] = async () => refuse(code, details);
  await show();
  await act(async () => option('steady').click());
  expect(host.querySelector('[role="alert"]')?.textContent).toContain(text);
  expect(host.querySelector('[data-picker]')?.getAttribute('data-picker')).toBe('@host');
  expect(option('steady').disabled).toBe(locked);
});

it('disables the choice and says it is saving while the Host writes', async () => {
  overrides['botApprovalReviewerModelSet'] = () => new Promise(() => {});
  await show();
  await act(async () => option('steady').click());
  expect(host.textContent).toContain(t('autoApproval.reviewerModel.saving'));
  expect(option('steady').disabled).toBe(true);
});

it('removes the row when the permission is taken away while it is open', async () => {
  viewer = { kind: 'member', permissions: ['approvals.reviewer'] };
  await show();
  expect(row()).not.toBeNull();
  viewer = { kind: 'member', permissions: [] };
  await act(async () => refreshTeamMode(call));
  expect(row()).toBeNull();
});

async function showHost(
  actions: Partial<Parameters<typeof ApprovalReviewerModelSetting>[0]['actions']>,
): Promise<void> {
  await act(async () =>
    root.render(
      createElement(ApprovalReviewerModelSetting, {
        actions: {
          approvalReviewerModel: async () => ({ follows: 'bot' as const, model: null }),
          setApprovalReviewerModel: async () => ({ follows: 'bot' as const, model: null }),
          modelCatalog: async () => ({ models: [entry('swift')] }),
          ...actions,
        },
        t,
      }),
    ),
  );
}

it('hides the Host row from people the Host refuses', async () => {
  await showHost({
    approvalReviewerModel: async () => {
      throw new BridgeCallError('permission-required', 'x', { permission: 'approvals.reviewer' });
    },
  });
  expect(host.textContent).toBe('');
});

it('keeps a failed Host read visible and never shows a default as the value', async () => {
  await showHost({
    approvalReviewerModel: async () => {
      throw new Error('offline');
    },
  });
  expect(host.querySelector('[role="alert"]')?.textContent).toBe('读取审批模型失败。');
  expect(host.querySelector('[data-picker]')?.getAttribute('data-picker')).toBe('');
});

it('locks the Host row and explains it when the permission is gone', async () => {
  await showHost({
    setApprovalReviewerModel: async () => {
      throw new BridgeCallError('permission-required', 'x', { permission: 'approvals.reviewer' });
    },
  });
  await act(async () => option('swift').click());
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('你没有管理审批模型的权限');
  expect(option('swift').disabled).toBe(true);
});

it('shows and removes the Host row as the permission is granted and taken away while open', async () => {
  viewer = { kind: 'member', permissions: [] };
  const read = vi.fn(async () => {
    if (!viewer.permissions.includes('approvals.reviewer'))
      throw new BridgeCallError('permission-required', 'x', { permission: 'approvals.reviewer' });
    return { follows: 'bot' as const, model: null };
  });
  await act(async () => refreshTeamMode(call));
  await act(async () =>
    root.render(
      createElement(ApprovalReviewerModelSetting, {
        actions: {
          approvalReviewerModel: read,
          setApprovalReviewerModel: async () => ({ follows: 'bot' as const, model: null }),
          modelCatalog: async () => ({ models: [entry('swift')] }),
        },
        call,
        t,
      }),
    ),
  );
  expect(host.querySelector('[data-approval-reviewer-model]')).toBeNull();
  viewer = { kind: 'member', permissions: ['approvals.reviewer'] };
  await act(async () => refreshTeamMode(call));
  expect(host.querySelector('[data-approval-reviewer-model]')).not.toBeNull();
  viewer = { kind: 'member', permissions: [] };
  await act(async () => refreshTeamMode(call));
  expect(host.querySelector('[data-approval-reviewer-model]')).toBeNull();
  expect(read).toHaveBeenCalledTimes(3);
});

it('shows and removes the Host row from the Host access signal without reopening Settings', async () => {
  const streams: EventTarget[] = [];
  vi.stubGlobal(
    'EventSource',
    class extends EventTarget {
      readyState = 0;
      constructor() {
        super();
        streams.push(this);
      }
      close() {
        this.readyState = 2;
      }
    },
  );
  viewer = { kind: 'member', permissions: [] };
  const read = vi.fn(async () => {
    if (!viewer.permissions.includes('approvals.reviewer'))
      throw new BridgeCallError('permission-required', 'x', { permission: 'approvals.reviewer' });
    return { follows: 'bot' as const, model: null };
  });
  await act(async () =>
    root.render(
      createElement(ApprovalReviewerModelSetting, {
        actions: {
          approvalReviewerModel: read,
          setApprovalReviewerModel: async () => ({ follows: 'bot' as const, model: null }),
          modelCatalog: async () => ({ models: [entry('swift')] }),
        },
        call,
        t,
      }),
    ),
  );
  const stream = streams.at(-1)!;
  const shown = () => host.querySelector('[data-approval-reviewer-model]') !== null;
  await act(async () => stream.dispatchEvent(new Event('open')));
  await vi.waitFor(() => expect(calls('teamMode').length).toBeGreaterThan(1));
  expect(shown()).toBe(false);
  const reads = calls('teamMode').length;

  viewer = { kind: 'member', permissions: ['approvals.reviewer'] };
  await act(async () =>
    stream.dispatchEvent(
      new MessageEvent('resource/changed', {
        data: JSON.stringify({ resource: 'viewer-access', revision: 1 }),
      }),
    ),
  );
  await vi.waitFor(() => expect(shown()).toBe(true));
  expect(calls('teamMode')).toHaveLength(reads + 1);

  viewer = { kind: 'member', permissions: [] };
  await act(async () => {
    stream.dispatchEvent(new Event('error'));
    stream.dispatchEvent(new Event('open'));
  });
  await vi.waitFor(() => expect(shown()).toBe(false));
  await act(async () =>
    stream.dispatchEvent(
      new MessageEvent('resource/changed', {
        data: JSON.stringify({ resource: 'devices', revision: 2 }),
      }),
    ),
  );
  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(calls('teamMode')).toHaveLength(reads + 2);
});

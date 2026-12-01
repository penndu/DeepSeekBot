import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';

import { zhTranslate } from '../src/client/locale.js';
import {
  SessionAccountChip,
  SessionTargetChip,
  sessionTargetChipData,
} from '../src/client/session-target-chip.js';
import type { TurnTargetCatalog } from '@botharness/host-client/turn-target';

const catalog: TurnTargetCatalog = {
  engines: [
    {
      engine: 'codex',
      available: true,
      models: [{ id: 'gpt-6.2-sol', name: 'GPT-6.2-Sol', efforts: [] }],
    },
    {
      engine: 'claude',
      available: true,
      models: [{ id: 'claude-opus-5-5', name: 'Opus 5.5', efforts: [] }],
    },
  ],
};

it('makes the executing engine account available separately from the model', () => {
  expect(
    sessionTargetChipData({
      target: { kind: 'engine', engine: 'codex', account: 'ChatGPT Pro', model: 'fixture-model' },
      engine: { engine: 'codex', account: 'A later account' },
      t: zhTranslate,
    }),
  ).toMatchObject({ model: { label: 'fixture-model' }, accountTitle: 'Codex · ChatGPT Pro' });
});

it('can describe an older engine Session before its model is known', () => {
  expect(
    sessionTargetChipData({ engine: { engine: 'claude', account: 'Claude Max' }, t: zhTranslate }),
  ).toMatchObject({ accountTitle: 'Claude Code · Max', model: undefined });
});

it('does not attribute a native target to a previously used engine', () => {
  expect(
    sessionTargetChipData({
      target: { kind: 'dsh', provider: 'fixture-provider', model: 'fixture-model' },
      engine: { engine: 'codex', account: 'ChatGPT Pro' },
      t: zhTranslate,
    }).accountTitle,
  ).toBeUndefined();
});

it('uses a single provider badge and the model name in a Sessions row', () => {
  const result = renderToStaticMarkup(
    <SessionTargetChip
      target={{ kind: 'engine', engine: 'codex', account: 'ChatGPT pro', model: 'gpt-6.2-sol' }}
      route={{ provider: 'opencode-go', model: 'deepseek-v4.1-flash' }}
      catalog={catalog}
      t={zhTranslate}
    />,
  );
  expect(result).toContain('data-model-brand="openai"');
  expect(result).toContain('data-external-engine-badge');
  expect(result).toContain('aria-label="外部引擎"');
  expect(result).not.toContain('>订阅<');
  expect(result).not.toContain('ChatGPT');
  expect(result).toContain('>GPT-6.2-Sol<');
});

it('shows short names and distinguishes subscriptions from API routes', () => {
  const engine = renderToStaticMarkup(
    <SessionTargetChip
      target={{ kind: 'engine', engine: 'claude', account: 'Claude Max', model: 'claude-opus-5-5' }}
      catalog={catalog}
      t={zhTranslate}
    />,
  );
  expect(engine).toContain('>Opus 5.5<');
  expect(engine).not.toContain('Claude Code');
  expect(engine).not.toContain('Claude Max');
  expect(engine).toContain('data-external-engine-badge');
  const fallback = renderToStaticMarkup(
    <SessionTargetChip
      target={{ kind: 'dsh', provider: 'opencode-go', model: 'deepseek-v4.1-flash' }}
      engine={{ engine: 'codex', account: 'ChatGPT Pro' }}
      t={zhTranslate}
    />,
  );
  expect(fallback).toContain('data-model-brand="deepseek"');
  expect(fallback).not.toContain('data-external-engine-badge');
  expect(fallback).not.toContain('>API<');
});

it('can show an unknown model ID and omits a model label until an engine reports a model', () => {
  const raw = renderToStaticMarkup(
    <SessionTargetChip
      target={{ kind: 'engine', engine: 'claude', model: 'unknown-model' }}
      t={zhTranslate}
    />,
  );
  expect(raw).toContain('>unknown-model<');
  const missing = renderToStaticMarkup(
    <SessionTargetChip target={{ kind: 'engine', engine: 'claude' }} t={zhTranslate} />,
  );
  expect(missing).toBe('');
});

it('names the engine and account in the Session header with the external-engine badge', () => {
  const header = renderToStaticMarkup(
    <SessionAccountChip
      target={{ kind: 'engine', engine: 'codex', account: 'ChatGPT pro', model: 'gpt-6.2-sol' }}
      catalog={catalog}
      t={zhTranslate}
    />,
  );
  expect(header).toContain('>Codex · ChatGPT Pro<');
  expect(header).toContain('title="Codex · ChatGPT Pro · GPT-6.2-Sol · 外部引擎"');
  expect(header).toContain('data-model-brand="openai"');
  expect(header).toContain('aria-label="外部引擎"');
});

it('leaves the header of a native Session unchanged', () => {
  expect(
    renderToStaticMarkup(
      <SessionAccountChip
        target={{ kind: 'dsh', provider: 'fixture-provider', model: 'fixture-model' }}
        engine={{ engine: 'codex', account: 'ChatGPT Pro' }}
        t={zhTranslate}
      />,
    ),
  ).toBe('');
});

it.each(['someone@example.invalid', 'codex-default', 'codex-6f1a2b3c-0000-4000-8000-1234567890ab'])(
  'never shows %s as the account',
  (account) => {
    const header = renderToStaticMarkup(
      <SessionAccountChip
        target={{ kind: 'engine', engine: 'codex', account, model: 'gpt-6.2-sol' }}
        catalog={catalog}
        t={zhTranslate}
      />,
    );
    expect(header).toContain('>Codex<');
    expect(header).not.toContain(account);
  },
);

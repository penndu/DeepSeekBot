import { describe, expect, it, vi } from 'vitest';
import type { SessionModelState } from '@botharness/host-protocol/session-model';
import { sessionModel } from '@botharness/host-client/session-model';
import { en, zh } from '../src/features/sessions/strings';
import { sessionModelLabel } from '../src/ui/chat/session-model-label';

const api = { kind: 'model', provider: 'opencode-go', model: 'deepseek-v4.1-flash' } as const;
const engine = {
  kind: 'engine',
  engine: 'claude',
  accountId: 'work',
  model: 'claude-opus-5-5',
  effort: 'high',
} as const;
const catalog = {
  models: [
    {
      provider: api.provider,
      providerName: 'OpenCode Go',
      model: api.model,
      modelName: 'DeepSeek V4.1 Flash',
      defaultEffort: 'medium',
    },
  ],
  groups: [],
  engines: [
    {
      engine: 'claude' as const,
      available: true as const,
      accountId: 'work',
      accountName: 'Private account name',
      models: [{ id: engine.model, name: 'Claude Opus 5.5', efforts: [], defaultEffort: 'high' }],
    },
  ],
};
const state: SessionModelState = { override: engine, default: api };

describe('Session composer Model Choice', () => {
  it('saves and clears the choice on the exact Session and preserves Host refusals', async () => {
    const call = vi.fn().mockResolvedValueOnce(state).mockResolvedValueOnce({
      override: null,
      default: api,
      active: null,
    });
    await expect(sessionModel({ call }, 'ada', 'current', engine)).resolves.toEqual(state);
    await expect(sessionModel({ call }, 'ada', 'current', null)).resolves.toMatchObject({
      override: null,
      active: null,
    });
    expect(call.mock.calls).toEqual([
      ['sessionModel', { slug: 'ada', sessionId: 'current', choice: engine }],
      ['sessionModel', { slug: 'ada', sessionId: 'current', choice: null }],
    ]);
    const error = new Error('model-not-allowed');
    call.mockRejectedValueOnce(error);
    await expect(sessionModel({ call }, 'ada', 'current', engine)).rejects.toBe(error);
  });

  it('shows only the brand while resolving the display name', () => {
    expect(sessionModelLabel({ state, strings: en.sessionModel })).toEqual({
      brand: 'claude',
      external: true,
      accessible: 'Model choice',
      pending: false,
    });
  });

  it('uses the short name and localized effort', () => {
    expect(sessionModelLabel({ state, catalog, strings: zh.sessionModel })).toEqual({
      brand: 'claude',
      external: true,
      name: 'Opus 5.5',
      effort: '高',
      accessible: '模型选择，Opus 5.5，高，订阅',
      pending: false,
    });
  });

  it('shows next Turn only when an active Turn captured a different choice', () => {
    const pending = { state: { ...state, active: null }, catalog };
    expect(sessionModelLabel({ ...pending, strings: en.sessionModel }).name).toBe(
      'Next turn: Opus 5.5',
    );
    expect(sessionModelLabel({ ...pending, strings: zh.sessionModel }).name).toBe(
      '下一轮使用 Opus 5.5',
    );
    expect(
      sessionModelLabel({
        ...pending,
        state: { ...state, active: engine },
        strings: en.sessionModel,
      }).name,
    ).toBe('Opus 5.5');
  });
});

import { expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  stored: 'all',
  hosts: [] as { hostId: string }[],
  rows: [] as { hasSession: boolean }[],
  error: undefined as string | undefined,
}));
vi.mock('../src/cloud/native', () => ({
  useCloudSnapshot: () => ({ rows: state.rows, error: state.error }),
}));
vi.mock('../src/host/host-session', () => ({ useHostSession: () => ({ hosts: state.hosts }) }));
vi.mock('../src/host/native-conversation-filter', () => ({
  useConversationFilter: () => [state.stored, () => undefined],
}));

import { computerEnvironmentKey } from '../src/host/conversation-environments';
import { useEnvironmentScope } from '../src/host/environment-scope';

const scope = () => useEnvironmentScope()[0];

it('reads All as the only Computer until there is another environment', () => {
  expect(scope()).toBe('all');
  state.hosts = [{ hostId: 'a' }];
  expect(scope()).toBe(computerEnvironmentKey('a'));
  state.hosts = [{ hostId: 'a' }, { hostId: 'b' }];
  expect(scope()).toBe('all');
  state.stored = computerEnvironmentKey('b');
  expect(scope()).toBe(computerEnvironmentKey('b'));
});

it('keeps All with a cloud session, or while cloud services cannot be read', () => {
  state.stored = 'all';
  state.hosts = [{ hostId: 'a' }];
  state.rows = [{ hasSession: true }];
  expect(scope()).toBe('all');
  state.rows = [{ hasSession: false }];
  expect(scope()).toBe(computerEnvironmentKey('a'));
  state.error = 'STORAGE_UNAVAILABLE';
  expect(scope()).toBe('all');
});

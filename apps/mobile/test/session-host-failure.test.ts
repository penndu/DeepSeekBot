import { expect, it } from 'vitest';
import { MethodRefused } from '@botharness/host-client/client';
import { Unreachable } from '@botharness/host-client/client-errors';
import {
  sessionFailureNotice,
  sessionHostFailure,
} from '../src/features/sessions/session-host-failure';
import { en, zh } from '../src/features/sessions/strings';

const host = (hostName: string, hostVersion?: string) => ({
  hostId: hostName,
  hostName,
  client: {
    getSnapshot: () =>
      ({
        connection: { status: 'connected' },
        ...(hostVersion === undefined ? {} : { compatibility: { hostVersion } }),
      }) as never,
  },
});

it('treats a Host without the Session list method as outdated, never other refusals', () => {
  const missing = new MethodRefused('gateway/method-not-found', 'Unknown method');
  expect(sessionHostFailure(host('Old', '1.7.0'), missing)).toMatchObject({ outdated: true });
  expect(sessionHostFailure(host('Old'), new Unreachable('Not found', 404)).outdated).toBe(true);
  for (const error of [
    new MethodRefused('gateway/arguments-invalid', 'bad'),
    new Unreachable('Bad gateway', 502),
    new Error('timeout'),
  ])
    expect(sessionHostFailure(host('Any'), error).outdated).toBe(false);
});

it('asks to update Tobs only when every failed Host is outdated, and names each Host', () => {
  const old = sessionHostFailure(
    host('VPS-2c4g', '1.7.0'),
    new MethodRefused('gateway/method-not-found', 'Unknown method'),
  );
  const broken = sessionHostFailure(host('Laptop', '1.8.0'), new Error('timeout'));
  expect(sessionFailureNotice([old], zh.hostSessions, false)).toEqual({
    title: '这台电脑上的 Tobs 版本较旧，请在电脑上升级到 1.8.0。',
    detail: 'VPS-2c4g（Tobs 1.7.0）：会话需要 Tobs 1.8.0',
  });
  expect(sessionFailureNotice([old], en.hostSessions, true).title).toBe(
    'Tobs on VPS-2c4g is older. Update it to 1.8.0.',
  );
  expect(sessionFailureNotice([old, broken], en.hostSessions, true)).toEqual({
    title: 'Couldn’t load sessions.',
    detail: 'VPS-2c4g (Tobs 1.7.0): Sessions need Tobs 1.8.0\nLaptop (Tobs 1.8.0): timeout',
  });
  expect(sessionFailureNotice([], zh.hostSessions, true)).toEqual({ title: '加载会话失败。' });
});

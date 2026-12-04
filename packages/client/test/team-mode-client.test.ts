import { fakeTeamMode } from '../../host-client/test/reader-fixtures.js';
import { describe, expect, it, vi } from 'vitest';

import { BridgeCallError } from '../src/client/bridge.js';
import {
  createMember,
  loadTeamMode,
  parseTeamMode,
  setTeamMode,
  teamRefusal,
  validUsername,
} from '../src/client/team-bridge.js';
import { en, zh } from '../src/client/locale.js';
import { settingsSectionVisible, settingsSectionWritable } from '../src/client/settings-catalog.js';
import { renderTeamSignInPage } from '@botharness/host-client/shared/team-sign-in-page';

const viewer = {
  humanId: 'local-human',
  kind: 'owner' as const,
  displayName: 'Ada',
  mustChangePassword: false,
};

describe('Team mode bridge', () => {
  it('parses the Team mode view and drops malformed addresses', () => {
    const view = parseTeamMode({
      enabled: true,
      ownerPasswordSet: true,
      insecureHttpAllowed: false,
      memberUrls: ['https://host.example/botharness-device/team/', 7, ''],
      viewer,
    });
    expect(view.memberUrls).toEqual(['https://host.example/botharness-device/team/']);
    expect(view.viewer.kind).toBe('owner');
  });

  it('refuses a response without a valid viewer', () => {
    expect(() => parseTeamMode({ enabled: true, viewer: { humanId: 'x', kind: 'guest' } })).toThrow(
      'invalid teamMode response',
    );
  });

  it('surfaces Host refusal codes as typed refusals', async () => {
    const call = vi.fn(async () => ({
      ok: false as const,
      error: { code: 'owner-password-required', message: 'set a password first', details: {} },
    }));
    const failure = await setTeamMode(call, true).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(BridgeCallError);
    expect(teamRefusal(failure)).toBe('owner-password-required');
    expect(call).toHaveBeenCalledWith('teamModeSet', { enabled: true }, undefined);
    expect(teamRefusal(new BridgeCallError('something-else', 'x'))).toBeUndefined();
  });

  it('requires the one-time password in a create response', async () => {
    const member = { humanId: 'h-bob', username: 'bob', displayName: 'Bob', status: 'active' };
    await expect(
      createMember(async () => ({ ok: true, value: { member } }), {
        username: 'bob',
        displayName: 'Bob',
      }),
    ).rejects.toThrow('invalid memberCreate response');
    const created = await createMember(
      async () => ({ ok: true, value: { member, initialPassword: 'k3y-once' } }),
      { username: 'bob', displayName: 'Bob' },
    );
    expect(created.initialPassword).toBe('k3y-once');
  });

  it('reads the Team mode view through the teamMode method', async () => {
    const call = vi.fn(async () => ({
      ok: true as const,
      value: fakeTeamMode(viewer),
    }));
    await loadTeamMode(call);
    expect(call).toHaveBeenCalledWith('teamMode', {}, undefined);
  });

  it('accepts the agreed username shape only', () => {
    expect(validUsername('bob')).toBe(true);
    expect(validUsername('bob.smith-2_x')).toBe(true);
    expect(validUsername('b')).toBe(false);
    expect(validUsername('Bob')).toBe(false);
    expect(validUsername('.bob')).toBe(false);
    expect(validUsername('a'.repeat(33))).toBe(false);
  });

  it('ships every Team string in both languages', () => {
    const keys = (table: Record<string, string>) =>
      Object.keys(table).filter((key) => key.startsWith('team.'));
    expect(keys(zh).sort()).toEqual(keys(en).sort());
    expect(keys(en).length).toBeGreaterThan(40);
  });
});

describe('Team sign-in page', () => {
  it('escapes the Host name and stamps the CSP nonce on inline code', () => {
    const html = renderTeamSignInPage({
      language: 'en',
      hostName: '<img src=x onerror=alert(1)>',
      nonce: 'n0nce',
    });
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('<style nonce="n0nce">');
    expect(html).toContain('<script nonce="n0nce">');
    expect(html.match(/<script/gu)).toHaveLength(1);
  });

  it('disables the form and explains why on an insecure transport', () => {
    const html = renderTeamSignInPage({
      language: 'zh',
      hostName: 'Office',
      nonce: 'x',
      insecure: true,
    });
    expect(html).toContain('lang="zh-CN"');
    expect(html).toContain('此地址不安全');
    expect(html).toMatch(/<button type="submit" disabled>/u);
  });

  it('posts to the sibling sign-in route and maps every refusal code', () => {
    const html = renderTeamSignInPage({ language: 'en', hostName: 'Office', nonce: 'x' });
    expect(html).toContain("fetch('sign-in'");
    for (const code of [
      'credentials-invalid',
      'rate-limited',
      'insecure-transport',
      'team-mode-off',
      'member-suspended',
    ])
      expect(html).toContain(`"${code}"`);
  });
});

describe('Team change-password page', () => {
  it('asks for the one-time and new password and posts to the sibling password route', () => {
    const html = renderTeamSignInPage({
      language: 'en',
      hostName: 'Office',
      nonce: 'x',
      step: 'change-password',
      displayName: '<b>Bob</b>',
    });
    expect(html).toContain('Choose a new password');
    expect(html).toContain('&lt;b&gt;Bob&lt;/b&gt;');
    expect(html).toContain('name="current"');
    expect(html).toContain('name="next"');
    expect(html).toContain("fetch('password'");
    expect(html).not.toContain("fetch('sign-in'");
    expect(html).toContain('At least 10 characters.');
  });
});

describe('member view of Bot settings', () => {
  it('shows shared model settings and keeps other Host configuration with the Owner', () => {
    const member = { member: true, team: undefined };
    for (const id of [
      'account',
      'general',
      'appearance',
      'notifications',
      'shortcuts',
      'team',
      'model-presets',
    ])
      expect(settingsSectionVisible(id, member)).toBe(true);
    for (const id of [
      'models',
      'im-apps',
      'devices',
      'data-privacy',
      'advanced',
      'plugins',
      'auto-approval',
    ])
      expect(settingsSectionVisible(id, member)).toBe(false);
  });

  it('opens auto approval to members who hold the reviewer permission', () => {
    const viewer = (permissions: string[]) => ({
      member: true,
      team: {
        humanId: 'ann',
        kind: 'member' as const,
        displayName: 'Ann',
        mustChangePassword: false,
        owner: false,
        permissions,
        roleIds: [],
      },
    });
    for (const id of ['auto-approval', 'environment-approvals']) {
      expect(settingsSectionVisible(id, viewer(['approvals.reviewer']))).toBe(true);
      expect(settingsSectionWritable(id, viewer(['approvals.reviewer']))).toBe(true);
      expect(settingsSectionVisible(id, viewer(['approvals.opaqueTools']))).toBe(false);
    }
  });

  it('shows the isolation trial notice only while Team mode is in trial', () => {
    const trial = renderTeamSignInPage({
      language: 'zh',
      hostName: 'Office',
      nonce: 'x',
      isolation: 'trial',
    });
    expect(trial).toContain('data-team-isolation="trial"');
    expect(trial).toContain('试用阶段');
    expect(
      renderTeamSignInPage({
        language: 'en',
        hostName: 'Office',
        nonce: 'x',
        isolation: 'enforced',
      }),
    ).not.toContain('data-team-isolation');
    const render = (isolation: 'trial' | 'enforced', memberEngines: 'allowed' | 'blocked') =>
      renderTeamSignInPage({
        language: 'zh',
        hostName: 'Office',
        nonce: 'x',
        isolation,
        memberEngines,
      });
    expect(render('enforced', 'allowed')).toContain(
      '使用订阅账号（Claude Code、Codex）的 Bot 除外',
    );
    expect(render('enforced', 'blocked')).not.toContain('data-team-isolation');
    expect(render('trial', 'allowed')).toContain('使用订阅账号的 Bot 还能改动这些数据');
    expect(render('trial', 'blocked')).toBe(render('trial', 'allowed'));
  });

  it('reads isolation from teamMode and defaults to trial', () => {
    const viewer = {
      kind: 'owner',
      humanId: 'h',
      displayName: 'Owner',
      owner: true,
      permissions: [],
      roleIds: [],
    };
    expect(parseTeamMode({ enabled: true, viewer }).isolation).toBe('trial');
    expect(parseTeamMode({ enabled: true, isolation: 'enforced', viewer }).isolation).toBe(
      'enforced',
    );
  });
});

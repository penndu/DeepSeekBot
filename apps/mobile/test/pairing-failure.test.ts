import { describe, expect, it } from 'vitest';

import { clearsPastedLink, pairingFailureText } from '../src/ui/pairing-failure';
import { t } from '../src/ui/strings';
import { en, zh } from '../src/features/environments/pairing-strings';

it('points both phone locales to the current Host pairing controls', () => {
  expect(en.pairChoice.connectPath).toEqual(['Bot settings', 'Connections & devices']);
  expect(zh.pairChoice.connectPath).toEqual(['Bot 设置', '连接与设备']);
  expect(en.pairChoice.lanPath).toEqual(['Bot settings', 'Connections & devices', 'Same Wi-Fi']);
  expect(zh.pairChoice.lanPath).toEqual(['Bot 设置', '连接与设备', '同一 Wi-Fi']);
  expect(en.pairChoice.tailscalePath).toEqual([
    'Bot settings',
    'Connections & devices',
    'Tailscale',
  ]);
  expect(zh.pairChoice.tailscalePath).toEqual(['Bot 设置', '连接与设备', 'Tailscale']);
  expect(en.pairChoice.privateHint).toContain('Manage Docker relay → Show phone pairing code');
  expect(zh.pairChoice.privateHint).toContain('管理 Docker 中继 → 显示手机配对码');
  expect(en.pairAccount.empty).toContain('Bot settings → Connections & devices → Tobs Connect');
  expect(zh.pairAccount.empty).toContain('Bot 设置 → 连接与设备 → Tobs Connect');
});

describe('pairing failure text', () => {
  it('talks about the code when a scan fails', () => {
    expect(pairingFailureText('offer-expired', 'qr')).toBe(t.pairRefused['offer-expired']);
    expect(pairingFailureText('link-invalid', 'qr')).toBe(t.pairRefused['link-invalid']);
    expect(pairingFailureText('offer-expired', 'image')).toBe(t.pairRefused['offer-expired']);
    expect(pairingFailureText('link-invalid', 'image')).toBe(t.pairRefused['link-invalid']);
  });

  it('talks about the link when a pasted or opened link fails', () => {
    for (const method of ['paste', 'deep_link'] as const) {
      expect(pairingFailureText('link-invalid', method)).toBe(t.pairRefusedLink['link-invalid']);
      expect(pairingFailureText('offer-invalid', method)).toBe(t.pairRefusedLink['offer-invalid']);
      expect(pairingFailureText('offer-expired', method)).toBe(t.pairRefusedLink['offer-expired']);
    }
  });

  it('keeps the shared wording for failures that are not about the link', () => {
    expect(pairingFailureText('unreachable', 'paste')).toBe(t.pairRefused.unreachable);
    expect(pairingFailureText('no-route', 'paste')).toBe(t.pairRefused['no-route']);
  });

  it('explains both causes of a relay refusal and keeps the link for retry', () => {
    const code = 'private-relay-admission-refused';
    expect(pairingFailureText(code, 'qr')).toBe(t.pairRefused[code]);
    expect(pairingFailureText(code, 'paste')).toBe(t.pairRefusedLink[code]);
    expect(en.pairRefused[code]).toMatch(/shows Connected.*retry.*new pairing code/u);
    expect(en.pairRefusedLink[code]).toMatch(/shows Connected.*retry.*new pairing link/u);
    expect(zh.pairRefused[code]).toMatch(/已连接.*重试.*新的配对码/u);
    expect(zh.pairRefusedLink[code]).toMatch(/已连接.*重试.*新的配对链接/u);
    expect(clearsPastedLink(code, 'paste')).toBe(false);
  });
});

describe('clearing a pasted link', () => {
  it('clears a pasted link that can never pair', () => {
    for (const code of ['link-invalid', 'link-expired', 'offer-invalid', 'offer-expired'] as const)
      expect(clearsPastedLink(code, 'paste')).toBe(true);
  });

  it('keeps the link when the failure is not about it, or when nothing was pasted', () => {
    expect(clearsPastedLink('unreachable', 'paste')).toBe(false);
    expect(clearsPastedLink('storage-failure', 'paste')).toBe(false);
    expect(clearsPastedLink('offer-expired', 'qr')).toBe(false);
    expect(clearsPastedLink('offer-expired', 'deep_link')).toBe(false);
  });
});

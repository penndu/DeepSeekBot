import { describe, expect, it } from 'vitest';

import { parseBrowserApproval } from '@botharness/host-protocol/browser-approval';
import { browserApprovalAccess } from '../../browser/src/approval-access.js';
import { browserAddress, browserApproval } from '../src/workspaces/browser-approval.js';

const access = { target: 'local', profile: 'work' };
const open = (url: unknown, extra: Record<string, unknown> = {}) =>
  browserApproval('browser_open', { url, ...extra }, access)?.address;

describe('browser approval facts', () => {
  it('gives the real host, its registrable part, the port and the rest of the address', () => {
    expect(open('https://login.bank.example.co.uk:8443/transfer?to=1#top')).toEqual({
      scheme: 'https',
      host: 'login.bank.example.co.uk',
      registrable: 'example.co.uk',
      port: '8443',
      rest: '/transfer?to=1#top',
    });
    expect(open('http://localhost:3000')).toEqual({
      scheme: 'http',
      host: 'localhost',
      port: '3000',
      rest: '/',
    });
    expect(open('https://northwind.github.io/x')?.registrable).toBe('northwind.github.io');
    expect(open('https://0x7f.1/')).toEqual({ scheme: 'https', host: '127.0.0.1', rest: '/' });
    expect(open('https://[::1]/')?.host).toBe('[::1]');
  });

  it('never lets sign-in details, escapes or look-alike characters stand in for the host', () => {
    const spoof = open('https://bank.example:pw@evil.test/bank.example');
    expect(spoof).toEqual({
      scheme: 'https',
      host: 'evil.test',
      registrable: 'evil.test',
      credentials: true,
      rest: '/bank.example',
    });
    expect(JSON.stringify(spoof)).not.toContain('pw');
    expect(open('https://:pw@evil.test/')).toMatchObject({ host: 'evil.test', credentials: true });
    expect(open('https://bank.example\\@evil.test/')?.host).toBe('bank.example');
    expect(open('https://\u0430pple.com/')).toMatchObject({
      host: 'xn--pple-43d.com',
      unicode: '\u0430pple.com',
    });
    expect(open('https://b\u0430nk.evil.test/')?.registrable).toBe('evil.test');
    expect(open('https://exa%6dple.com/')?.host).toBe('example.com');
    expect(open('https://bank.example/\u202egpj.exe')?.rest).toBe('/%E2%80%AEgpj.exe');
    expect(open('https://bank.example/a b')?.rest).toMatch(/^[!-~]+$/u);
    expect(open('https://bank.example./x')?.host).toBe('bank.example.');
  });

  it('bounds a long path and says so, never the host', () => {
    const long = open(`https://${'a'.repeat(60)}.${'b'.repeat(60)}.example/${'p'.repeat(900)}`);
    expect(long?.rest).toHaveLength(300);
    expect(long?.cut).toBe(true);
    expect(long?.host).toBe(`${'a'.repeat(60)}.${'b'.repeat(60)}.example`);
  });

  it('shows no address for anything but a plain open of one http address', () => {
    for (const url of ['javascript:alert(1)', 'file:///etc/hosts', 'HTTPS://bank.example', '', 7])
      expect(open(url)).toBeUndefined();
    for (const url of ['https://', 'https://bank.example%2f.evil.test', 'https://a:99999/'])
      expect(open(url)).toBeUndefined();
    expect(open('https://bank.example', { newWindow: true })).toBeUndefined();
    expect(open('https://bank.example', { action: 'open' })).toBeUndefined();
    const tabs = (action: string) =>
      browserApproval('browser_tabs', { action, url: 'https://bank.example' }, access);
    expect(tabs('open')?.address?.host).toBe('bank.example');
    for (const action of ['select', 'close', 'list']) expect(tabs(action)?.address).toBeUndefined();
    expect(browserApproval('browser_click', { url: 'https://bank.example' }, access)).toEqual({
      target: 'local',
      profile: 'work',
    });
    expect(browserApproval('browser_open', { url: 'https://bank.example' }, undefined)).toBe(
      undefined,
    );
    expect(
      browserApproval('browser_open', { url: 'https://a.example' }, { target: 'elsewhere' }),
    ).toBeUndefined();
  });

  it('names a Bot Browser profile and never claims an account the Host does not know', () => {
    expect(browserApprovalAccess('local', () => 'work')).toEqual({
      target: 'local',
      profile: 'work',
    });
    expect(browserApprovalAccess('container', () => '')).toEqual({
      target: 'container',
      profile: '',
    });
    for (const target of ['extension', 'daily-control', 'profile-control'])
      expect(
        browserApprovalAccess(target, () => {
          throw new Error('not read');
        }),
      ).toEqual({ target });
  });

  it('reads its own output and drops what it cannot trust', () => {
    const good = browserApproval('browser_open', { url: 'https://bank.example/x' }, access)!;
    expect(parseBrowserApproval(JSON.parse(JSON.stringify(good)))).toEqual(good);
    expect(parseBrowserApproval({ target: 'other' })).toBeUndefined();
    expect(parseBrowserApproval({ target: 'local', profile: 7 })).toBeUndefined();
    expect(parseBrowserApproval({ target: 'local', profile: 'x'.repeat(65) })).toBeUndefined();
    for (const patch of [
      { host: 'b\u0430nk.example' },
      { host: 'bank.example evil' },
      { registrable: 'ank.example' },
      { registrable: 'evil.test' },
      { rest: '/\u202e' },
      { scheme: 'ftp' },
      { port: '80 evil' },
      { note: 'x' },
    ])
      expect(parseBrowserApproval({ ...good, address: { ...good.address, ...patch } })).toEqual({
        target: 'local',
        profile: 'work',
      });
    expect(browserAddress('https://bank.example/x')).toEqual(good.address);
  });
});

import { Context } from '@deepseek-ai/cordis';
import { describe, expect, it, vi } from 'vitest';
import { hostLoginUrl } from '../src/runtime/host-login-url.js';

const base = 'http://127.0.0.1:12000/';

function host() {
  const ctx = new Context();
  ctx.provide('webServer', {});
  return ctx;
}

describe('Host login URL', () => {
  it('uses the legacy Connection URL when available', () => {
    const authenticatedUrl = vi.fn((url: string) => `${url}?token=legacy`);
    const ctx = host();
    ctx.provide('connection', { authenticatedUrl });
    expect(hostLoginUrl(ctx, base)).toBe(`${base}?token=legacy`);
    expect(authenticatedUrl).toHaveBeenCalledExactlyOnceWith(base);
  });

  it('uses the token provider WebServer entry when Connection has no URL', () => {
    const ctx = host();
    ctx.on('webserver/entry-url', (url, entries) => {
      entries.push({ label: 'Pair a client', url: `${url}?token=pairing`, open: false });
      entries.push({ label: 'dsh web', url: `${url}?token=owner`, open: true });
    });
    expect(hostLoginUrl(ctx, base)).toBe(`${base}?token=owner`);
  });

  it.each([
    ['no provider', []],
    ['another authority', ['http://127.0.0.1:12001/?token=owner']],
    ['a different route', [`${base}connect?token=owner`]],
    ['an empty token', [`${base}?token=`]],
    ['repeated query values', [`${base}?token=first&token=second`]],
    ['ambiguous entries', [`${base}?token=first`, `${base}?token=second`]],
  ])('refuses %s', (_reason, urls) => {
    const ctx = host();
    ctx.on('webserver/entry-url', (_url, entries) => {
      for (const url of urls) entries.push({ label: 'dsh web', url, open: true });
    });
    expect(hostLoginUrl(ctx, base)).toBeUndefined();
  });
});

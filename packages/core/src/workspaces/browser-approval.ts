import { domainToUnicode } from 'node:url';
import { getDomain } from 'tldts';

import {
  BROWSER_APPROVAL_TARGETS,
  browserAddressValid,
  type BrowserApproval,
  type BrowserApprovalAddress,
} from '@botharness/host-protocol/browser-approval';

import type { BrowserAccessFacts } from '../kernel/browser-access.js';

const REST = 300;

function openedUrl(toolName: string, args: unknown): string | undefined {
  if (typeof args !== 'object' || args === null || Array.isArray(args)) return undefined;
  const { url, action, ...beside } = args as Record<string, unknown>;
  if (typeof url !== 'string' || Object.keys(beside).length > 0) return undefined;
  if (toolName === 'browser_open' && action === undefined) return url;
  return toolName === 'browser_tabs' && action === 'open' ? url : undefined;
}

export function browserAddress(url: string): BrowserApprovalAddress | undefined {
  if (!/^https?:\/\//u.test(url)) return undefined;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  const scheme = parsed.protocol === 'https:' ? 'https' : 'http';
  const host = parsed.hostname;
  const registrable = getDomain(host, { allowPrivateDomains: true, validateHostname: false });
  const unicode = host.includes('xn--') ? domainToUnicode(host) : host;
  const whole = `${parsed.pathname}${parsed.search}${parsed.hash}`.replace(
    /[^!-~]/gu,
    encodeURIComponent,
  );
  const address: BrowserApprovalAddress = {
    scheme,
    host,
    ...(registrable !== null && (host === registrable || host.endsWith(`.${registrable}`))
      ? { registrable }
      : {}),
    ...(unicode === '' || unicode === host ? {} : { unicode }),
    ...(parsed.port === '' ? {} : { port: parsed.port }),
    ...(parsed.username === '' && parsed.password === '' ? {} : { credentials: true as const }),
    rest: whole.slice(0, REST),
    ...(whole.length > REST ? { cut: true as const } : {}),
  };
  return browserAddressValid(address) ? address : undefined;
}

export function browserApproval(
  toolName: string,
  args: unknown,
  access: BrowserAccessFacts | undefined,
): BrowserApproval | undefined {
  const target = BROWSER_APPROVAL_TARGETS.find((name) => name === access?.target);
  if (access === undefined || target === undefined) return undefined;
  const url = openedUrl(toolName, args);
  const address = url === undefined ? undefined : browserAddress(url);
  return {
    target,
    ...(access.profile === undefined ? {} : { profile: access.profile }),
    ...(address === undefined ? {} : { address }),
  };
}

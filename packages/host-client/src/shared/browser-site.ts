import type {
  BrowserApproval,
  BrowserApprovalAddress,
} from '@botharness/host-protocol/browser-approval';

import { shownLine } from './shown-line';

export interface BrowserSiteAddress {
  scheme: string;
  before: string;
  strong: string;
  after: string;
  rest: string;
  insecure: boolean;
  credentials: boolean;
  cut: boolean;
  unicode?: string;
}

export interface BrowserSiteView {
  target: BrowserApproval['target'];
  session: 'pages' | 'page';
  profile?: string;
  open?: 'here' | 'tab';
  address?: BrowserSiteAddress;
}

function addressView(address: BrowserApprovalAddress): BrowserSiteAddress {
  const { host, registrable } = address;
  const strong = registrable ?? host;
  return {
    scheme: `${address.scheme}://`,
    before: host.slice(0, host.length - strong.length),
    strong,
    after: address.port === undefined ? '' : `:${address.port}`,
    rest: address.rest === '/' ? '' : `${address.rest}${address.cut === true ? '…' : ''}`,
    insecure: address.scheme === 'http',
    credentials: address.credentials === true,
    cut: address.cut === true,
    ...(address.unicode === undefined ? {} : { unicode: shownLine(address.unicode, 255) }),
  };
}

export function browserSiteView(
  toolName: string,
  approval: BrowserApproval | undefined,
): BrowserSiteView | undefined {
  if (approval === undefined || !toolName.startsWith('browser_')) return undefined;
  const { target, profile, address } = approval;
  const open =
    address === undefined
      ? undefined
      : toolName === 'browser_open'
        ? 'here'
        : toolName === 'browser_tabs'
          ? 'tab'
          : undefined;
  return {
    target,
    session: target === 'extension' || target === 'daily-control' ? 'page' : 'pages',
    ...(profile === undefined || profile === '' ? {} : { profile: shownLine(profile, 40) }),
    ...(open === undefined ? {} : { open, address: addressView(address!) }),
  };
}

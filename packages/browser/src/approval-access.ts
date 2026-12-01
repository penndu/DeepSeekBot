import type { BrowserAccessFacts } from '../../core/src/kernel/browser-access.js';

export function browserApprovalAccess(target: string, profileOf: () => string): BrowserAccessFacts {
  return target === 'local' || target === 'container'
    ? { target, profile: profileOf() }
    : { target };
}

import { createAppearanceControl } from '../../src/appearance/control.js';

export function createTestAppearanceControl(now = Date.now) {
  const signal = new AbortController().signal;
  const owner = { key: 'test-owner', signal, isCurrent: () => true };
  const host = createAppearanceControl(now);
  return {
    dispose: host.dispose,
    fetch: (request: Request) => host.fetch(request, owner),
  };
}

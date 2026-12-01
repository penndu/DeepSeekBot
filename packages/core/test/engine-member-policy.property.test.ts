import fc from 'fast-check';
import { expect, it, vi } from 'vitest';
import { createEngineGateway } from '../src/engines/engine-gateway.js';
import { EngineHost } from '../src/engines/engine-host.js';
import { createTempRoot } from './helpers.js';
import { memoryDsh } from './fixtures/engine-dsh.js';

it('refuses stored and inherited member engine choices before either engine opens', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.constantFrom<'codex' | 'claude'>('codex', 'claude'),
      fc.constantFrom<'orchestrator' | 'assignment'>('orchestrator', 'assignment'),
      fc.boolean(),
      async (engine, role, inherited) => {
        const dsh = memoryDsh();
        const openCodex = vi.fn();
        const openClaude = vi.fn();
        const host = new EngineHost({
          root: createTempRoot('engine-member-policy-'),
          local: true,
          gateway: createEngineGateway(),
          sessions: () => dsh.store,
          persistence: () => dsh.persistence,
          inheritedChoice: () => (inherited ? { engine } : undefined),
          memberEngineBlocked: () => true,
          openCodex,
          openClaude,
        });
        try {
          if (!inherited) host.store.select('member', role, engine, {});
          await expect(
            host.runTurn({
              botSlug: 'member',
              sessionId: 'member-session',
              channelId: undefined,
              role,
              input: 'hello',
              instructions: '',
              signal: new AbortController().signal,
              tools: [],
              execute: async () => '',
            }),
          ).rejects.toMatchObject({ code: 'engine-member-unisolated' });
          expect(openCodex).not.toHaveBeenCalled();
          expect(openClaude).not.toHaveBeenCalled();
        } finally {
          await host.close();
        }
      },
    ),
    { numRuns: 16 },
  );
});

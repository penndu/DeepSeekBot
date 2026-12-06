import { expect, it } from 'vitest';
import { MethodRefused } from '../src/client-errors';
import { sessionTranscript, SESSION_TRANSCRIPT_PAGE_BYTES } from '../src/session-detail';

const answer = (extra: Record<string, unknown>) => ({
  role: 'assignment',
  items: [{ kind: 'reply', text: 'Done', at: '2026-12-06T00:00:00.000Z' }],
  omitted: 40,
  running: false,
  seq: 9,
  ...extra,
});

it('asks for one transcript page and reads where it starts', async () => {
  const calls: unknown[] = [];
  const page = await sessionTranscript(
    {
      call: async (_method: string, args?: Record<string, unknown>) => {
        calls.push(args);
        return answer({ start: 40 });
      },
    },
    'ada',
    's1',
    { before: 60, maxBytes: SESSION_TRANSCRIPT_PAGE_BYTES },
  );
  expect(calls).toEqual([{ slug: 'ada', sessionId: 's1', before: 60, maxBytes: 49152 }]);
  expect(page.start).toBe(40);
  expect(page.omitted).toBe(40);
});

it('leaves start unset for an older Host that cannot page', async () => {
  const page = await sessionTranscript({ call: async () => answer({}) }, 'ada', 's1', {
    maxBytes: SESSION_TRANSCRIPT_PAGE_BYTES,
  });
  expect(page.start).toBeUndefined();
  expect(page.omitted).toBe(40);
});

it('asks an older Host that refuses the window for its default transcript', async () => {
  const calls: unknown[] = [];
  const page = await sessionTranscript(
    {
      call: async (_method: string, args?: Record<string, unknown>) => {
        calls.push(args);
        if (args?.['maxBytes'] !== undefined)
          throw new MethodRefused('gateway/arguments-invalid', 'unexpected "maxBytes"');
        return answer({});
      },
    },
    'ada',
    's1',
    { maxBytes: SESSION_TRANSCRIPT_PAGE_BYTES },
  );
  expect(calls).toEqual([
    { slug: 'ada', sessionId: 's1', maxBytes: SESSION_TRANSCRIPT_PAGE_BYTES },
    { slug: 'ada', sessionId: 's1' },
  ]);
  expect(page.start).toBeUndefined();
});

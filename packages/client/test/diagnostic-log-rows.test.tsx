// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { dialogPrimitives } = await import('./primitive-mocks.js');

  return {
    ...(await import('./primitive-mocks.js')).shellPrimitives(),
    ...dialogPrimitives(),
  };
});

import { readDiagnosticLogRows } from '../src/client/diagnostic-logs-dialog.js';

const row = {
  id: 7,
  ts: 1,
  source: 'host',
  category: 'host.error',
  level: 'error',
  code: 'boot-failed',
  fields: { attempt: 2, detail: null },
};

function respond(body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('readDiagnosticLogRows', () => {
  it('returns well-formed Host rows unchanged', async () => {
    respond({ entries: [row], completeness: { primary: 'ok' } });
    await expect(readDiagnosticLogRows('error', new AbortController().signal)).resolves.toEqual({
      entries: [row],
      hostAvailable: true,
    });
  });

  it.each([
    ['a null entry', [null]],
    ['missing fields', [{ ...row, fields: undefined }]],
    ['a nested field value', [{ ...row, fields: { nested: { a: 1 } } }]],
    ['a numeric code', [{ ...row, code: 3 }]],
  ])('rejects %s so the caller falls back', async (_name, entries) => {
    respond({ entries });
    await expect(readDiagnosticLogRows('error', new AbortController().signal)).rejects.toThrow(
      'operation-failed',
    );
  });
});

// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ProfileBackupSettings } from '../src/client/profile-backup.js';
import { zhTranslate as t } from '../src/client/locale.js';
import { buttonNamed, dialog } from './primitive-mocks.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => {
  const { dialogPrimitives, shellPrimitives } = await import('./primitive-mocks.js');
  return { ...shellPrimitives(), ...dialogPrimitives() };
});

let node: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const writeText = vi.fn<(text: string) => Promise<void>>(async () => {});
const fetcher = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', fetcher);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  fetcher.mockReset();
  writeText.mockClear();
  fetcher.mockResolvedValueOnce(Response.json({ restored: false, bots: [] }));
  node = document.createElement('div');
  document.body.append(node);
  root = createRoot(node);
});

afterEach(async () => {
  await act(async () => root.unmount());
  node.remove();
  Reflect.deleteProperty(navigator, 'clipboard');
  vi.unstubAllGlobals();
});

async function openAndPrepare(): Promise<void> {
  await act(async () => root.render(<ProfileBackupSettings t={t} />));
  await act(async () => buttonNamed(t('backup.open')).click());
  await act(async () => buttonNamed(t('backup.prepare')).click());
}

it('shows the collected file count and bytes while the download is pending', async () => {
  vi.useFakeTimers();
  try {
    fetcher.mockResolvedValueOnce(
      Response.json({
        bots: 24,
        files: 100,
        estimatedBytes: 125 * 1024 * 1024,
        sessions: { count: 4 },
        token: 'fixture-token',
        collectProgress: true,
      }),
    );
    let resolveDownload: (response: Response) => void = () => {};
    const download = new Promise<Response>((resolve) => {
      resolveDownload = resolve;
    });
    fetcher.mockReturnValueOnce(download);
    fetcher.mockResolvedValueOnce(
      Response.json({ filesDone: 17, filesTotal: 100, bytes: 32 * 1024 * 1024 }),
    );
    await openAndPrepare();
    await act(async () => buttonNamed(t('backup.download')).click());
    await act(async () => vi.advanceTimersByTimeAsync(350));
    expect(dialog().querySelector('[role="progressbar"]')?.textContent).toBe(
      '收集文件 · 17/100 个文件 · 32.0 MiB',
    );
    expect(fetcher).toHaveBeenLastCalledWith(
      expect.any(String),
      expect.objectContaining({ headers: { 'x-backup-progress': 'fixture-token' } }),
    );
    await act(async () => resolveDownload(new Response(null, { status: 504 })));
    expect(dialog().querySelector('[role="progressbar"]')).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it('shows a preview diagnosis and copies only the public fields', async () => {
  fetcher.mockResolvedValueOnce(
    Response.json(
      {
        error: {
          code: 'backup-source-not-readable',
          message: 'private token and file contents',
          details: {
            step: 'collect',
            errno: 'EACCES',
            syscall: 'stat',
            path: '<profile>/attachments/文件.txt',
            version: '1.8.0',
            os: 'win32',
            stack: 'C:\\Users\\private',
          },
        },
      },
      { status: 400 },
    ),
  );
  await openAndPrepare();
  expect(dialog().querySelector('[role="alert"]')?.textContent).toBe(t('backup.error.notReadable'));
  expect(dialog().textContent).toContain(
    t('backup.failedStep', { step: t('backup.step.collect') }),
  );
  expect(dialog().textContent).toContain('backup-source-not-readable');
  expect(buttonNamed(t('diagnosticLogs.title'))).toBeTruthy();
  expect(buttonNamed(t('bugReport.title'))).toBeTruthy();
  await act(async () => buttonNamed(t('backup.copyError')).click());
  expect(writeText).toHaveBeenCalledExactlyOnceWith(
    [
      'Code: backup-source-not-readable',
      'Step: collect',
      'HTTP status: 400',
      'Errno: EACCES',
      'Syscall: stat',
      'Path: <profile>/attachments/文件.txt',
      'Tobs version: 1.8.0',
      'OS: win32',
    ].join('\n'),
  );
  expect(dialog().textContent).toContain(t('diagnosticLogs.copied'));
});

it.each([
  {
    response: () =>
      Response.json(
        { error: { code: 'new-code', message: 'secret', details: { step: 'write' } } },
        { status: 400 },
      ),
    code: 'new-code',
    visible: 'new-code',
    reason: t('backup.error'),
  },
  {
    response: () => new Response('private gateway body', { status: 504 }),
    code: 'http-error',
    visible: 'HTTP 504',
    reason: t('backup.error.backup-request-timeout'),
  },
  {
    response: () => {
      throw new DOMException('private endpoint', 'TimeoutError');
    },
    code: 'backup-request-timeout',
    visible: 'backup-request-timeout',
    reason: t('backup.error.backup-request-timeout'),
  },
  {
    response: () => {
      throw new TypeError('private endpoint');
    },
    code: 'backup-connection-failed',
    visible: 'backup-connection-failed',
    reason: t('backup.error.backup-connection-failed'),
  },
])(
  'retains a copyable collect diagnosis for $code',
  async ({ response, code, visible, reason }) => {
    fetcher.mockImplementationOnce(async () => response());
    await openAndPrepare();
    expect(dialog().querySelector('[role="alert"]')?.textContent).toBe(reason);
    expect(dialog().textContent).toContain(
      t('backup.failedStep', { step: t('backup.step.collect') }),
    );
    expect(dialog().textContent).toContain(visible);
    await act(async () => buttonNamed(t('backup.copyError')).click());
    const copied = writeText.mock.calls[0]?.[0];
    expect(copied).toContain(`Code: ${code}\nStep: collect`);
    expect(copied).toContain('Tobs version:');
    expect(copied).toContain('OS:');
    expect(copied).not.toMatch(/private|secret/u);
  },
);

import { safeAttachmentName } from '../attachments/store.js';
import { MemoryFileError } from './file-actions.js';
import { MemoryPathError } from './jail.js';
import type { MemoryService } from './service.js';

export const MEMORY_FILE_DOWNLOAD_PATH = '/api/botharness/memory/file';
export const MEMORY_FILE_SLICE_MAX = 512 * 1024;

function sliceOf(url: URL): { offset: number; length: number; size?: number } | undefined | null {
  const [offset, length, size] = ['offset', 'length', 'size'].map((name) => {
    const text = url.searchParams.get(name);
    return text === null ? undefined : /^\d{1,15}$/u.test(text) ? Number(text) : Number.NaN;
  });
  if (offset === undefined && length === undefined && size === undefined) return undefined;
  if (
    offset === undefined ||
    length === undefined ||
    Number.isNaN(offset) ||
    Number.isNaN(size) ||
    !(length >= 1 && length <= MEMORY_FILE_SLICE_MAX)
  )
    return null;
  return { offset, length, ...(size === undefined ? {} : { size }) };
}

export function createMemoryFileHttp(
  memory: MemoryService,
): (request: Request) => Promise<Response> {
  return async (request) => {
    if (request.method !== 'GET')
      return new Response(null, { status: 405, headers: { allow: 'GET' } });
    const url = new URL(request.url);
    const slug = url.searchParams.get('slug');
    const path = url.searchParams.get('path');
    if (!slug || path === null) return new Response('slug and path are required', { status: 400 });
    const slice = sliceOf(url);
    if (slice === null)
      return Response.json(
        {
          error: { code: 'invalid-input', message: `offset and length 1-${MEMORY_FILE_SLICE_MAX}` },
        },
        { status: 400, headers: { 'cache-control': 'no-store' } },
      );
    try {
      const file = memory.downloadFile(slug, path, request.signal, slice);
      if (slice?.size !== undefined && slice.size !== file.size) {
        void file.body.cancel();
        return Response.json(
          { error: { code: 'changed', message: 'Memory file changed; read it again' } },
          { status: 409, headers: { 'cache-control': 'no-store' } },
        );
      }
      const name = safeAttachmentName(file.name);
      const ascii = name.replace(/[^\x20-\x7e]|["\\]/gu, '_');
      return new Response(file.body, {
        headers: {
          'content-type': 'application/octet-stream',
          'content-length': String(file.length ?? file.size),
          'x-botharness-total-bytes': String(file.size),
          'content-disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name).replaceAll("'", '%27')}`,
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        },
      });
    } catch (error) {
      if (error instanceof MemoryPathError || error instanceof MemoryFileError) {
        return Response.json(
          {
            error: {
              code: error instanceof MemoryFileError ? error.code : 'invalid-path',
              message: error.message,
            },
          },
          {
            status:
              error instanceof MemoryFileError && ['unknown-bot', 'not-found'].includes(error.code)
                ? 404
                : 400,
            headers: { 'cache-control': 'no-store' },
          },
        );
      }
      throw error;
    }
  };
}

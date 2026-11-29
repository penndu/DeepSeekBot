import type { Context } from '@deepseek-ai/cordis';

interface WebEntryUrl {
  label: string;
  url: string;
  open: boolean;
}

declare module '@deepseek-ai/cordis' {
  interface Events {
    'webserver/entry-url'(baseUrl: string, entries: WebEntryUrl[]): void;
  }
}

export function hostLoginUrl(ctx: Context, baseUrl: string): string | undefined {
  const connection: unknown = ctx.get('connection');
  if (
    typeof connection === 'object' &&
    connection !== null &&
    'authenticatedUrl' in connection &&
    typeof connection.authenticatedUrl === 'function'
  ) {
    const url: unknown = connection.authenticatedUrl(baseUrl);
    return typeof url === 'string' ? url : undefined;
  }

  const webServer = ctx.get('webServer');
  if (webServer === undefined) return;
  const entries: WebEntryUrl[] = [];
  ctx.emit(webServer, 'webserver/entry-url', baseUrl, entries);
  const matches = entries.filter((entry) => entry.label === 'dsh web' && entry.open);
  if (matches.length !== 1) return;

  const entry = URL.parse(matches[0]!.url);
  const base = new URL(baseUrl);
  if (
    entry?.origin === base.origin &&
    entry.pathname === base.pathname &&
    !entry.username &&
    !entry.password &&
    !entry.hash &&
    entry.searchParams.getAll('token').length === 1 &&
    entry.searchParams.get('token')
  )
    return entry.href;
}

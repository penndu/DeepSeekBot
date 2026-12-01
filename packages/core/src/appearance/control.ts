import { randomUUID } from 'node:crypto';

export const APPEARANCE_CONTROL_PATH = '/api/botharness/appearance-control';
interface Command {
  id: string;
  expiresAt: number;
  patch?: unknown;
  wallpaper?: unknown;
  recovery?: unknown;
  notifications?: unknown;
  hostLook?: unknown;
  connection?: unknown;
  settings?: unknown;
  expectedRevision?: string;
}
export interface AppearanceAuthority {
  key: string;
  signal: AbortSignal;
  isCurrent(): boolean;
}

const SHORT_POLL_LEASE_MS = 6600;

interface Client {
  id: string;
  token: string;
  platform: 'web' | 'desktop';
  seen: number;
  shortPoll: boolean;
  authority: AppearanceAuthority;
  revoke: () => void;
  finishHold?: () => void;
  pending?: {
    command: Command;
    authority: AppearanceAuthority;
    delivered: boolean;
    finish: (response: Response) => void;
  };
}
const json = (value: unknown, status = 200) => Response.json(value, { status });
const refused = (code: string, status = 409, message = code) =>
  json({ error: { code, message } }, status);
const record = (v: unknown): Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
export function createAppearanceControl(now = Date.now) {
  const clients = new Map<string, Client>();
  const remove = (client: Client, code = 'appearance-client-stale') => {
    clients.delete(client.id);
    client.authority.signal.removeEventListener('abort', client.revoke);
    client.finishHold?.();
    client.pending?.finish(refused(code));
  };
  return {
    dispose: () => {
      for (const client of clients.values()) remove(client);
    },
    async fetch(request: Request, authority: AppearanceAuthority): Promise<Response> {
      if (!authority.isCurrent()) return refused('appearance-unauthorized', 401);
      for (const client of clients.values())
        if (now() - client.seen >= 30000 || client.authority.signal.aborted) remove(client);
      if (request.method === 'GET') {
        for (const client of clients.values()) if (!client.authority.isCurrent()) remove(client);
        return json({
          clients: [...clients.values()].map(({ id, platform }) => ({ id, platform })),
        });
      }
      const raw = await request.text();
      if (raw.length > 270000) return refused('appearance-invalid-input', 400);
      let input: Record<string, unknown>;
      try {
        input = record(JSON.parse(raw));
      } catch {
        return refused('appearance-invalid-input', 400);
      }
      if (!authority.isCurrent()) return refused('appearance-unauthorized', 401);
      if (
        raw.length > 4096 &&
        !(input.action === 'request' && record(input.wallpaper).action === 'append')
      )
        return refused('appearance-invalid-input', 400);
      if (input.action === 'register') {
        if (clients.size >= 32) return refused('appearance-client-limit');
        if (input.platform !== 'web' && input.platform !== 'desktop')
          return refused('appearance-invalid-input', 400);
        const client: Client = {
          id: randomUUID(),
          token: randomUUID(),
          platform: input.platform,
          seen: now(),
          shortPoll: input.hold === false,
          authority,
          revoke: () => remove(client, 'appearance-client-unavailable'),
        };
        clients.set(client.id, client);
        authority.signal.addEventListener('abort', client.revoke, { once: true });
        return json({
          clientId: client.id,
          token: client.token,
          ...(client.shortPoll ? { shortPoll: true } : {}),
        });
      }
      if (typeof input.clientId !== 'string') return refused('appearance-client-required', 400);
      const client = clients.get(input.clientId);
      if (!client) return refused('appearance-client-stale', 404);
      if (input.action === 'request') {
        if (
          [
            input.patch,
            input.wallpaper,
            input.recovery,
            input.notifications,
            input.hostLook,
            input.connection,
            input.settings,
          ].filter((v) => v !== undefined).length > 1
        )
          return refused('appearance-invalid-input', 400);
        if (input.patch !== undefined && typeof input.expectedRevision !== 'string')
          return refused('appearance-revision-required', 400);
        const deadline = input.hostLook !== undefined || input.settings !== undefined;
        if (
          input.settings !== undefined &&
          record(input.settings).patch !== undefined &&
          typeof input.expectedRevision !== 'string'
        )
          return refused('appearance-revision-required', 400);
        if (
          deadline &&
          (typeof input.expiresAt !== 'number' ||
            !Number.isFinite(input.expiresAt) ||
            input.expiresAt <= now())
        )
          return refused('appearance-request-stale');
        const expiresAt = deadline
          ? Math.min(now() + 8000, input.expiresAt as number)
          : now() + 8000;
        if (!client.authority.isCurrent()) {
          client.revoke();
          return refused('appearance-client-unavailable');
        }
        if (client.pending) return refused('appearance-client-busy');
        if (!client.shortPoll || now() - client.seen >= SHORT_POLL_LEASE_MS)
          return refused('appearance-client-unavailable');
        const command: Command = {
          id: randomUUID(),
          expiresAt,
          ...(input.connection === undefined ? {} : { connection: input.connection }),
          ...(input.settings === undefined
            ? {}
            : {
                settings: input.settings,
                ...(typeof input.expectedRevision === 'string'
                  ? { expectedRevision: input.expectedRevision }
                  : {}),
              }),
          ...(input.hostLook === undefined
            ? {}
            : { hostLook: input.hostLook, expectedRevision: input.expectedRevision as string }),
          ...(input.notifications === undefined
            ? {}
            : {
                notifications: input.notifications,
                expectedRevision: input.expectedRevision as string,
              }),
          ...(input.recovery === undefined
            ? {}
            : { recovery: input.recovery, expectedRevision: input.expectedRevision as string }),
          ...(input.wallpaper === undefined
            ? {}
            : { wallpaper: input.wallpaper, expectedRevision: input.expectedRevision as string }),
          ...(input.patch === undefined
            ? {}
            : { patch: input.patch, expectedRevision: input.expectedRevision as string }),
        };
        return new Promise<Response>((resolve) => {
          const finish = (response: Response) => {
            delete client.pending;
            clearTimeout(timer);
            authority.signal.removeEventListener('abort', revoke);
            resolve(response);
          };
          const revoke = () => finish(refused('appearance-unauthorized', 401));
          const timer = setTimeout(
            () => finish(refused('appearance-client-timeout')),
            Math.max(0, expiresAt - now()),
          );
          client.pending = {
            command,
            authority,
            delivered: false,
            finish,
          };
          if (authority.signal !== client.authority.signal)
            authority.signal.addEventListener('abort', revoke, { once: true });
        });
      }
      if (input.token !== client.token) return refused('appearance-client-token-invalid', 403);
      if (authority.key !== client.authority.key) return refused('appearance-client-stale', 404);
      if (input.action === 'unregister') {
        remove(client);
        return json({ ok: true });
      }
      if (input.action === 'reply') {
        if (client.pending && !client.pending.authority.isCurrent()) {
          client.pending.finish(refused('appearance-unauthorized', 401));
          return refused('appearance-request-stale');
        }
        if (
          !client.pending?.delivered ||
          client.pending.command.id !== input.requestId ||
          now() >= client.pending.command.expiresAt
        )
          return refused('appearance-request-stale');
        const result = record(input.result);
        const { code, message } = record(result.error);
        client.pending.finish(
          typeof code === 'string'
            ? refused(
                code,
                409,
                typeof message === 'string' && message.length <= 300 ? message : code,
              )
            : json(result),
        );
        return json({ ok: true });
      }
      if (input.action !== 'poll') return refused('appearance-invalid-input', 400);
      if (!client.authority.isCurrent() || !authority.isCurrent()) {
        client.revoke();
        return refused('appearance-unauthorized', 401);
      }
      client.seen = now();
      if (client.shortPoll) {
        const pending = client.pending;
        if (pending && !pending.authority.isCurrent()) {
          pending.finish(refused('appearance-unauthorized', 401));
          return json({ command: null });
        }
        if (
          !pending ||
          pending.delivered ||
          request.signal.aborted ||
          pending.command.expiresAt <= now()
        )
          return json({ command: null });
        pending.delivered = true;
        return json({ command: pending.command });
      }
      if (client.finishHold) return refused('appearance-client-busy');
      return new Promise<Response>((resolve) => {
        const finish = () => {
          clearTimeout(timer);
          request.signal.removeEventListener('abort', finish);
          delete client.finishHold;
          resolve(json({ command: null }));
        };
        const timer = setTimeout(finish, 15000);
        client.finishHold = finish;
        request.signal.addEventListener('abort', finish, { once: true });
        if (request.signal.aborted) finish();
      });
    },
  };
}

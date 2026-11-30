import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { vi } from 'vitest';

import { apply } from '../src/client/index.js';
import { zh, type ComputerKey, type ComputerTranslate } from '../src/client/locale.js';

export const t = ((key: ComputerKey, params?: Record<string, unknown>): string => {
  let text: string = zh[key];
  if (params === undefined) return text;
  for (const [name, value] of Object.entries(params)) {
    text = text.replace(`{${name}}`, String(value));
  }
  return text;
}) as unknown as ComputerTranslate;

interface EntryProps {
  readonly scope: 'channel' | 'personabot';
  readonly channelId: string;
  readonly botSlug: string | undefined;
  readonly actions: unknown;
  readonly setExpanded?: (expanded: boolean) => void;
  readonly setExpandable?: (expandable: boolean) => void;
}

interface EntryRegistration {
  readonly component: (props: EntryProps) => ReactElement;
  readonly headerAction?: (props: EntryProps) => ReactElement;
}

export type RpcCall = (
  channel: string,
  endpoint: string,
  payload: unknown,
) => Promise<
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly error: { readonly message?: string } }
>;

export interface MountedView {
  readonly container: HTMLElement;
  render: () => Promise<void>;
  hide: () => Promise<void>;
  dispose: () => Promise<void>;
}

function mountSurface(
  which: 'body' | 'header',
  rpcCall: RpcCall,
  botSlug: string | undefined,
  status: { probeAvailable?: boolean; state?: string } = {},
  renderDiagnostics = () => createElement('div', { role: 'dialog' }, 'diagnostics'),
): MountedView & { expandableCalls: boolean[]; expandCalls: boolean[] } {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({
      ok: true,
      json: async () => ({
        provider: 'docker',
        probe: { available: status.probeAvailable ?? true },
        status: { state: status.state ?? 'stopped' },
      }),
    })),
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  const entries: EntryRegistration[] = [];
  const settings = {
    get: () => ({
      getSnapshot: () => ({ status: 'ready' as const, value: undefined, writable: true }),
      subscribe: () => () => {},
      set: async () => {},
    }),
  };
  const ctx = {
    locale: { bind: () => t, register: () => () => {} },
    inject: (deps: string[], callback: (context: unknown) => void) => {
      if (deps.includes('configForms')) {
        callback({ configForms: settings });
        return;
      }
      if (deps.includes('uiWorkspace')) {
        callback({
          uiWorkspace: { pickDirectory: async () => null },
          slots: {
            inject: (_name: string, register: () => void) => {
              register();
            },
            register: () => () => {},
          },
        });
        return;
      }
      callback({
        channelSidebar: {
          register: (entry: EntryRegistration) => {
            entries.push(entry);
            return () => {};
          },
        },
        connection: { rpc: { call: rpcCall } },
        get: (key: string) =>
          key === 'botharnessComputerSetupDiagnostics' ? renderDiagnostics : undefined,
      });
    },
    effect: (callback: () => unknown) => {
      callback();
    },
  };
  apply(ctx as unknown as Parameters<typeof apply>[0]);
  const registration = entries[0];
  if (registration === undefined) throw new Error('computer entry was not registered');
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const component = which === 'header' ? registration.headerAction : registration.component;
  if (component === undefined) throw new Error(`computer entry has no ${which}`);
  const expandableCalls: boolean[] = [];
  const expandCalls: boolean[] = [];
  return {
    container,
    expandableCalls,
    expandCalls,
    async render() {
      await act(async () => {
        root.render(
          createElement(component, {
            scope: 'personabot',
            channelId: 'dm-ada',
            botSlug,
            actions: undefined,
            setExpanded: (expanded: boolean) => {
              expandCalls.push(expanded);
            },
            setExpandable: (expandable: boolean) => {
              expandableCalls.push(expandable);
            },
          }),
        );
      });
    },
    async hide() {
      await act(async () => root.render(null));
    },
    async dispose() {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

export function mountEntry(
  rpcCall: RpcCall,
  botSlug: string | undefined,
  status: { probeAvailable?: boolean; state?: string } = {},
): MountedView {
  return mountSurface('body', rpcCall, botSlug, status);
}

export function mountHeader(
  rpcCall: RpcCall,
  botSlug: string | undefined,
): ReturnType<typeof mountSurface> {
  return mountSurface('header', rpcCall, botSlug);
}

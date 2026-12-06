import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';

import { build } from 'tsdown';
import { afterAll, beforeAll, describe, expect, it, onTestFinished } from 'vitest';
import { Context } from '@deepseek-ai/cordis';
import type { SessionEventLikeEntry } from '@deepseek-ai/dsh-api-session-controller/client';
import type { ConversationNodeDefinitionInput } from '@deepseek-ai/dsh-client-ui-conversation/client';
import { SessionSeq, type SessionEvent } from '@deepseek-ai/dsh-session/types';

import { clientBundleOptions } from '../../../tsdown.config.js';

interface LoadedEntry {
  id: string;
  factory: (require: (id: string) => unknown) => Record<string, unknown>;
}

const requireFromTest = createRequire(import.meta.url);
const { JSDOM } = requireFromTest('jsdom');
const browserDom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'http://localhost',
});
const tempDir = mkdtempSync(join(tmpdir(), 'botharness-client-bundle-'));

const BASELINE_MODULES = new Set([
  'react',
  'react/jsx-runtime',
  'react/jsx-dev-runtime',
  'react-dom',
  'react-dom/client',
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-client-ui-primitives',
  '@deepseek-ai/dsh-client-ui-dockkit',
  '@deepseek-ai/dsh-api-gateway/client',
]);

function isBaselineModule(id: string): boolean {
  return BASELINE_MODULES.has(id) || id.startsWith('react/');
}

function baselineModuleStub(id: string): Record<string, unknown> {
  if (id === '@deepseek-ai/dsh-api-gateway/client') {
    return {
      RemoteJournalStream: class {},
      RemoteSnapshotStream: class {},
      RemoteStream: class {},
      RemoteStreamCarrierError: class extends Error {},
    };
  }
  if (id === '@deepseek-ai/dsh-client-store') {
    return {
      createSnapshotStore(initial: Record<string, unknown>) {
        let snapshot = initial;
        const listeners = new Set<() => void>();
        return {
          getSnapshot: () => snapshot,
          set(next: Record<string, unknown>) {
            snapshot = next;
            for (const listener of listeners) listener();
          },
          subscribe(listener: () => void) {
            listeners.add(listener);
            return () => {
              listeners.delete(listener);
            };
          },
          update(recipe: (draft: Record<string, unknown>) => void) {
            snapshot = { ...snapshot };
            recipe(snapshot);
            for (const listener of listeners) listener();
          },
        };
      },
    };
  }
  const stub: Record<string, unknown> = {};
  return new Proxy(stub, {
    get: (target, property) => {
      if (typeof property !== 'string') return undefined;
      if (!(property in target)) target[property] = () => null;
      return target[property];
    },
  });
}

const shellRequire = (id: string): unknown =>
  id.startsWith('@deepseek-ai/') ? baselineModuleStub(id) : requireFromTest(id);

const requireFromCore = createRequire(new URL('../../core/package.json', import.meta.url));

function readSdkFunctions<T extends object>(
  name: string,
  exports: unknown,
  keys: readonly (keyof T & string)[],
): T {
  if (typeof exports !== 'object' || exports === null) {
    throw new Error(`Expected ${name} to export a module`);
  }
  for (const key of keys) {
    if (typeof Reflect.get(exports, key) !== 'function') {
      throw new Error(`Expected ${name} to export ${key} as a function`);
    }
  }
  return exports as T;
}

function loadDshBrowserBundle(path: string): Record<string, unknown> {
  let loaded: LoadedEntry | undefined;
  vm.runInNewContext(readFileSync(requireFromTest.resolve(path), 'utf8'), {
    window: { __ModuleLoader__: { load: (value: LoadedEntry) => (loaded = value) } },
  });
  if (loaded === undefined) throw new Error(`The DSH browser bundle did not register: ${path}`);
  const requireDshModule = (id: string) => {
    if (id === '@deepseek-ai/cordis' || id === '@deepseek-ai/dsh-client-store')
      return requireFromTest(id);
    if (id === 'zod') return requireFromCore(id);
    if (id === '@tanstack/react-virtual') return {};
    return shellRequire(id);
  };
  return loaded.factory(Object.assign(requireDshModule, { asset: (name: string) => name }));
}

function assembleDshChat(definitions: ConversationNodeDefinitionInput[]) {
  const conversationModule = '@deepseek-ai/dsh-client-ui-conversation/client';
  const {
    ConversationEventRegistry,
    ConversationViewRegistry,
    ConversationNodeAssembler,
    inspectRequestPrompt,
  } = readSdkFunctions<
    Pick<
      typeof import('@deepseek-ai/dsh-client-ui-conversation/client'),
      | 'ConversationEventRegistry'
      | 'ConversationViewRegistry'
      | 'ConversationNodeAssembler'
      | 'inspectRequestPrompt'
    >
  >(conversationModule, loadDshBrowserBundle(conversationModule), [
    'ConversationEventRegistry',
    'ConversationViewRegistry',
    'ConversationNodeAssembler',
    'inspectRequestPrompt',
  ]);
  const chatModule = '@deepseek-ai/dsh-client-ui-chat/client';
  const { apply } = readSdkFunctions<
    Pick<typeof import('@deepseek-ai/dsh-client-ui-chat/client'), 'apply'>
  >(chatModule, loadDshBrowserBundle(chatModule), ['apply']);
  const context = new Context();
  onTestFinished(() => context.fiber.dispose());
  const events = new ConversationEventRegistry(context);
  const views = new ConversationViewRegistry(context);
  context.provide('connection', { state: {} });
  const chatContext = context.extend({
    uiConversation: { events, views, inspectRequestPrompt, groups: { register: () => {} } },
    uiSession: { provide: () => {} },
    locale: { register: () => {}, bind: () => (key: string) => key },
    configForms: { get: () => ({ getSnapshot: () => ({ value: {} }), subscribe: () => () => {} }) },
    slots: { inject: () => {}, register: () => {}, registerFactory: () => {} },
  });
  apply(chatContext);
  for (const definition of definitions) events.register(definition);
  return new ConversationNodeAssembler(events, views);
}

let bundleCode = '';
let entry: LoadedEntry | undefined;

function loadedEntry(): LoadedEntry {
  if (entry === undefined) throw new Error('the bundle did not call __ModuleLoader__.load');
  return entry;
}

beforeAll(async () => {
  await build({ ...clientBundleOptions, config: false, outDir: tempDir });
  bundleCode = readFileSync(join(tempDir, 'client.js'), 'utf8');
  const sandbox = {
    crypto: browserDom.window.crypto,
    document: browserDom.window.document,
    MutationObserver: browserDom.window.MutationObserver,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
    window: Object.assign(browserDom.window, {
      matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
      __ModuleLoader__: {
        load: (loaded: LoadedEntry) => {
          entry = loaded;
        },
      },
    }),
    fetch: globalThis.fetch,
    setTimeout: browserDom.window.setTimeout.bind(browserDom.window),
    clearTimeout: browserDom.window.clearTimeout.bind(browserDom.window),
    setInterval: browserDom.window.setInterval.bind(browserDom.window),
    clearInterval: browserDom.window.clearInterval.bind(browserDom.window),
    queueMicrotask,
    TextEncoder,
    TextDecoder,
    AbortController,
    AbortSignal,
    EventTarget,
    console,
  };
  vm.createContext(sandbox);
  new vm.Script(bundleCode, { filename: 'client.js' }).runInContext(sandbox);
}, 60_000);

afterAll(() => {
  browserDom.window.close();
  rmSync(tempDir, { recursive: true, force: true });
});

describe('@botharness/ui browser bundle', () => {
  it('does not defer Node environment reads to browser interactions', () => {
    expect(bundleCode).not.toMatch(/\bprocess\.env\b/);
    expect(bundleCode).not.toMatch(/require\(["']node:/);
  });
  it('self-registers with the lazy-CJS module-loader contract', () => {
    const loaded = loadedEntry();
    expect(loaded.id).toBe('@botharness/ui');
    expect(loaded.factory).toBeTypeOf('function');
  });

  it('uses a package ID that the RC2 Client Modules HMR path can resolve', () => {
    expect(loadedEntry().id).not.toMatch(/\/client$/);
  });

  it('externalizes the shell baseline and inlines everything else', () => {
    const required = [...bundleCode.matchAll(/require\("([^"]+)"\)/g)].map((match) => match[1]);
    expect(required.length).toBeGreaterThan(0);
    expect(required.every((id) => id !== undefined && isBaselineModule(id))).toBe(true);
    expect(required).toContain('@deepseek-ai/dsh-client-ui-primitives');
    const nonBaselineShell = required.filter(
      (id) => typeof id === 'string' && id.startsWith('@deepseek-ai/') && !BASELINE_MODULES.has(id),
    );
    expect(nonBaselineShell).toEqual([]);
  });

  it('inlines Base UI instead of requiring it from the shell', () => {
    expect(bundleCode).not.toMatch(/require\("@base-ui/);
    expect(bundleCode).toContain('data-tobs-dialog-viewport');
  });

  it('inlines dockview with only its structural stylesheet, themed through DSH tokens', () => {
    expect(bundleCode).not.toContain('@bh-dockview-css');
    expect(bundleCode).not.toMatch(/require\("dockview/);
    expect(bundleCode).toContain('.dv-split-view-container');
    expect(bundleCode).not.toContain('.dockview-theme-');
    expect(bundleCode).toContain('.bh-dock-theme');
  });

  it('compiles StyleX at build time and ships every class it uses in the plugin stylesheet', () => {
    expect(bundleCode).not.toContain('@bh-stylex-css');
    expect(bundleCode).not.toMatch(/require\("@stylexjs\//);
    expect(bundleCode).not.toMatch(/Unexpected 'stylex\.\w+' call at runtime/);
    const classes = new Set(
      [...bundleCode.matchAll(/"(bhx[a-z0-9]+(?: bhx[a-z0-9]+)*)"/g)].flatMap((match) =>
        match[1]!.split(' '),
      ),
    );
    expect(classes.size).toBeGreaterThan(40);
    const missing = [...classes].filter((name) => !bundleCode.includes(`.${name}`));
    expect(missing).toEqual([]);
    expect(bundleCode).toMatch(
      /\.bhx[a-z0-9]+(?::not\(#\\\\#\))+\{color:var\(--tobs-ink-primary\)\}/,
    );
  });

  it('registers the Bot panel, @ mentions, and the native Chat model switch', () => {
    const plugin = loadedEntry().factory(shellRequire);
    expect(plugin['name']).toBe('botharness-client');
    expect(plugin['inject']).toEqual([
      'slots',
      'shortcuts',
      'connection',
      'inputTriggers',
      'layout',
      'locale',
      'theme',
      'sessions',
      'uiWorkspace',
      'uiConversation',
      'workspaces',
      'remote',
      'remote.session',
    ]);

    const registered: {
      name: string;
      id?: string;
      key?: string;
      order?: number;
      label?: string;
    }[] = [];
    const sources: unknown[] = [];
    const conversationDefinitions: ConversationNodeDefinitionInput[] = [];
    const scoped = {
      shortcuts: {
        register: () => () => undefined,
        config: { getSnapshot: () => ({ status: 'loading' }), subscribe: () => () => undefined },
        catalog: { getSnapshot: () => [], subscribe: () => () => undefined },
      },
      slots: {
        inject: (_name: string, callback: () => unknown) => callback(),
        register: (spec: {
          name: string;
          id?: string;
          key?: string;
          order?: number;
          label?: string;
        }) => {
          registered.push(spec);
          return () => undefined;
        },
      },
      remote: { session: {} },
      connection: {
        rpc: {
          call: async () => ({ ok: true, value: { bots: [] } }),
        },
      },
      layout: {
        selectPanel: () => undefined,
        panelInfo: {
          getSnapshot: () => ({ activePanelId: null }),
          subscribe: () => () => undefined,
        },
      },
      inputTriggers: {
        registerSource: (source: unknown) => {
          sources.push(source);
          return () => undefined;
        },
      },
      uiConversation: {
        events: {
          register: (definition: ConversationNodeDefinitionInput) => {
            conversationDefinitions.push(definition);
            return () => undefined;
          },
        },
      },
      locale: {
        subscribe: () => () => undefined,
        register: () => () => undefined,
        bind: () => (key: string) => key,
        getSnapshot: () => ({ active: 'en' }),
      },
      sessions: {
        list: { subscribe: () => () => undefined, getSnapshot: () => ({ ids: [], byId: {} }) },
      },
      provide: () => () => undefined,
      on: () => () => undefined,
      effect: (callback: () => unknown) => {
        callback();
        return () => undefined;
      },
      inject: () => undefined,
    };

    (plugin['apply'] as (ctx: unknown) => void)(scoped);

    expect(registered).toEqual([
      {
        name: 'shell.overlay',
        id: 'botharness-bot-session-folders',
        locale: 'botharness',
        inject: expect.any(Function),
      },
      {
        name: 'shell.overlay',
        id: 'botharness-human-profile-setup',
        locale: 'botharness',
        inject: expect.any(Function),
      },
      {
        name: 'shell.overlay',
        id: 'botharness-window-companion',
        locale: 'botharness',
        inject: expect.any(Function),
      },
      {
        name: 'shell.overlay',
        id: 'botharness-bot-settings',
        locale: 'botharness',
        inject: expect.any(Function),
        children: { 'botharness.settings.section': { kind: 'list', scope: 'root' } },
      },
      {
        name: 'conversation.chat.node',
        key: 'botharness-model-switch',
        locale: 'botharness',
      },
      {
        name: 'sidebar.panellist',
        id: 'botharness',
        order: 10,
        label: expect.any(Function),
        locale: 'botharness',
        inject: expect.any(Function),
      },
      {
        name: 'main',
        key: 'botharness',
        locale: 'botharness',
        inject: expect.any(Function),
      },
      {
        name: 'conversation.session.header.actions',
        id: 'botharness-return-to-bot',
        order: 15,
        label: expect.any(Function),
        locale: 'botharness',
        inject: expect.any(Function),
      },
      {
        name: 'sidebar.session.row.leading',
        id: 'botharness-session-owner-avatar',
        order: 20,
        locale: 'botharness',
        inject: expect.any(Function),
      },
      {
        name: 'sidebar.workspaces.session.menu.item',
        id: 'botharness-return-to-bot-menu',
        order: 500,
        label: expect.any(Function),
        locale: 'botharness',
        inject: expect.any(Function),
      },
    ]);
    expect(conversationDefinitions).toEqual([
      expect.objectContaining({ kind: 'botharness-model-switch', target: 'chat' }),
    ]);
    const conversation = assembleDshChat(conversationDefinitions);
    const brandModule = '@deepseek-ai/dsh-llm/brand';
    const { MessageId } = readSdkFunctions<{
      MessageId(value: string): SessionEvent<'user/message'>['data']['id'];
    }>(brandModule, requireFromCore(brandModule), ['MessageId']);
    const notice =
      '[model changed: assistant turns above this point were generated by deepseek-v4.1-flash; the session continues with deepseek-v4-pro]';
    const entries: SessionEventLikeEntry[] = [
      {
        type: 'event',
        event: {
          type: 'request/header',
          seq: SessionSeq(0),
          time: 1,
          data: {
            reason: 'initial',
            header: { config: { provider: 'opencode-go', model: 'deepseek-v4.1-flash' } },
          },
        },
      },
      {
        type: 'event',
        event: {
          type: 'user/message',
          seq: SessionSeq(1),
          time: 2,
          surfaceOp: 'append',
          data: {
            id: MessageId('model-notice'),
            role: 'user',
            source: {
              kind: 'model-selection',
              form: 'notice',
              summary: 'deepseek-v4.1-flash → deepseek-v4-pro',
            },
            content: [{ type: 'text', text: notice }],
          },
        },
      },
    ];
    conversation.replaceWindow(entries, false);
    conversation.activateTarget('chat');
    const chat = conversation.get('chat');
    expect(chat?.order.map((key) => chat.nodes.get(key))).toEqual([
      expect.objectContaining({
        kind: 'botharness-model-switch',
        groupTree: 'turn',
        data: {
          from: { kind: 'dsh', provider: 'opencode-go', model: 'deepseek-v4.1-flash' },
          to: { kind: 'dsh', provider: 'opencode-go', model: 'deepseek-v4-pro' },
          time: 2,
        },
      }),
    ]);
    expect(sources).toHaveLength(1);
    expect((sources[0] as { trigger?: string }).trigger).toBe('@');
  });
});

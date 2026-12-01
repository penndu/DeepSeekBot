// @vitest-environment jsdom
import { button, catalog, translate } from './model-preset-profile-fixtures.js';
import { type Root } from 'react-dom/client';
import { OWNER_HUMAN_CONTEXT } from '../../core/src/humans/context.js';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RemoteModelPresets } from '../src/client/settings-environment.js';
import { hostSettingsDrafts } from '../src/client/host-settings-drafts.js';
import { typeInto } from './primitive-mocks.js';
import type { BotHarnessTranslate } from '../src/client/locale.js';
import { createHostClient } from '@botharness/host-client/client';
import { createCore } from '../../core/src/plugin.js';
import { createBridgeMethods } from '../../core/src/bridge/methods.js';
import { createTempRoot } from '../../core/test/helpers.js';

let root: Root | undefined;
let container: HTMLDivElement | undefined;
const remoteCores: ReturnType<typeof createCore>[] = [];

afterEach(async () => {
  vi.unstubAllGlobals();
  if (root !== undefined) await act(async () => root!.unmount());
  container?.remove();
  root = undefined;
  container = undefined;
  document.body.innerHTML = '';
  for (const core of remoteCores.splice(0)) {
    await core.runtime.close();
    core.operationalDatabase.close();
  }
});

function online(client: ReturnType<typeof createHostClient>): typeof client {
  const snapshot = client.getSnapshot();
  return {
    ...client,
    getSnapshot: () => ({
      ...snapshot,
      connection: { ...snapshot.connection, status: 'connected' as const },
    }),
  };
}

function remoteOwner() {
  const core = createCore({
    dshHome: createTempRoot('bh-remote-preset-'),
    agents: {
      async runOrchestrator() {},
      async runAssignment() {},
      requestAssignment() {
        throw new Error('Unexpected Assignment');
      },
      async close() {},
    },
  });
  remoteCores.push(core);
  const route = { provider: 'deepseek', model: 'flash' };
  const first = core.modelPresets.create({
    name: 'First',
    orchestrator: route,
    assignmentDefault: route,
  });
  const second = core.modelPresets.create({
    name: 'Second',
    orchestrator: route,
    assignmentDefault: route,
  });
  let validate = async () => {};
  const bridge = createBridgeMethods(OWNER_HUMAN_CONTEXT, {
    ...core,
    modelCatalog: { list: async () => catalog, validate: () => validate() },
    defaultModel: { currentSelection: () => route },
  });
  let lose: string | undefined;
  const requests: string[] = [];
  const client = createHostClient({
    routes: ['https://source.example.ts.net'],
    credential: 'test-only',
    carrier: {
      async request(url, init) {
        const name = url.split('/').at(-1)!;
        requests.push(name);
        const method: unknown = Reflect.get(bridge, name);
        if (typeof method !== 'function') throw new Error(`Unexpected method ${name}`);
        const { payload } = JSON.parse(String(init.body));
        const result: unknown = await Reflect.apply(method, bridge, [payload.args]);
        if (name === lose) throw new Error('reply lost');
        return {
          status: 200,
          text: async () => JSON.stringify({ type: 'server-response', result }),
        };
      },
      openSocket() {
        throw new Error('Unexpected socket');
      },
    },
  });
  return {
    requests,
    loseReplyOf: (name: string) => {
      lose = name;
    },
    core,
    bridge,
    client: online(client),
    first,
    second,
    pause: (work: () => Promise<void>) => {
      validate = work;
    },
  };
}

async function renderRemote(owner: ReturnType<typeof remoteOwner>) {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  if (root === undefined) {
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  }
  await act(async () => {
    root!.render(
      <RemoteModelPresets
        hostId="remote-host"
        client={owner.client}
        t={translate as BotHarnessTranslate}
      />,
    );
  });
  await settle();
}

async function settle() {
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
}

async function press(label: string) {
  const target =
    document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`) ?? button(label);
  await act(async () => target.click());
  await settle();
}

const edit = (name: string) => press(translate('modelPreset.editTitle', { name }));
const save = () => press(translate('modelPreset.save'));
const nameField = () => {
  const label = [...document.querySelectorAll('label')].find((entry) =>
    entry.textContent?.includes(translate('modelPreset.name')),
  );
  return label === undefined ? null : (document.getElementById(label.htmlFor) as HTMLInputElement);
};
async function rename(name: string) {
  await act(async () => typeInto(nameField()!, name));
}
const presetName = (owner: ReturnType<typeof remoteOwner>, id: string) =>
  owner.core.modelPresets.get(id)?.name;

describe('Remote model presets', () => {
  it('edits a preset on the chosen Host with the local page, only on Save', async () => {
    const owner = remoteOwner();
    await renderRemote(owner);
    await edit('First');
    await rename('Renamed');
    await act(async () => nameField()!.blur());
    expect(presetName(owner, owner.first.id)).toBe('First');
    await save();
    expect(presetName(owner, owner.first.id)).toBe('Renamed');
    expect(nameField()).toBeNull();
    expect(owner.requests.filter((name) => name === 'modelPresetUpdate')).toHaveLength(1);
  });

  it('keeps the draft after another device changed the preset, and saves it on the next Save', async () => {
    const owner = remoteOwner();
    await renderRemote(owner);
    await edit('First');
    await rename('My draft');
    owner.core.modelPresets.update(owner.first.id, {
      ...owner.first,
      name: 'Other device',
      expectedRevision: 1,
    });
    await save();
    expect(presetName(owner, owner.first.id)).toBe('Other device');
    expect(nameField()?.value).toBe('My draft');
    await save();
    expect(presetName(owner, owner.first.id)).toBe('My draft');
  });

  it('does not create a preset twice when the reply to the first create is lost', async () => {
    const owner = remoteOwner();
    await renderRemote(owner);
    await press(translate('modelPreset.create'));
    await rename('Created');
    owner.loseReplyOf('modelPresetCreate');
    await save();
    expect(document.body.textContent).toContain(translate('environment.settings.createUnknown'));
    expect(button(translate('modelPreset.save')).disabled).toBe(true);
    await act(async () =>
      nameField()!.form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
    );
    await settle();
    expect(owner.core.modelPresets.list().filter(({ name }) => name === 'Created')).toHaveLength(1);
    expect(owner.requests.filter((name) => name === 'modelPresetCreate')).toHaveLength(1);
  });

  it('counts an edited preset as an unsaved Host draft and saves or discards it', async () => {
    const owner = remoteOwner();
    await renderRemote(owner);
    await edit('First');
    expect(hostSettingsDrafts.hasDirty('remote-host')).toBe(false);
    await rename('Draft');
    expect(hostSettingsDrafts.hasDirty('remote-host')).toBe(true);
    let choice: 'save' | 'discard' = 'discard';
    const release = hostSettingsDrafts.prompt('remote-host', async () => choice);
    try {
      await act(async () => {
        expect(await hostSettingsDrafts.prepare('remote-host')).toBe(true);
      });
      expect(nameField()).toBeNull();
      expect(presetName(owner, owner.first.id)).toBe('First');
      await edit('First');
      await rename('Saved draft');
      choice = 'save';
      await act(async () => {
        expect(await hostSettingsDrafts.prepare('remote-host')).toBe(true);
      });
      expect(presetName(owner, owner.first.id)).toBe('Saved draft');
      expect(hostSettingsDrafts.hasDirty('remote-host')).toBe(false);
    } finally {
      release();
    }
  });

  it('drops an open editor when the access to the Host is replaced', async () => {
    const owner = remoteOwner();
    await renderRemote(owner);
    await edit('First');
    await rename('Old access');
    const next = remoteOwner();
    await renderRemote(next);
    expect(nameField()).toBeNull();
    await edit('First');
    expect(nameField()?.value).toBe('First');
    expect(presetName(owner, owner.first.id)).toBe('First');
    expect(presetName(next, next.first.id)).toBe('First');
  });
});

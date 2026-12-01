// @vitest-environment jsdom
import { parse } from '@babel/parser';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it, vi } from 'vitest';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
  useModalLayer: () => undefined,
}));

import { BOT_SETTINGS_SECTIONS } from '../src/client/bot-settings.js';
import { REMOTE_SETTINGS_SECTIONS } from '../src/client/remote-settings-rows.js';
import {
  DEVICE_SETTINGS_SECTIONS,
  HOST_LOOKS_SECTION,
  SETTINGS_CATALOG,
  sectionForHost,
  settingsCatalogEntry,
  settingsSectionVisible,
  settingsSectionWritable,
} from '../src/client/settings-catalog.js';
import { CLIENT_SETTINGS_INDEX } from '../src/client/settings-search.js';
import { settingsAccessAllowed } from '@botharness/host-client/shared/settings-catalog';
import { registeredSections } from './settings-rows-scan.js';

type Node = { type: string; [key: string]: unknown };

const REPO = resolve(import.meta.dirname, '../../..');
const HOST_WRITERS = new Set(['call', 'actions', 'store', 'botModePrefsFace']);

function cliCommands(): Set<string> {
  const directory = resolve(REPO, 'packages/core/src/cli');
  const source = readdirSync(directory)
    .filter((name) => name.endsWith('.ts'))
    .map((name) => readFileSync(resolve(directory, name), 'utf8'))
    .join('\n');
  const inventory = JSON.parse(
    readFileSync(resolve(REPO, 'scripts/cli-ui-inventory.json'), 'utf8'),
  ) as { groups: { commands?: string[] }[] };
  return new Set([
    ...[...source.matchAll(/command: '([\w-]+)'/gu)].map((match) => match[1]!),
    ...inventory.groups.flatMap((group) => group.commands ?? []),
  ]);
}

interface Registration {
  readonly inject: readonly string[];
  readonly labelKey: string | undefined;
}

function registration(file: string, sectionId: string): Registration | undefined {
  const sectionKeys = new Map(
    Object.entries(BOT_SETTINGS_SECTIONS).map(([key, id]) => [key, id as string]),
  );
  const program = parse(readFileSync(file, 'utf8'), {
    sourceType: 'module',
    plugins: ['typescript', 'jsx'],
  }).program as unknown as Node;
  let found: Registration | undefined;
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const child of node) walk(child);
      return;
    }
    const current = node as Node;
    if (current.type === 'ObjectExpression') {
      const properties = current.properties as Node[];
      const valueOf = (key: string) =>
        properties.find(
          (property) => property.type === 'ObjectProperty' && (property.key as Node).name === key,
        )?.value as Node | undefined;
      const id = valueOf('id');
      const name = valueOf('name');
      const resolved =
        id?.type === 'StringLiteral'
          ? (id.value as string)
          : id?.type === 'MemberExpression'
            ? sectionKeys.get((id.property as Node).name as string)
            : undefined;
      if (name?.value === 'botharness.settings.section' && resolved === sectionId) {
        const body = valueOf('inject')?.body as Node | undefined;
        const object = body?.type === 'ObjectExpression' ? body : undefined;
        const label = valueOf('label')?.body as Node | undefined;
        const [first] = (label?.arguments as Node[] | undefined) ?? [];
        found = {
          inject: ((object?.properties as Node[] | undefined) ?? []).map((property) =>
            property.type === 'SpreadElement'
              ? (((property.argument as Node).callee as Node | undefined)?.name as string)
              : ((property.key as Node).name as string),
          ),
          labelKey: first?.type === 'StringLiteral' ? (first.value as string) : undefined,
        };
      }
    }
    for (const value of Object.values(current)) if (typeof value === 'object') walk(value);
  };
  walk(program);
  return found;
}

const CLIENT_ENTRIES = new Set(['client-settings-registration.ts', 'bot-settings-sections.tsx']);

it('declares an environment, glyph, label and audience for every Settings section', () => {
  const ids = [
    ...registeredSections().map((section) => section.id),
    ...Object.values(BOT_SETTINGS_SECTIONS),
    ...Object.values(REMOTE_SETTINGS_SECTIONS),
    HOST_LOOKS_SECTION,
  ];
  expect(ids.filter((id) => !SETTINGS_CATALOG.has(id))).toEqual([]);
  const mismatched = registeredSections()
    .filter((section) => CLIENT_ENTRIES.has(section.entry.split('/').at(-1)!))
    .flatMap((section) => {
      const labelKey = registration(section.entry, section.id)?.labelKey;
      return labelKey === settingsCatalogEntry(section.id).labelKey
        ? []
        : [`${section.id}: ${labelKey}`];
    });
  expect(mismatched).toEqual([]);
});

it('derives the App preferences search from the device-local sections', () => {
  expect(Object.keys(CLIENT_SETTINGS_INDEX).sort()).toEqual(
    [
      'appearance',
      'companions',
      HOST_LOOKS_SECTION,
      'messaging',
      'notifications',
      'shortcuts',
    ].sort(),
  );
  for (const id of Object.keys(CLIENT_SETTINGS_INDEX))
    expect(DEVICE_SETTINGS_SECTIONS.has(id)).toBe(true);
  expect(DEVICE_SETTINGS_SECTIONS.has('environment-notifications')).toBe(true);
});

it('names only real deepseekbot commands', () => {
  const commands = cliCommands();
  const unknown = [...SETTINGS_CATALOG.values()].flatMap((entry) =>
    [...entry.readWith, ...entry.writeWith]
      .filter((command) => !commands.has(command))
      .map((command) => `${entry.id}: ${command}`),
  );
  expect(unknown).toEqual([]);
});

it('never hands Host writers to a device-local section', () => {
  const sections = registeredSections().filter((section) =>
    DEVICE_SETTINGS_SECTIONS.has(section.id),
  );
  expect(sections.map((section) => section.id).sort()).toEqual(
    ['appearance', 'companions', 'messaging', 'notifications', 'shortcuts'].sort(),
  );
  for (const section of sections) {
    const names = registration(section.entry, section.id)?.inject;
    expect(names, section.id).toBeDefined();
    expect(
      names!.filter((name) => HOST_WRITERS.has(name)),
      section.id,
    ).toEqual([]);
  }
});

const PERMISSIONS = [
  'models.configure',
  'modelSources.manage',
  'team.settings',
  'im.bind',
  'approvals.reviewer',
];

function teamViewer(owner: boolean, permissions: readonly string[]) {
  return {
    humanId: 'h',
    kind: owner ? ('owner' as const) : ('member' as const),
    displayName: 'H',
    mustChangePassword: false,
    owner,
    permissions,
    roleIds: [],
  };
}

it('never lets a viewer change a section it cannot open', () => {
  const viewers = [
    { member: false, team: teamViewer(true, []) },
    { member: true, team: teamViewer(false, []) },
    ...PERMISSIONS.map((permission) => ({
      member: true,
      team: teamViewer(false, [permission]),
    })),
  ];
  for (const entry of SETTINGS_CATALOG.values())
    for (const viewer of viewers)
      if (settingsAccessAllowed(entry.write, viewer))
        expect(settingsAccessAllowed(entry.read, viewer), entry.id).toBe(true);
});

it('shows Team members the sections their permissions let them read, and the Owner every one', () => {
  const member = { member: true, team: teamViewer(false, []) };
  const owner = { member: false, team: undefined };
  const memberIds = [...SETTINGS_CATALOG.keys()].filter((id) => settingsSectionVisible(id, member));
  expect(memberIds.sort()).toEqual(
    [
      'account',
      'appearance',
      'environment-account',
      'environment-connections',
      'environment-models',
      'environment-notifications',
      'environment-team',
      'general',
      'messaging',
      'model-presets',
      'notifications',
      'shortcuts',
      'team',
    ].sort(),
  );
  const configurer = { member: true, team: teamViewer(false, ['models.configure']) };
  for (const id of ['models', 'environment-models', 'model-presets']) {
    expect(settingsSectionVisible(id, configurer), id).toBe(true);
    expect(settingsSectionWritable(id, configurer), id).toBe(true);
  }
  const reviewer = { member: true, team: teamViewer(false, ['approvals.reviewer']) };
  expect(
    [...SETTINGS_CATALOG.keys()].filter((id) => settingsSectionVisible(id, reviewer)).sort(),
  ).toEqual([...memberIds, 'auto-approval', 'environment-approvals'].sort());
  expect(settingsSectionWritable('auto-approval', reviewer)).toBe(true);
  expect(settingsSectionWritable('model-presets', member)).toBe(false);
  expect(settingsSectionWritable('environment-models', member)).toBe(false);
  expect(settingsSectionWritable('general', member)).toBe(false);
  expect(settingsSectionWritable('account', member)).toBe(true);
  for (const id of SETTINGS_CATALOG.keys()) {
    expect(settingsSectionVisible(id, owner), id).toBe(true);
    expect(settingsSectionWritable(id, owner), id).toBe(true);
  }
  expect(settingsCatalogEntry(HOST_LOOKS_SECTION)).toMatchObject({ read: 'owner' });
  expect(
    settingsSectionVisible('model-providers', {
      member: true,
      team: teamViewer(false, ['modelSources.manage']),
    }),
  ).toBe(true);
  expect(settingsCatalogEntry('some-plugin')).toMatchObject({
    environment: 'host',
    read: 'owner',
    write: 'owner',
    icon: 'settings-2',
  });
});

it('maps every remote page to a page this Host has', () => {
  for (const id of Object.values(REMOTE_SETTINGS_SECTIONS)) {
    const local = sectionForHost(id, false);
    expect(local, id).not.toBe(id);
    expect(SETTINGS_CATALOG.has(local), id).toBe(true);
    expect(sectionForHost(id, true), id).toBe(id);
  }
  expect(sectionForHost('appearance', true)).toBe('appearance');
  expect(sectionForHost('environment-usage', false)).toBe('usage');
  expect(sectionForHost('usage', true)).toBe('environment-usage');
});

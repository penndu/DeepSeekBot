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
  settingsCatalogEntry,
  settingsSectionVisible,
} from '../src/client/settings-catalog.js';
import { CLIENT_SETTINGS_INDEX } from '../src/client/settings-search.js';
import { registeredSections } from './settings-rows-scan.js';

type Node = { type: string; [key: string]: unknown };

const REPO = resolve(import.meta.dirname, '../../..');
const HOST_WRITERS = new Set(['call', 'actions', 'store', 'botModePrefsFace']);
const HOST_READS_UNTIL_DEVICE_PREFS: Readonly<Record<string, readonly string[]>> = {
  shortcuts: ['botModePrefsFace'],
};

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

function injectedNames(file: string, sectionId: string): string[] | undefined {
  const sectionKeys = new Map(
    Object.entries(BOT_SETTINGS_SECTIONS).map(([key, id]) => [key, id as string]),
  );
  const program = parse(readFileSync(file, 'utf8'), {
    sourceType: 'module',
    plugins: ['typescript', 'jsx'],
  }).program as unknown as Node;
  let found: string[] | undefined;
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
        const inject = valueOf('inject');
        const body = (inject?.body as Node | undefined) ?? undefined;
        const object = body?.type === 'ObjectExpression' ? body : undefined;
        found = ((object?.properties as Node[] | undefined) ?? []).map((property) =>
          property.type === 'SpreadElement'
            ? (((property.argument as Node).callee as Node | undefined)?.name as string)
            : ((property.key as Node).name as string),
        );
      }
    }
    for (const value of Object.values(current)) if (typeof value === 'object') walk(value);
  };
  walk(program);
  return found;
}

it('declares an environment, glyph and audience for every Settings section', () => {
  const ids = [
    ...registeredSections().map((section) => section.id),
    ...Object.values(BOT_SETTINGS_SECTIONS),
    ...Object.values(REMOTE_SETTINGS_SECTIONS),
    HOST_LOOKS_SECTION,
  ];
  expect(ids.filter((id) => !SETTINGS_CATALOG.has(id))).toEqual([]);
});

it('groups exactly the device-local Settings under This device', () => {
  expect([...DEVICE_SETTINGS_SECTIONS].sort()).toEqual(
    [...Object.keys(CLIENT_SETTINGS_INDEX), 'environment-notifications'].sort(),
  );
});

it('names only real deepseekbot commands', () => {
  const commands = cliCommands();
  const unknown = [...SETTINGS_CATALOG.values()].flatMap((entry) =>
    entry.cli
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
    ['appearance', 'companions', 'notifications', 'shortcuts'].sort(),
  );
  for (const section of sections) {
    const names = injectedNames(section.entry, section.id);
    expect(names, section.id).toBeDefined();
    const allowed = new Set(HOST_READS_UNTIL_DEVICE_PREFS[section.id] ?? []);
    expect(
      names!.filter((name) => HOST_WRITERS.has(name) && !allowed.has(name)),
      section.id,
    ).toEqual([]);
  }
});

it('keeps Team members to the sections they could open before the catalog', () => {
  const member = { member: true, team: undefined };
  const owner = { member: false, team: undefined };
  const memberIds = [...SETTINGS_CATALOG.keys()].filter((id) => settingsSectionVisible(id, member));
  expect(memberIds.sort()).toEqual(
    [
      'account',
      'appearance',
      'environment-connections',
      'environment-notifications',
      'general',
      HOST_LOOKS_SECTION,
      'model-presets',
      'models',
      'notifications',
      'shortcuts',
      'team',
    ].sort(),
  );
  expect(settingsSectionVisible('model-providers', owner)).toBe(false);
  expect(
    settingsSectionVisible('model-providers', {
      member: true,
      team: {
        humanId: 'h',
        kind: 'member',
        displayName: 'M',
        mustChangePassword: false,
        owner: false,
        permissions: ['modelSources.manage'],
        roleIds: [],
      },
    }),
  ).toBe(true);
  expect(settingsCatalogEntry('some-plugin')).toMatchObject({
    environment: 'host',
    access: 'owner',
    icon: 'settings-2',
  });
});

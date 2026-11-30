import { foldedName } from './composio-names.js';

const PATH_OR_QUERY = /[/\\?#&%]/u;
const IGNORED = /[\t\n\r]/gu;
const PERCENT = /%([0-9a-f]{2})/giu;
const DECODE_ROUNDS = 5;

const GITHUB_IDS = new Set(['owner', 'repo', 'org', 'username', 'teamslug', 'enterpriseslug']);
const GITHUB_PATHS = new Set([
  'path',
  'ref',
  'branch',
  'basehead',
  'environmentname',
  'packagename',
]);
const OWNER_AND_REPO: Readonly<Record<string, string>> = {
  GITHUB_FIND_PULL_REQUESTS: 'repo',
  GITHUB_GET_REPOSITORY_CONTENT: 'owner',
};
const JIRA_VALUES = new Set(['globalid', 'modulekey']);

const IDS = new Map<string, (name: string) => boolean>([
  ['ASANA', (name) => name.endsWith('gid')],
  ['FIGMA', (name) => name === 'filekey'],
  ['GITHUB', (name) => GITHUB_IDS.has(name)],
  ['JIRA', (name) => /(?:id|key)s?$/u.test(name) && !JIRA_VALUES.has(name)],
  ['TRELLO', (name) => name.startsWith('id') || name === 'filter'],
]);

function texts(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  return typeof value === 'object' && value !== null ? Object.values(value).flatMap(texts) : [];
}

function dots(segment: string): boolean {
  const name = segment.replace(IGNORED, '').trim();
  return name === '.' || name === '..';
}

function decoded(value: string): string {
  let text = value;
  for (let round = 0; round < DECODE_ROUNDS; round += 1)
    text = text.replace(PERCENT, (_match, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    );
  return text;
}

function climbs(value: string): boolean {
  return decoded(value).split(/[/\\]/u).some(dots);
}

const ASANA_FIELD_LISTS = new Set(['optfields', 'optexpand']);

export function hasPathRule(slug: string): boolean {
  return IDS.has(slug.split('_', 1)[0]!);
}

export function pathArgument(slug: string, input: object): string | undefined {
  const service = slug.split('_', 1)[0]!;
  const isId = IDS.get(service);
  return Object.entries(input).find(([key, value]) => {
    const name = foldedName(key);
    if (service === 'ASANA' && ASANA_FIELD_LISTS.has(name))
      return texts(value).some((text) => foldedName(decoded(text)).includes('downloadurl'));
    if (service === 'GITHUB' && GITHUB_PATHS.has(name)) return texts(value).some(climbs);
    if (isId?.(name) !== true) return false;
    const pair = Object.hasOwn(OWNER_AND_REPO, slug) && OWNER_AND_REPO[slug] === name;
    return texts(value).some((text) => {
      const parts = pair ? text.split('/') : [text];
      return parts.length > 2 || parts.some((part) => PATH_OR_QUERY.test(part) || dots(part));
    });
  })?.[0];
}

import type { MarketplaceSkillFindingKind } from '@botharness/host-protocol/marketplace-skill';

import { shownLine, shownPath } from './shown-line';

const NAME = 80;
const SOURCE = 200;
const PATH = 160;

export interface SkillInstallFinding {
  kind: MarketplaceSkillFindingKind;
  path: string;
  line: number;
  severity: 'warning' | 'malicious';
}

export interface SkillInstallView {
  name: string;
  source: string;
  target: { kind: 'bot'; slug: string } | { kind: 'all' };
  files: string[];
  scripts: string[];
  findings: SkillInstallFinding[];
  verdict: 'clean' | 'warning';
  conflict?: 'replace' | 'rename';
  other: string[];
}

const KINDS: readonly string[] = [
  'secret',
  'prompt-injection',
  'exfiltration',
  'download-exec',
] satisfies MarketplaceSkillFindingKind[];

const CALL_KEYS: ReadonlySet<string> = new Set([
  'parentShellCallId',
  'scope',
  'command',
  'target',
  'explicitApproval',
  'previousValue',
  'patch',
]);
const PATCH_KEYS: ReadonlySet<string> = new Set([
  'source',
  'name',
  'hash',
  'verdict',
  'findings',
  'scripts',
  'files',
  'onConflict',
  'global',
]);

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

const text = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

function finding(value: unknown): SkillInstallFinding | undefined {
  const row = record(value);
  if (
    row === undefined ||
    !KINDS.includes(String(row['kind'])) ||
    !text(row['path']) ||
    typeof row['line'] !== 'number' ||
    (row['severity'] !== 'warning' && row['severity'] !== 'malicious')
  )
    return undefined;
  return {
    kind: row['kind'] as MarketplaceSkillFindingKind,
    path: shownPath(row['path'], PATH),
    line: row['line'],
    severity: row['severity'],
  };
}

function all<T>(value: unknown, read: (entry: unknown) => T | undefined): T[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const found = value.map(read);
  return found.includes(undefined) ? undefined : (found as T[]);
}

const path = (value: unknown): string | undefined =>
  text(value) ? shownPath(value, PATH) : undefined;

export function skillInstallView(toolName: string, input: string): SkillInstallView | undefined {
  if (toolName !== 'deepseekbot skills-add') return undefined;
  let call: Record<string, unknown> | undefined;
  try {
    call = record(JSON.parse(input));
  } catch {
    return undefined;
  }
  const patch = record(call?.['patch']);
  if (call === undefined || patch === undefined || call['command'] !== 'skills-add')
    return undefined;
  if ('via' in call || 'argv' in patch) return undefined;
  const { name, source, verdict, onConflict } = patch;
  const { target } = call;
  const files = all(patch['files'], (entry) => path(record(entry)?.['path']));
  const scripts = all(patch['scripts'], path);
  const findings = all(patch['findings'], finding);
  if (!text(name) || !text(source) || !text(target)) return undefined;
  if (files === undefined || files.length === 0 || scripts === undefined || findings === undefined)
    return undefined;
  if (verdict !== 'clean' && verdict !== 'warning') return undefined;
  if (onConflict !== undefined && onConflict !== 'replace' && onConflict !== 'rename')
    return undefined;
  return {
    name: shownLine(name, NAME),
    source: shownLine(source, SOURCE),
    target:
      target === 'global' && patch['global'] !== false
        ? { kind: 'all' }
        : { kind: 'bot', slug: shownLine(target, NAME) },
    files,
    scripts,
    findings,
    verdict,
    ...(onConflict === undefined ? {} : { conflict: onConflict }),
    other: [
      ...Object.keys(call).filter((key) => !CALL_KEYS.has(key)),
      ...Object.keys(patch).flatMap((key) => (PATCH_KEYS.has(key) ? [] : [`patch.${key}`])),
    ].map((key) => shownLine(key, NAME)),
  };
}

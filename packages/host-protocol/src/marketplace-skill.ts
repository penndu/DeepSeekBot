export const MARKETPLACE_SKILL_ID = /^[0-9a-f]{24}$/u;
export const MAX_MARKETPLACE_SKILL_QUERY = 100;

export type MarketplaceSkillFindingKind =
  | 'secret'
  | 'prompt-injection'
  | 'exfiltration'
  | 'download-exec';

export interface MarketplaceSkillFinding {
  kind: MarketplaceSkillFindingKind;
  path: string;
  line: number;
  severity: 'warning' | 'malicious';
}

export const MARKETPLACE_SKILL_REVISION = /^[0-9a-f]{32}$/u;

export interface MarketplaceSkillUpload {
  author: { id: string; name: string };
  revision: string;
}

export interface MarketplaceSkillUploadInput {
  requestKey?: string;
  expectedAuthorId?: string;
  files: { path: string; data: string }[];
}

export interface MarketplaceSkillPublication {
  bot: string;
  name: string;
  expectedAuthorId?: string;
  requestKey?: string;
}

export type MarketplaceSkillReplacement = Omit<MarketplaceSkillPublication, 'requestKey'> & {
  id: string;
};

export interface MarketplaceSkill {
  upload?: MarketplaceSkillUpload;
  id: string;
  name: string;
  description: string;
  owner: string;
  repo: string;
  fullName: string;
  path: string;
  htmlUrl: string;
  commitSha: string;
  stars: number;
  installs: number;
  scripts: string[];
  scan: 'clean' | 'warning';
  findings: MarketplaceSkillFinding[];
  fileCount: number;
  size: number;
  official: boolean;
  pushedAt: string;
}

export const MARKETPLACE_SKILL_SECTIONS = ['hot', 'new', 'rising'] as const;
export type MarketplaceSkillSectionName = (typeof MARKETPLACE_SKILL_SECTIONS)[number];

export interface MarketplaceSkillSection {
  section: MarketplaceSkillSectionName;
  entries: { skill: MarketplaceSkill; score: number }[];
}

export interface MarketplaceSkillSectionView extends MarketplaceSkillSection {
  day: string | null;
}

export function isMarketplaceSkillSection(value: unknown): value is MarketplaceSkillSectionName {
  return MARKETPLACE_SKILL_SECTIONS.some((section) => section === value);
}

export interface MarketplaceSkillFile {
  path: string;
  size: number;
}

export interface MarketplaceSkillDetail {
  skill: MarketplaceSkill;
  content: string;
  files: MarketplaceSkillFile[];
}

export interface MarketplaceSkillPage {
  skills: MarketplaceSkill[];
  nextCursor: string | null;
}

export interface MarketplaceSkillTargets {
  bots: string[];
  global: boolean;
}

export interface MarketplaceSkillAddCandidate {
  slug: string;
  displayName: string;
  avatar?: string;
  avatarSeed?: 2;
}

export interface MarketplaceSkillAddCandidates {
  bots: MarketplaceSkillAddCandidate[];
  global: boolean;
}

export interface MarketplaceSkillReview {
  reviewId: string;
  skill: MarketplaceSkill;
  verdict: 'clean' | 'warning' | 'blocked';
  findings: MarketplaceSkillFinding[];
  scripts: string[];
  files: MarketplaceSkillFile[];
  hash: string;
  conflicts: MarketplaceSkillTargets;
}

export type MarketplaceSkillConflictChoice = 'replace' | 'rename';

export interface MarketplaceSkillAddResult {
  name: string;
  source?: string;
  missingConnections?: { target: string; services: string[] }[];
  added: { target: 'global' | string; name: string; path: string }[];
}

export interface MarketplaceSkillAdded {
  id: string;
  name: string;
  description: string;
  target: 'global' | string;
  hash: string;
  external?: string;
  updateAvailable?: boolean;
  updateCheck?: 'unavailable';
}

export interface MarketplaceSkillUpdateReview {
  review: MarketplaceSkillReview;
  files: { path: string; kind: 'added' | 'removed' | 'changed'; before?: string; after?: string }[];
}

export interface MarketplaceSkillAddedList {
  skills: MarketplaceSkillAdded[];
}

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

const strings = (value: unknown): string[] | undefined =>
  Array.isArray(value) && value.every((item) => typeof item === 'string') ? value : undefined;

function parseFinding(value: unknown): MarketplaceSkillFinding | undefined {
  const source = record(value);
  const kind = source?.['kind'];
  const severity = source?.['severity'];
  if (
    (kind !== 'secret' &&
      kind !== 'prompt-injection' &&
      kind !== 'exfiltration' &&
      kind !== 'download-exec') ||
    (severity !== 'warning' && severity !== 'malicious') ||
    typeof source?.['path'] !== 'string' ||
    typeof source['line'] !== 'number'
  )
    return undefined;
  return { kind, path: source['path'], line: source['line'], severity };
}

export function parseMarketplaceSkill(value: unknown): MarketplaceSkill | undefined {
  const source = record(value);
  if (source === undefined) return undefined;
  const text = (key: string) => (typeof source[key] === 'string' ? source[key] : undefined);
  const count = (key: string) => (typeof source[key] === 'number' ? source[key] : undefined);
  const uploadValue = source['upload'];
  const uploaded = record(uploadValue);
  const author = record(uploaded?.['author']);
  const revision = uploaded?.['revision'];
  const upload =
    typeof author?.['id'] === 'string' &&
    typeof author['name'] === 'string' &&
    typeof revision === 'string' &&
    MARKETPLACE_SKILL_REVISION.test(revision)
      ? { author: { id: author['id'], name: author['name'] }, revision }
      : undefined;
  const id = text('id');
  const name = text('name');
  const description = text('description');
  const owner = text('owner');
  const repo = text('repo');
  const fullName = text('fullName');
  const path = text('path');
  const htmlUrl = text('htmlUrl');
  const commitSha = text('commitSha');
  const pushedAt = text('pushedAt');
  const stars = count('stars');
  const installs = count('installs');
  const fileCount = count('fileCount');
  const size = count('size');
  const scripts = strings(source['scripts']);
  const scan = source['scan'];
  const findings = Array.isArray(source['findings'])
    ? source['findings'].map(parseFinding)
    : undefined;
  if (
    id === undefined ||
    !MARKETPLACE_SKILL_ID.test(id) ||
    name === undefined ||
    description === undefined ||
    owner === undefined ||
    repo === undefined ||
    fullName === undefined ||
    path === undefined ||
    htmlUrl === undefined ||
    (upload === undefined ? !htmlUrl.startsWith('https://github.com/') : htmlUrl !== '') ||
    (uploadValue !== undefined && upload === undefined) ||
    commitSha === undefined ||
    (upload === undefined ? !/^[0-9a-f]{40}$/u.test(commitSha) : commitSha !== '') ||
    pushedAt === undefined ||
    stars === undefined ||
    installs === undefined ||
    fileCount === undefined ||
    size === undefined ||
    scripts === undefined ||
    (scan !== 'clean' && scan !== 'warning') ||
    findings === undefined ||
    !findings.every((finding) => finding !== undefined)
  )
    return undefined;
  return {
    ...(upload === undefined ? {} : { upload }),
    id,
    name,
    description,
    owner,
    repo,
    fullName,
    path,
    htmlUrl,
    commitSha,
    stars,
    installs,
    scripts,
    scan,
    findings,
    fileCount,
    size,
    official: source['official'] === true,
    pushedAt,
  };
}

export function parseMarketplaceSkillPage(value: unknown): MarketplaceSkillPage | undefined {
  const source = record(value);
  const skills = Array.isArray(source?.['skills'])
    ? source['skills'].map(parseMarketplaceSkill)
    : undefined;
  const nextCursor = source?.['nextCursor'];
  if (
    skills === undefined ||
    !skills.every((skill) => skill !== undefined) ||
    (nextCursor !== null && typeof nextCursor !== 'string')
  )
    return undefined;
  return { skills, nextCursor };
}

export function parseMarketplaceSkillDetail(value: unknown): MarketplaceSkillDetail | undefined {
  const source = record(value);
  const skill = parseMarketplaceSkill(source?.['skill']);
  const content = source?.['content'];
  const files = Array.isArray(source?.['files'])
    ? source['files'].map((item) => {
        const file = record(item);
        return typeof file?.['path'] === 'string' && typeof file['size'] === 'number'
          ? { path: file['path'], size: file['size'] }
          : undefined;
      })
    : undefined;
  if (
    skill === undefined ||
    typeof content !== 'string' ||
    files === undefined ||
    !files.every((file) => file !== undefined)
  )
    return undefined;
  return { skill, content, files };
}

export function parseMarketplaceSkillSection(value: unknown): MarketplaceSkillSection | undefined {
  const source = record(value);
  const section = source?.['section'];
  const items = source?.['entries'];
  if (!isMarketplaceSkillSection(section) || !Array.isArray(items)) return undefined;
  const entries: MarketplaceSkillSection['entries'] = [];
  for (const item of items) {
    const entry = record(item);
    const skill = parseMarketplaceSkill(entry?.['skill']);
    const score = entry?.['score'];
    if (skill === undefined || typeof score !== 'number' || !Number.isFinite(score))
      return undefined;
    entries.push({ skill, score });
  }
  return { section, entries };
}

export function parseMarketplaceSkillSectionView(
  value: unknown,
): MarketplaceSkillSectionView | undefined {
  const section = parseMarketplaceSkillSection(value);
  const day = record(value)?.['day'];
  if (
    section === undefined ||
    (day !== null && (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(day)))
  )
    return undefined;
  return { ...section, day };
}

export interface ExternalMarketplaceSkill {
  id: string;
  name: string;
  source: string;
  sourceType: 'github' | 'well-known';
  owner?: string;
  repo?: string;
  installs: number;
  url: string;
  addable: boolean;
}

export type MarketplaceSkillSearchSource = 'tobs' | 'skills.sh' | 'all';

export type MarketplaceSkillSearchGroup =
  | { source: 'tobs'; skills: MarketplaceSkill[] }
  | { source: 'skills.sh'; skills: ExternalMarketplaceSkill[] }
  | { source: 'tobs' | 'skills.sh'; error: 'source-unavailable' };

export function isMarketplaceSkillSearchSource(
  value: unknown,
): value is MarketplaceSkillSearchSource {
  return value === 'tobs' || value === 'skills.sh' || value === 'all';
}

const GITHUB_OWNER = /^[\w-]{1,39}$/u;
const GITHUB_REPO = /^[\w.-]{1,100}$/u;
const SKILL_SLUG = /^[\w-]{1,128}$/u;
const DOMAIN =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/iu;

export function parseExternalMarketplaceSkill(
  value: unknown,
): ExternalMarketplaceSkill | undefined {
  const row = record(value);
  if (row === undefined) return undefined;
  const { id, name, installs } = row;
  if (
    typeof id !== 'string' ||
    typeof name !== 'string' ||
    name.length === 0 ||
    name.length > 256 ||
    typeof installs !== 'number' ||
    !Number.isSafeInteger(installs) ||
    installs < 0
  )
    return undefined;
  const sourceType = row['sourceType'] ?? 'github';
  const url = `https://skills.sh/${id}`;
  if (sourceType === 'well-known') {
    const source = row['source'];
    const parts = id.split('/');
    if (
      typeof source !== 'string' ||
      !DOMAIN.test(source) ||
      parts.length !== 2 ||
      parts[0] !== source ||
      !SKILL_SLUG.test(parts[1] ?? '')
    )
      return undefined;
    return { id, name, source, sourceType, installs, url, addable: false };
  }
  if (sourceType !== 'github') return undefined;
  const [fromOwner, fromRepo] =
    typeof row['source'] === 'string' ? row['source'].split('/') : [undefined, undefined];
  const owner = row['owner'] ?? fromOwner;
  const repo = row['repo'] ?? fromRepo;
  const parts = id.split('/');
  if (
    typeof owner !== 'string' ||
    !GITHUB_OWNER.test(owner) ||
    typeof repo !== 'string' ||
    !GITHUB_REPO.test(repo) ||
    repo === '.' ||
    repo === '..' ||
    parts.length !== 3 ||
    parts[0] !== owner ||
    parts[1] !== repo ||
    !SKILL_SLUG.test(parts[2] ?? '')
  )
    return undefined;
  return {
    id,
    name,
    source: `${owner}/${repo}`,
    sourceType,
    owner,
    repo,
    installs,
    url,
    addable: row['addable'] !== false,
  };
}

import {
  MARKETPLACE_SKILL_SECTIONS,
  parseExternalMarketplaceSkill,
  type ExternalMarketplaceSkill,
  parseMarketplaceSkillSectionView,
  parseMarketplaceSkillDetail,
  parseMarketplaceSkillPage,
  type MarketplaceSkill,
  type MarketplaceSkillDetail,
  type MarketplaceSkillPage,
  type MarketplaceSkillSection,
} from '@botharness/host-protocol/marketplace-skill';
import { MAX_SKILL_BYTES, MAX_SKILL_FILES } from '../../../market/src/skill-scan.js';
import type { MarketplaceResult } from './client.js';

const REQUEST_TIMEOUT_MS = 15_000;
const RAW_BASE = 'https://raw.githubusercontent.com';

export interface MarketplaceSkillSource {
  list(query: { q?: string; cursor?: string }): Promise<MarketplaceResult<MarketplaceSkillPage>>;
  externalSearch?(query: string): Promise<MarketplaceResult<ExternalMarketplaceSkill[]>>;
  sections(): Promise<MarketplaceResult<MarketplaceSkillSection[]>>;
  detail(id: string): Promise<MarketplaceResult<MarketplaceSkillDetail>>;
  receipt(id: string, targetHash: string): Promise<MarketplaceResult<{ counted: boolean }>>;
  files(
    skill: MarketplaceSkill,
    paths: readonly string[],
  ): Promise<MarketplaceResult<Map<string, Uint8Array>>>;
}

export function createMarketplaceSkillSource(options: {
  baseUrl: string;
  rawBase?: string;
  fetchImpl?: typeof fetch;
}): MarketplaceSkillSource {
  const fetchImpl = options.fetchImpl ?? fetch;
  const baseUrl = options.baseUrl.replace(/\/+$/u, '');
  const rawBase = (options.rawBase ?? RAW_BASE).replace(/\/+$/u, '');
  const send = async (url: string, init: RequestInit = {}): Promise<Response | undefined> => {
    try {
      return await fetchImpl(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch {
      return undefined;
    }
  };
  const request = async <T>(
    path: string,
    init: RequestInit,
    parse: (value: unknown) => T | undefined,
  ): Promise<MarketplaceResult<T>> => {
    const response = await send(`${baseUrl}${path}`, init);
    if (response === undefined) return { ok: false, code: 'marketplace-unavailable' };
    const body: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const code = (body as { error?: { code?: unknown } } | undefined)?.error?.code;
      return { ok: false, code: typeof code === 'string' ? code : 'marketplace-unavailable' };
    }
    const value = parse(body);
    return value === undefined
      ? { ok: false, code: 'marketplace-unavailable' }
      : { ok: true, value };
  };
  const encode = (path: string) => path.split('/').map(encodeURIComponent).join('/');
  return {
    list: ({ q, cursor }) => {
      const params = new URLSearchParams();
      if (q !== undefined && q.length > 0) params.set('q', q);
      if (cursor !== undefined) params.set('cursor', cursor);
      return request(
        params.size === 0 ? '/v1/skills' : `/v1/skills?${params}`,
        { method: 'GET', headers: { accept: 'application/json' } },
        parseMarketplaceSkillPage,
      );
    },
    externalSearch: (q) =>
      request(
        `/v1/skills/external-search?${new URLSearchParams({ q })}`,
        { method: 'GET', redirect: 'error' },
        (value) => {
          if (
            typeof value !== 'object' ||
            value === null ||
            !('skills' in value) ||
            !Array.isArray(value.skills)
          )
            return undefined;
          return value.skills
            .map(parseExternalMarketplaceSkill)
            .filter((skill) => skill !== undefined);
        },
      ),
    async sections() {
      const results = await Promise.all(
        MARKETPLACE_SKILL_SECTIONS.map((section) =>
          request(
            `/v1/skills/sections/${section}`,
            { method: 'GET', headers: { accept: 'application/json' } },
            (value) => {
              const view = parseMarketplaceSkillSectionView(value);
              return view?.section === section ? { section, entries: view.entries } : undefined;
            },
          ),
        ),
      );
      const sections: MarketplaceSkillSection[] = [];
      for (const result of results) {
        if (!result.ok) return result;
        sections.push(result.value);
      }
      return { ok: true, value: sections };
    },
    detail: (id) =>
      request(
        `/v1/skills/${encodeURIComponent(id)}`,
        { method: 'GET', headers: { accept: 'application/json' } },
        parseMarketplaceSkillDetail,
      ),
    receipt: (id, targetHash) =>
      request(
        `/v1/skills/${encodeURIComponent(id)}/installs`,
        {
          method: 'POST',
          headers: { accept: 'application/json', 'content-type': 'application/json' },
          body: JSON.stringify({ targetHash }),
        },
        (value) => {
          const counted = (value as { counted?: unknown } | undefined)?.counted;
          return typeof counted === 'boolean' ? { counted } : undefined;
        },
      ),
    async files(skill, paths) {
      if (paths.length > MAX_SKILL_FILES) return { ok: false, code: 'skill-too-large' };
      if (skill.upload !== undefined) {
        return request(
          `/v1/skills/${encodeURIComponent(skill.id)}/files/${encodeURIComponent(skill.upload.revision)}`,
          { method: 'GET', headers: { accept: 'application/json' }, redirect: 'error' },
          (value) => parseUploadedFiles(value, paths),
        );
      }
      const files = new Map<string, Uint8Array>();
      let total = 0;
      for (const path of paths) {
        const full = skill.path === '' ? path : `${skill.path}/${path}`;
        const response = await send(
          `${rawBase}/${encodeURIComponent(skill.owner)}/${encodeURIComponent(skill.repo)}/${skill.commitSha}/${encode(full)}`,
          { redirect: 'error' },
        );
        if (response === undefined || !response.ok)
          return { ok: false, code: 'skill-files-unavailable' };
        const bytes = new Uint8Array(await response.arrayBuffer());
        total += bytes.byteLength;
        if (total > MAX_SKILL_BYTES) return { ok: false, code: 'skill-too-large' };
        files.set(path, bytes);
      }
      return { ok: true, value: files };
    },
  };
}

function parseUploadedFiles(
  value: unknown,
  paths: readonly string[],
): Map<string, Uint8Array> | undefined {
  if (!Array.isArray(value) || value.length !== paths.length) return undefined;
  const expected = new Set(paths);
  const files = new Map<string, Uint8Array>();
  let size = 0;
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) return undefined;
    const { path, data } = Object.fromEntries(Object.entries(entry));
    if (typeof path !== 'string' || !expected.delete(path) || typeof data !== 'string')
      return undefined;
    const bytes = Buffer.from(data, 'base64');
    size += bytes.length;
    if (size > MAX_SKILL_BYTES) return undefined;
    files.set(path, bytes);
  }
  return files;
}

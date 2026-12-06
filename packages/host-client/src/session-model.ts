import {
  sessionModelChoice,
  type SessionModelChoice,
  type SessionModelState,
} from '@botharness/host-protocol/session-model';
import { olderHostArgs } from './client-errors';
import { answerRecord, HostAnswerInvalid, record, some, type HostCall } from './host-answer';
import { isTurnTarget, type TurnTarget } from '@botharness/host-protocol/turn-target';
import { turnTargetLabel } from './turn-target';
import type { ModelBrand } from './shared/model-brand';

export interface OwnedSessionRow extends Record<string, unknown> {
  role: 'orchestrator' | 'assignment';
  sessionId: string;
  createdAt: string;
  displayTitle?: string;
  currentOrchestrator: boolean;
  linkModel?: TurnTarget;
}

function ownedSessionRow(value: unknown): OwnedSessionRow | undefined {
  const row = record(value);
  const role = row?.['role'];
  const sessionId = row?.['sessionId'];
  const createdAt = row?.['createdAt'];
  const displayTitle = row?.['displayTitle'];
  if (
    (role !== 'orchestrator' && role !== 'assignment') ||
    typeof sessionId !== 'string' ||
    sessionId === '' ||
    typeof createdAt !== 'string' ||
    !Number.isFinite(Date.parse(createdAt))
  )
    return undefined;
  const rest: Record<string, unknown> = { ...row };
  delete rest['displayTitle'];
  delete rest['linkModel'];
  return {
    ...rest,
    role,
    sessionId,
    createdAt,
    ...(typeof displayTitle === 'string' && displayTitle.trim() !== '' ? { displayTitle } : {}),
    currentOrchestrator: row?.['currentOrchestrator'] === true,
    ...(isTurnTarget(row?.['linkModel']) ? { linkModel: row['linkModel'] } : {}),
  };
}

const LINK_BRAND_POLL = 60_000;
const LINK_BRAND_FAILURES = 3;

type LinkedSession = { sessionId: string; linkModel?: TurnTarget };

function linkBrands(sessions: readonly LinkedSession[]): ReadonlyMap<string, ModelBrand> {
  const brands = new Map<string, ModelBrand>();
  for (const { sessionId, linkModel } of sessions) {
    if (linkModel === undefined) continue;
    const { brand } = turnTargetLabel(linkModel);
    if (brand !== undefined) brands.set(sessionId, brand);
  }
  return brands;
}

export function watchSessionLinkBrands(
  slugs: readonly string[],
  read: (slug: string) => Promise<readonly LinkedSession[]>,
  publish: (brands: ReadonlyMap<string, ModelBrand>) => void,
  hidden: () => boolean = () => false,
): () => void {
  let observing = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let previous: ReadonlyMap<string, ModelBrand> = new Map();
  const owners = new Map(
    slugs.map((slug) => [
      slug,
      { failures: 0, brands: new Map() as ReadonlyMap<string, ModelBrand> },
    ]),
  );
  const refresh = async () => {
    if (!hidden())
      await Promise.all(
        [...owners].map(async ([slug, owner]) => {
          if (owner.failures >= LINK_BRAND_FAILURES) return;
          try {
            const sessions = await read(slug);
            owner.brands = linkBrands(sessions);
            owner.failures =
              sessions.length > 0 && sessions.every(({ linkModel }) => linkModel === undefined)
                ? owner.failures + 1
                : 0;
          } catch {
            owner.failures += 1;
            if (owner.failures >= LINK_BRAND_FAILURES) owner.brands = new Map();
          }
        }),
      );
    if (!observing) return;
    const brands = new Map([...owners.values()].flatMap((owner) => [...owner.brands]));
    if (
      previous.size !== brands.size ||
      [...brands].some(([id, brand]) => previous.get(id) !== brand)
    ) {
      previous = brands;
      publish(brands);
    }
    if ([...owners.values()].every((owner) => owner.failures >= LINK_BRAND_FAILURES)) return;
    timer = setTimeout(() => void refresh(), LINK_BRAND_POLL);
  };
  void refresh();
  return () => {
    observing = false;
    clearTimeout(timer);
  };
}

export const OWNED_SESSION_PAGE = 100;
const OWNED_SESSION_IDS = 200;

export interface OwnedSessionsOptions {
  includeArchived?: boolean;
  sessionIds?: readonly string[];
  onPage?(rows: readonly OwnedSessionRow[]): void;
}

async function ownedSessionPages(
  host: HostCall,
  slug: string,
  includeTitles: boolean | undefined,
  options: OwnedSessionsOptions,
  sessionIds: readonly string[] | undefined,
  listed: OwnedSessionRow[],
): Promise<void> {
  const base = {
    slug,
    ...(includeTitles === undefined ? {} : { includeTitles }),
  };
  const wanted = sessionIds === undefined ? undefined : new Set(sessionIds);
  const unpaged = (rows: OwnedSessionRow[]): OwnedSessionRow[] =>
    rows.filter((row) =>
      wanted === undefined
        ? options.includeArchived === true || row['assignmentArchived'] !== true
        : wanted.has(row.sessionId),
    );
  let cursor: string | undefined;
  do {
    let answer: Record<string, unknown> | undefined;
    try {
      answer = record(
        await host.call('sessions', {
          ...base,
          ...(options.includeArchived === true ? { includeArchived: true } : {}),
          ...(sessionIds === undefined ? {} : { sessionIds }),
          limit: OWNED_SESSION_PAGE,
          ...(cursor === undefined ? {} : { cursor }),
        }),
      );
    } catch (error) {
      if (cursor !== undefined || !olderHostArgs(error)) throw error;
      listed.push(
        ...unpaged(some(record(await host.call('sessions', base))?.['sessions'], ownedSessionRow)),
      );
      return;
    }
    const rows = some(answer?.['sessions'], ownedSessionRow);
    if (cursor === undefined && typeof answer?.['total'] !== 'number') {
      listed.push(...unpaged(rows));
      return;
    }
    listed.push(...rows);
    const next = answer?.['nextCursor'];
    cursor = typeof next === 'string' && next !== '' && next !== cursor ? next : undefined;
    if (cursor !== undefined) options.onPage?.(listed);
  } while (cursor !== undefined);
}

export async function ownedSessions(
  host: HostCall,
  slug: string,
  includeTitles?: boolean,
  options: OwnedSessionsOptions = {},
): Promise<OwnedSessionRow[]> {
  const listed: OwnedSessionRow[] = [];
  if (options.sessionIds === undefined)
    await ownedSessionPages(host, slug, includeTitles, options, undefined, listed);
  else
    for (let start = 0; start < options.sessionIds.length; start += OWNED_SESSION_IDS)
      await ownedSessionPages(
        host,
        slug,
        includeTitles,
        options,
        options.sessionIds.slice(start, start + OWNED_SESSION_IDS),
        listed,
      );
  return listed;
}

export async function sessionModel(
  host: HostCall,
  slug: string | null,
  sessionId: string | undefined,
  choice?: SessionModelChoice | null,
): Promise<SessionModelState> {
  const result = answerRecord(
    await host.call('sessionModel', {
      slug,
      ...(sessionId === undefined ? {} : { sessionId }),
      ...(choice === undefined ? {} : { choice }),
    }),
    'sessionModel',
  );
  if (!('override' in result) || !('default' in result))
    throw new HostAnswerInvalid('invalid sessionModel response');
  return {
    override: sessionModelChoice(result.override) ?? null,
    default: sessionModelChoice(result.default) ?? null,
    ...(result.active === undefined ? {} : { active: sessionModelChoice(result.active) ?? null }),
  };
}

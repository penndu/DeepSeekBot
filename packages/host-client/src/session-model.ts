import {
  sessionModelChoice,
  type SessionModelChoice,
  type SessionModelState,
} from '@botharness/host-protocol/session-model';
import { answerRecord, HostAnswerInvalid, record, some, type HostCall } from './host-answer';
import { isTurnTarget, type TurnTarget } from '@botharness/host-protocol/turn-target';
import { turnTargetLabel } from './turn-target';
import type { ModelBrand } from './shared/model-brand';

interface OwnedSessionRow extends Record<string, unknown> {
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

async function readSessionLinkBrands(
  slugs: readonly string[],
  read: (slug: string) => Promise<readonly { sessionId: string; linkModel?: TurnTarget }[]>,
): Promise<ReadonlyMap<string, ModelBrand>> {
  const results = await Promise.allSettled(slugs.map((slug) => read(slug)));
  const brands = new Map<string, ModelBrand>();
  for (const result of results) {
    if (result.status !== 'fulfilled') continue;
    for (const { sessionId, linkModel } of result.value) {
      if (linkModel === undefined) continue;
      const { brand } = turnTargetLabel(linkModel);
      if (brand !== undefined) brands.set(sessionId, brand);
    }
  }
  return brands;
}

export function watchSessionLinkBrands(
  slugs: readonly string[],
  read: Parameters<typeof readSessionLinkBrands>[1],
  publish: (brands: ReadonlyMap<string, ModelBrand>) => void,
): () => void {
  let observing = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let previous: ReadonlyMap<string, ModelBrand> | undefined;
  const refresh = async () => {
    const brands = await readSessionLinkBrands(slugs, read);
    if (!observing) return;
    if (
      previous?.size !== brands.size ||
      [...brands].some(([id, brand]) => previous?.get(id) !== brand)
    ) {
      previous = brands;
      publish(brands);
    }
    timer = setTimeout(() => void refresh(), 15_000);
  };
  void refresh();
  return () => {
    observing = false;
    clearTimeout(timer);
  };
}

export async function ownedSessions(host: HostCall, slug: string, includeTitles?: boolean) {
  const answer = record(
    await host.call('sessions', {
      slug,
      ...(includeTitles === undefined ? {} : { includeTitles }),
    }),
  );
  return some(answer?.['sessions'], ownedSessionRow);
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

import type { ReactElement } from 'react';

import { errorMessage, type BridgeCall } from './bridge.js';
import { Note } from './ds/note.js';
import type { BotHarnessTranslate } from './locale.js';
import type { ModelMenuItem } from './model-menu.js';
import type { TeamModeView } from './team-bridge.js';
import { useTeamMode } from './team-state.js';

export const ENGINE_MEMBER_UNISOLATED = 'engine-member-unisolated';

type EnginePolicyView = Pick<TeamModeView, 'isolation' | 'memberEnginePolicy'>;

export function isolationTexts(view: EnginePolicyView, t: BotHarnessTranslate): string[] {
  const blocked = view.memberEnginePolicy?.blocked === true;
  if (view.isolation === 'trial')
    return [t(blocked ? 'team.isolation.trialBlocked' : 'team.isolation.trial')];
  return [
    t(blocked ? 'team.isolation.enforced' : 'team.isolation.enforcedEngines'),
    t('team.isolation.shared'),
  ];
}

export function IsolationNotes({
  view,
  t,
}: {
  view: EnginePolicyView;
  t: BotHarnessTranslate;
}): ReactElement {
  const tone = view.isolation === 'trial' ? 'warning' : 'muted';
  return (
    <>
      {isolationTexts(view, t).map((text) => (
        <Note key={text} tone={tone}>
          {text}
        </Note>
      ))}
    </>
  );
}

export interface MemberEngineChoice {
  readonly blocked: boolean;
  readonly note: string;
}

export function memberEngineChoice(
  view: TeamModeView | undefined,
  t: BotHarnessTranslate,
): MemberEngineChoice | undefined {
  if (view === undefined || view.viewer.kind !== 'member') return undefined;
  const blocked = view.memberEnginePolicy?.blocked === true;
  return {
    blocked,
    note: t(blocked ? 'engine.memberBlocked' : 'engine.memberUnisolated'),
  };
}

export function useMemberEngineChoice(
  call: BridgeCall | undefined,
  t: BotHarnessTranslate,
): MemberEngineChoice | undefined {
  return memberEngineChoice(useTeamMode(call), t);
}

export function memberEngineItems(
  items: ModelMenuItem[],
  choice: MemberEngineChoice | undefined,
  t: BotHarnessTranslate,
): ModelMenuItem[] {
  if (choice === undefined) return items;
  return items.map((item) =>
    item.engine === undefined
      ? item
      : {
          ...item,
          engineNote: choice.note,
          ...(choice.blocked ? { disabled: true, hint: t('engine.memberBlockedRow') } : {}),
        },
  );
}

export function modelErrorText(t: BotHarnessTranslate, failure: unknown, owner: boolean): string {
  const code =
    typeof failure === 'object' && failure !== null && 'code' in failure ? failure.code : undefined;
  if (code !== ENGINE_MEMBER_UNISOLATED) return errorMessage(failure);
  return t(owner ? 'engine.memberBlockedOwner' : 'engine.memberBlocked');
}

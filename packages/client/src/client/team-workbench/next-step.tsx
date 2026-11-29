import { createContext, useContext, type ReactElement } from 'react';

import { Button } from '../ds/button.js';
import type { BotHarnessKey, BotHarnessTranslate } from '../locale.js';
import type { TeamSectionId } from './sections.js';

export interface TeamNavigation {
  canOpen(section: TeamSectionId): boolean;
  open(section: TeamSectionId): void;
}

export const TeamNavigationContext = createContext<TeamNavigation | undefined>(undefined);

export function useTeamNavigation(): TeamNavigation | undefined {
  return useContext(TeamNavigationContext);
}

export function NextStep({
  t,
  step,
  to,
  onClick,
  disabled = false,
}: {
  t: BotHarnessTranslate;
  step: BotHarnessKey;
  to?: TeamSectionId | undefined;
  onClick?: (() => void) | undefined;
  disabled?: boolean;
}): ReactElement | null {
  const navigation = useTeamNavigation();
  const go =
    onClick ??
    (to !== undefined && navigation?.canOpen(to) === true ? () => navigation.open(to) : undefined);
  if (go === undefined) return null;
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={disabled}
      data-team-next-step={to ?? 'here'}
      onClick={go}
    >
      {t('team.overview.nextStep', { step: t(step) })}
    </Button>
  );
}

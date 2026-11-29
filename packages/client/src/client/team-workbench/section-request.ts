import type { DockPanelHost } from '../dock-panels.js';
import type { TeamSectionId } from './sections.js';

export const TEAM_WORKBENCH_PANEL = 'team-workbench';

let request: TeamSectionId | undefined;
const listeners = new Set<(section: TeamSectionId) => void>();

export function pendingTeamSection(): TeamSectionId | undefined {
  return request;
}

export function consumeTeamSectionRequests(deliver: (section: TeamSectionId) => void): () => void {
  const take = (): void => {
    const section = request;
    request = undefined;
    if (section !== undefined) deliver(section);
  };
  take();
  listeners.add(take);
  return () => listeners.delete(take);
}

export function openTeamWorkbenchSection(
  panels: Pick<DockPanelHost, 'available' | 'open' | 'subscribe'>,
  activate: () => void,
  section: TeamSectionId,
): void {
  const open = (): void => {
    request = section;
    for (const listener of listeners) listener(section);
    panels.open(TEAM_WORKBENCH_PANEL);
  };
  if (panels.available()) {
    open();
    return;
  }
  const unsubscribe = panels.subscribe(() => {
    if (!panels.available()) return;
    clearTimeout(timeout);
    unsubscribe();
    open();
  });
  const timeout = setTimeout(unsubscribe, 10_000);
  activate();
}

export function imConnectionsOpener<Panel>(
  panels: Pick<DockPanelHost, 'available' | 'open' | 'subscribe'>,
  layout: { selectPanel(id: Panel): void },
  main: Panel,
): () => void {
  return () => openTeamWorkbenchSection(panels, () => layout.selectPanel(main), 'imConnections');
}

export function teamSectionOpener<Panel>(
  panels: Pick<DockPanelHost, 'available' | 'open' | 'subscribe'>,
  layout: { selectPanel(id: Panel): void },
  main: Panel,
  section: TeamSectionId,
): () => void {
  return () => openTeamWorkbenchSection(panels, () => layout.selectPanel(main), section);
}

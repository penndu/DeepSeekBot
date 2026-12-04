import type { DockPanelHost } from '../dock-panels.js';
import type { ChannelFocus } from './role-channels.js';
import type { TeamSectionId } from './sections.js';

export const TEAM_WORKBENCH_PANEL = 'team-workbench';

export interface TeamSectionFocus {
  readonly botSlug?: string | undefined;
  readonly channel?: ChannelFocus | undefined;
}

interface TeamSectionRequest {
  readonly section: TeamSectionId;
  readonly focus: TeamSectionFocus;
  readonly token: number;
}

let request: TeamSectionRequest | undefined;
let sequence = 0;
const listeners = new Set<() => void>();

export function pendingTeamSection(): TeamSectionId | undefined {
  return request?.section;
}

export function pendingTeamFocus(): TeamSectionFocus {
  return request?.focus ?? {};
}

export function subscribeTeamSectionRequests(listener: () => void): () => void {
  if (request !== undefined) listener();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function consumeTeamSectionRequests(
  deliver: (section: TeamSectionId, focus: TeamSectionFocus, token: number) => void,
): () => void {
  const take = (): void => {
    const next = request;
    request = undefined;
    if (next !== undefined) deliver(next.section, next.focus, next.token);
  };
  take();
  listeners.add(take);
  return () => listeners.delete(take);
}

export function openTeamWorkbenchSection(
  panels: Pick<DockPanelHost, 'available' | 'open' | 'subscribe'>,
  activate: () => void,
  section: TeamSectionId,
  focus: TeamSectionFocus = {},
): void {
  const open = (): void => {
    request = { section, focus, token: ++sequence };
    for (const listener of listeners) listener();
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

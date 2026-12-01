export interface SettingsHostChoice {
  readonly hostId: string;
  readonly hostName: string;
}

type OpenHostSettings = (host?: SettingsHostChoice, section?: string) => void;

let opener: OpenHostSettings | undefined;
let sectionOpener: ((sectionId: string) => void) | undefined;

export function mountHostSettingsOpener(settings: {
  readonly openHost: OpenHostSettings;
  readonly open: (sectionId: string) => void;
}): () => void {
  const open = settings.openHost;
  const section = (sectionId: string): void => settings.open(sectionId);
  opener = open;
  sectionOpener = section;
  return () => {
    if (opener === open) opener = undefined;
    if (sectionOpener === section) sectionOpener = undefined;
  };
}

export function openHostSettings(host?: SettingsHostChoice): boolean {
  if (opener === undefined) return false;
  opener(host);
  return true;
}

export function canOpenHostSection(): boolean {
  return opener !== undefined;
}

export function openHostSection(section: string, host?: SettingsHostChoice): boolean {
  if (opener === undefined) return false;
  opener(host, section);
  return true;
}

export function canOpenSettingsSection(): boolean {
  return sectionOpener !== undefined;
}

export function openSettingsSection(sectionId: string): boolean {
  if (sectionOpener === undefined) return false;
  sectionOpener(sectionId);
  return true;
}

export interface ConnectionHostRequest {
  readonly hostId: string;
}

let connectionHostRequest: ConnectionHostRequest | undefined;
const connectionHostListeners = new Set<() => void>();

export function subscribeConnectionHost(listener: () => void): () => void {
  connectionHostListeners.add(listener);
  return () => connectionHostListeners.delete(listener);
}

export function requestedConnectionHost(): ConnectionHostRequest | undefined {
  return connectionHostRequest;
}

export function clearConnectionHost(): void {
  connectionHostRequest = undefined;
}

export function openConnectionHost(hostId: string): boolean {
  if (sectionOpener === undefined) return false;
  connectionHostRequest = { hostId };
  for (const listener of connectionHostListeners) listener();
  sectionOpener('devices');
  return true;
}

import { settingsAccessAllowed } from '@botharness/host-client/shared/settings-catalog';
import { SettingsSearch, searchSettings } from './settings-search.js';
import { SettingsReadOnly } from './settings-read-only.js';
import { useMountedResource } from './mounted-resource.js';
import {
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode,
} from 'react';

import type { SettingsSectionSlots } from './bot-settings-slot.js';
import * as stylex from '@stylexjs/stylex';
import type { BridgeCall } from './bridge.js';
import {
  chooseEnvironment,
  currentEnvironment,
  subscribeCurrentEnvironment,
} from './current-environment.js';
import { currentTeamMode, refreshTeamMode, useTeamMember, useTeamMode } from './team-state.js';
import { Icon } from './ds/icon.js';
import { SettingsDialog } from './ds/settings-dialog.js';
import { Note } from './ds/note.js';
import { NavItem } from './ds/nav-item.js';
import { edge, ink, line, radius, space, state } from './ds/tobs.stylex.js';
import { SettingsSection } from './ds/settings-row.js';
import { useHostDraftGuard } from './host-draft-guard.js';
import { hostSettingsDrafts } from './host-settings-drafts.js';
import {
  EnvironmentSwitcher,
  HostLooksSection,
  RemoteEnvironmentSection,
  type SettingsEnvironments,
} from './settings-environment.js';
import {
  REMOTE_HOST_LOOK_ALIAS,
  REMOTE_MESSAGING_ALIAS,
  REMOTE_SETTINGS_SECTIONS,
  isRemoteSettingsSection,
  remoteSettingsRows,
} from './remote-settings-rows.js';
import {
  DEVICE_SETTINGS_SECTIONS,
  HOST_LOOKS_SECTION,
  isLocalHostSection,
  remoteTwinOf,
  sectionForHost,
  settingsCatalogEntry,
  settingsSectionIcon,
  settingsSectionVisible,
} from './settings-catalog.js';
import {
  SettingsTabs,
  settingsNavRows,
  settingsPageTabs,
  settingsPageStacked,
} from './settings-pages.js';
import { THIS_HOST } from './remote-hosts.js';
import { TargetName } from './target-name.js';
import { distinctHostNames } from './distinct-host-names.js';
import { PinToggle, SETTINGS_HOME, SettingsHome, type SettingsPins } from './settings-home.js';
import { useThisHost } from './this-host.js';
import { remoteHostSettings } from './remote-host-actions.js';
import { InfoTip } from './ds/info-tip.js';
import { useHostLook } from './host-looks.js';
import { shownHostName } from '@botharness/host-client/ui/design/host-look';
import type { BotHarnessKey, BotHarnessTranslate } from './locale.js';

export const BOT_SETTINGS_SECTIONS = {
  account: 'account',
  general: 'general',
  appearance: 'appearance',
  notifications: 'notifications',
  shortcuts: 'shortcuts',
  modelProviders: 'model-providers',
  models: 'models',
  modelPresets: 'model-presets',
  messaging: 'messaging',
  autoApproval: 'auto-approval',
  prompts: 'prompts',
  voice: 'voice',
  connectors: 'connectors',
  imApps: 'im-apps',
  imDefaults: 'im-defaults',
  imCollaboration: 'im-collaboration',
  companions: 'companions',
  team: 'team',
  devices: 'devices',
  usage: 'usage',
  dataPrivacy: 'data-privacy',
  advanced: 'advanced',
  plugins: 'plugins',
  about: 'about',
} as const;

export const BOT_SETTINGS_DEFAULT_SECTION = BOT_SETTINGS_SECTIONS.general;

export { DEVICE_SETTINGS_SECTIONS };

const HOME_GROUP = 'home';
const DEVICE_GROUP = 'device';
const HOST_GROUP = 'host';

export function botSettingsSectionIcon(id: string): string {
  return settingsSectionIcon(id);
}

const CONNECT_ACTIONS = [
  { id: 'pair-phone', label: 'settings.home.pairPhone', icon: 'smartphone' },
] as const;

function rowIcon(id: string): string {
  if (id === SETTINGS_HOME) return 'house';
  const action = CONNECT_ACTIONS.find((candidate) => candidate.id === id);
  if (action !== undefined) return action.icon;
  return settingsSectionIcon(id);
}

const styles = stylex.create({
  searchResults: { display: 'flex', flexDirection: 'column', gap: space.x1 },
  saveTarget: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: space.x1,
    paddingInline: space.x2,
    borderRadius: radius.full,
    backgroundColor: state.hover,
    color: ink.primary,
  },
  searchResultTarget: {
    outline: `${edge.focus} solid ${line.focus}`,
    outlineOffset: edge.focusOffset,
    borderRadius: radius.xs,
  },
});

const searchTargetClasses = stylex.props(styles.searchResultTarget).className?.split(' ') ?? [];
const SECTION_SLOT = 'botharness.settings.section';

const COMPUTER_SECTION = 'computer';
const BROWSER_SECTION = 'browser';
const SECTION_ALIASES: Readonly<Record<string, string>> = {
  [BROWSER_SECTION]: COMPUTER_SECTION,
  [REMOTE_HOST_LOOK_ALIAS]: HOST_LOOKS_SECTION,
  [REMOTE_MESSAGING_ALIAS]: REMOTE_SETTINGS_SECTIONS.hostImApps,
  plugins: 'about',
};

export interface BotSettingsSectionRow {
  readonly id: string;
  readonly order: number;
  readonly label: string;
  readonly layoutAvailable?: boolean;
  readonly clientLayoutAvailable?: boolean;
}

export interface BotSettingsTarget {
  readonly title: string;
  readonly nonce: number;
}

export interface BotSettingsSnapshot {
  readonly open: boolean;
  readonly sectionId: string | undefined;
  readonly pairPhone?: boolean;
  readonly target?: BotSettingsTarget | undefined;
  readonly clientOnly?: boolean;
  readonly compactList?: boolean;
  readonly host?: BotSettingsHost | undefined;
}

export interface BotSettingsHost {
  readonly remote: { readonly hostId: string; readonly hostName: string } | undefined;
  readonly nonce: number;
}

export interface BotSettingsSectionSource {
  getSnapshot(): readonly BotSettingsSectionRow[];
  subscribe(listener: () => void): () => void;
}

export class BotSettings {
  #snapshot: BotSettingsSnapshot = { open: false, sectionId: undefined };
  readonly #listeners = new Set<() => void>();

  constructor(private readonly openEnvironmentJoin?: () => void) {}

  readonly getSnapshot = (): BotSettingsSnapshot => this.#snapshot;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  readonly open = (sectionId?: string, target?: string): void => {
    if (sectionId === 'join-computer') {
      this.close();
      this.openEnvironmentJoin?.();
      return;
    }
    const next =
      sectionId === 'connect' || sectionId === 'pair-phone'
        ? BOT_SETTINGS_SECTIONS.devices
        : sectionId;
    const resolved = next === undefined ? undefined : (SECTION_ALIASES[next] ?? next);
    this.#set({
      open: true,
      sectionId: next ?? this.#snapshot.sectionId,
      compactList: sectionId === undefined,
      pairPhone: sectionId === 'pair-phone',
      target: this.#target(target),
      host:
        resolved === undefined || resolved === SETTINGS_HOME || !isLocalHostSection(resolved)
          ? undefined
          : this.#snapshot.open && this.#snapshot.sectionId === next
            ? this.#snapshot.host
            : { remote: undefined, nonce: Date.now() },
    });
  };

  readonly select = (sectionId: string, target?: string, compactList = false): void => {
    if (this.#snapshot.clientOnly && !DEVICE_SETTINGS_SECTIONS.has(sectionId)) return;
    this.#set({
      ...this.#snapshot,
      sectionId,
      compactList,
      pairPhone: false,
      target: this.#target(target),
    });
  };

  readonly showList = (): void => {
    this.#set({
      ...this.#snapshot,
      compactList: true,
      pairPhone: false,
      target: undefined,
    });
  };

  readonly showDetail = (): void => {
    this.#set({ ...this.#snapshot, compactList: false });
  };

  readonly openHost = (host?: { hostId: string; hostName: string }, section?: string): void => {
    const current = section ?? this.#snapshot.sectionId;
    this.#set({
      open: true,
      sectionId: sectionForHost(
        current === SETTINGS_HOME ? undefined : current,
        host !== undefined,
      ),
      host: {
        remote: host && { hostId: host.hostId, hostName: host.hostName },
        nonce: Date.now(),
      },
    });
  };

  readonly restore = (snapshot: BotSettingsSnapshot): void => {
    this.#set(snapshot);
  };

  readonly openClientPreferences = (): void => {
    this.#set({
      open: true,
      sectionId: BOT_SETTINGS_SECTIONS.appearance,
      clientOnly: true,
    });
  };

  readonly close = (): void => {
    this.#set({ ...this.#snapshot, open: false, target: undefined });
  };

  #target(title: string | undefined): BotSettingsTarget | undefined {
    return title === undefined ? undefined : { title, nonce: Date.now() };
  }

  #set(next: BotSettingsSnapshot): void {
    if (
      next.open === this.#snapshot.open &&
      next.sectionId === this.#snapshot.sectionId &&
      next.pairPhone === this.#snapshot.pairPhone &&
      next.target === this.#snapshot.target &&
      next.clientOnly === this.#snapshot.clientOnly &&
      next.compactList === this.#snapshot.compactList &&
      next.host === this.#snapshot.host
    )
      return;
    this.#snapshot = next;
    for (const listener of this.#listeners) listener();
  }
}

export type BotSettingsViewProps = SettingsSectionSlots & {
  botSettings: BotSettings;
  call?: BridgeCall;
  sections: BotSettingsSectionSource;
  environments?: SettingsEnvironments | undefined;
  pins?: SettingsPins | undefined;
  t: BotHarnessTranslate;
};

const NO_ENVIRONMENTS: Omit<SettingsEnvironments, 'notifications'> = {
  getSnapshot: () => EMPTY_ENVIRONMENTS,
  subscribe: () => () => undefined,
  client: () => undefined,
};
const EMPTY_ENVIRONMENTS = {
  hosts: [],
  avatars: new Map(),
  tab: '',
} as ReturnType<SettingsEnvironments['getSnapshot']>;

function leavesPage(
  from: BotSettingsSnapshot,
  to: BotSettingsSnapshot,
  hostId: string | undefined,
): boolean {
  return (
    from.sectionId !== to.sectionId ||
    from.clientOnly !== to.clientOnly ||
    (to.host !== undefined && to.host.remote?.hostId !== hostId)
  );
}

export function BotSettingsView({
  botSettings,
  call,
  sections,
  environments,
  pins,
  renderSlot,
  t,
}: BotSettingsViewProps): ReactElement | null {
  const requested = useSyncExternalStore(botSettings.subscribe, botSettings.getSnapshot);
  const registered = useSyncExternalStore(sections.subscribe, sections.getSnapshot);
  const known = environments ?? NO_ENVIRONMENTS;
  const remotes = useSyncExternalStore(known.subscribe, known.getSnapshot, known.getSnapshot).hosts;
  const member = useTeamMember();
  const team = useTeamMode(call)?.viewer;
  const thisHost = useThisHost();
  const [query, setQuery] = useState('');
  const shared = useSyncExternalStore(
    subscribeCurrentEnvironment,
    currentEnvironment,
    currentEnvironment,
  );
  const [chosenHost, setChosenHost] = useState(shared);
  const [followed, setFollowed] = useState(shared);
  const [applied, setApplied] = useState(requested);
  if (shared !== followed && !applied.open) {
    setFollowed(shared);
    setChosenHost(shared);
  }
  const held =
    requested !== applied &&
    requested.open &&
    applied.open &&
    chosenHost !== undefined &&
    leavesPage(applied, requested, chosenHost.hostId) &&
    hostSettingsDrafts.hasDirty(chosenHost.hostId);
  if (requested !== applied && !held) {
    setApplied(requested);
    if (requested.host !== undefined && requested.host !== applied.host)
      setChosenHost(requested.host.remote);
  }
  const state = held ? applied : requested;
  const grouped = state.clientOnly !== true;
  const chosen = chosenHost;
  const remote =
    grouped && chosen
      ? (remotes.find((entry) => entry.host.hostId === chosen.hostId)?.host ?? chosen)
      : undefined;
  const guard = useHostDraftGuard(remote?.hostId, t);
  useLayoutEffect(() => {
    chooseEnvironment(chosenHost);
    setFollowed(currentEnvironment());
  }, [chosenHost]);
  const heldRequest = useMountedResource<HTMLSpanElement>(() => {
    if (!held) return;
    botSettings.restore(applied);
    void guard.leave(() => {
      setQuery('');
      botSettings.restore(requested);
    }, 'switch');
  }, [held, requested]);
  const hereLook = useHostLook(thisHost.id);
  const remoteLook = useHostLook(remote?.hostId);
  const remoteClient = remote === undefined ? undefined : known.client(remote.hostId);
  const remoteTeam = useTeamMode(
    remoteClient === undefined ? undefined : remoteHostSettings(remoteClient).call,
  )?.viewer;
  const target = state.target;
  const locate = useMountedResource<HTMLDivElement>(
    (root) => {
      if (call !== undefined) void refreshTeamMode(call);
      for (const item of root.querySelectorAll('[data-settings-highlight]')) {
        item.removeAttribute('data-settings-highlight');
        item.classList.remove(...searchTargetClasses);
      }
      if (!target) {
        root.parentElement?.scrollTo?.(0, 0);
        return;
      }
      let found = false;
      const find = () => {
        if (found) return;
        const titleOf = (item: HTMLElement): string | undefined => {
          if (item.dataset.settingsTitle !== undefined) return item.dataset.settingsTitle;
          const label = item.getAttribute('aria-labelledby');
          if (label) return document.getElementById(label)?.textContent ?? undefined;
          return item.tagName === 'H3' ? (item.textContent ?? undefined) : undefined;
        };
        const node = [
          ...root.querySelectorAll<HTMLElement>(
            '[role="group"], section, h3, [data-settings-title]',
          ),
        ].find((item) => titleOf(item)?.trim() === target.title);
        if (!node) return;
        found = true;
        node.scrollIntoView?.({ block: 'center' });
        node.setAttribute('data-settings-highlight', '');
        node.classList.add(...searchTargetClasses);
        node.tabIndex = -1;
        node.focus({ preventScroll: true });
      };
      const observer = new MutationObserver(find);
      observer.observe(root, { childList: true, subtree: true });
      find();
      return () => observer.disconnect();
    },
    [call, state.sectionId, target],
  );
  if (!state.open) return null;
  const hostLooksRow: BotSettingsSectionRow = {
    id: HOST_LOOKS_SECTION,
    order: 6,
    label: t(settingsCatalogEntry(HOST_LOOKS_SECTION).labelKey),
  };
  const rows = [...registered, hostLooksRow]
    .filter(
      (row) =>
        settingsSectionVisible(row.id, { member, team }) &&
        (!state.clientOnly || DEVICE_SETTINGS_SECTIONS.has(row.id)),
    )
    .sort((a, b) => a.order - b.order);
  const merged = rows.some((row) => row.id === COMPUTER_SECTION);
  const pages = settingsNavRows(rows, t);
  const navSource = merged
    ? pages
        .filter((row) => row.id !== BROWSER_SECTION)
        .map((row) =>
          row.id === COMPUTER_SECTION
            ? { ...row, label: t('botSettings.section.computerBrowser') }
            : row,
        )
    : pages;
  const namedHosts = distinctHostNames([
    { hostId: thisHost.id ?? THIS_HOST, name: thisHost.name ?? t('remoteHosts.this') },
    ...remotes.map(({ host }) => ({ hostId: host.hostId, name: host.hostName })),
    ...(remote ? [{ hostId: remote.hostId, name: remote.hostName }] : []),
  ]);
  const hostName = (hostId: string, name: string): string => namedHosts.get(hostId) ?? name;
  const hereName = hostName(thisHost.id ?? THIS_HOST, thisHost.name ?? t('remoteHosts.this'));
  const hereShown = shownHostName(hereLook, hereName);
  const remoteName = remote && hostName(remote.hostId, remote.hostName);
  const remoteShown = remoteName === undefined ? undefined : shownHostName(remoteLook, remoteName);
  const remoteViewer = remote && {
    member:
      remoteTeam === undefined
        ? 'member' in remote && remote.member !== undefined
        : !remoteTeam.owner,
    team: remoteTeam,
    name: remoteShown ?? remote.hostName,
  };
  const deviceRows: readonly BotSettingsSectionRow[] = [
    ...rows.filter((row) => DEVICE_SETTINGS_SECTIONS.has(row.id)),
    ...(remoteViewer ? remoteSettingsRows(t, { ...remoteViewer, environment: 'device' }) : []),
  ];
  const remoteRows: readonly BotSettingsSectionRow[] = remoteViewer
    ? remoteSettingsRows(t, remoteViewer)
    : [];
  const hostRows: readonly BotSettingsSectionRow[] = remoteViewer
    ? settingsNavRows(remoteRows, t)
    : navSource.filter((row) => !DEVICE_SETTINGS_SECTIONS.has(row.id));
  const home = grouped && pins !== undefined;
  const homeRow: BotSettingsSectionRow = {
    id: SETTINGS_HOME,
    order: -1,
    label: t('settings.home'),
  };
  const navRows = grouped ? [...(home ? [homeRow] : []), ...hostRows, ...deviceRows] : navSource;
  const wanted =
    state.sectionId !== undefined && Object.hasOwn(SECTION_ALIASES, state.sectionId)
      ? SECTION_ALIASES[state.sectionId]
      : state.sectionId;
  const active =
    navRows.find((row) => row.id === wanted) ??
    settingsPageTabs(wanted ?? '', remote ? remoteRows : rows).find((row) => row.id === wanted) ??
    (wanted === undefined || wanted === SETTINGS_HOME
      ? undefined
      : navRows.find((row) => row.id === sectionForHost(wanted, remote !== undefined))) ??
    (home
      ? homeRow
      : remote
        ? hostRows[0]
        : (rows.find((row) => row.id === BOT_SETTINGS_DEFAULT_SECTION) ?? navRows[0]));
  const tabs = active === undefined ? [] : settingsPageTabs(active.id, remote ? remoteRows : rows);
  const navId = tabs[0]?.id ?? active?.id;
  const close = (): void => {
    void guard.leave(() => {
      setQuery('');
      botSettings.close();
    });
  };
  const select = (id: string, target?: string): void => {
    void guard.leave(() => {
      setQuery('');
      botSettings.select(id, target);
    });
  };
  const back = (): void => {
    void guard.leave(() => {
      setQuery('');
      botSettings.showList();
    });
  };
  const equivalentSection = (
    from: string | undefined,
    next: { hostId: string; member?: unknown } | undefined,
  ): string | undefined => {
    if (from === undefined || from === SETTINGS_HOME) return undefined;
    const fromRemote = isRemoteSettingsSection(from);
    if (!fromRemote && DEVICE_SETTINGS_SECTIONS.has(from)) return undefined;
    if (next === undefined) {
      const twin = fromRemote ? settingsCatalogEntry(from).twin : from;
      return twin !== undefined && rows.some((row) => row.id === twin)
        ? twin
        : BOT_SETTINGS_SECTIONS.models;
    }
    const nextClient = known.client(next.hostId);
    const nextTeam =
      nextClient === undefined
        ? undefined
        : currentTeamMode(remoteHostSettings(nextClient).call)?.viewer;
    const member = nextTeam === undefined ? next.member !== undefined : !nextTeam.owner;
    const offered = (['host', 'device'] as const).flatMap((environment) =>
      remoteSettingsRows(t, { member, team: nextTeam, environment }).map((row) => row.id as string),
    );
    const wanted = fromRemote ? from : remoteTwinOf(from);
    return wanted !== undefined && offered.includes(wanted)
      ? wanted
      : REMOTE_SETTINGS_SECTIONS.hostModels;
  };
  const switchHost = (hostId: string): void => {
    void guard.leave(() => {
      const next = remotes.find((entry) => entry.host.hostId === hostId)?.host;
      setChosenHost(next && { hostId: next.hostId, hostName: next.hostName });
      const section = equivalentSection(active?.id, next);
      if (section !== undefined) botSettings.select(section, undefined, state.compactList);
    }, 'switch');
  };
  const multi = grouped && (remotes.length > 0 || remote !== undefined);
  const hostLabel = multi ? (
    <TargetName
      hostId={remote?.hostId ?? thisHost.id ?? THIS_HOST}
      name={remoteName ?? hereName}
      glyph={false}
    />
  ) : (
    hereShown
  );
  const picker =
    grouped && environments !== undefined ? (
      <EnvironmentSwitcher
        here={{ hostId: thisHost.id ?? THIS_HOST, name: hereName }}
        remotes={[
          ...remotes.map(({ host }) => ({
            hostId: host.hostId,
            name: hostName(host.hostId, host.hostName),
          })),
          ...(remote && !remotes.some((entry) => entry.host.hostId === remote.hostId)
            ? [{ hostId: remote.hostId, name: hostName(remote.hostId, remote.hostName) }]
            : []),
        ]}
        value={remote?.hostId ?? thisHost.id ?? THIS_HOST}
        onChange={switchHost}
        onJoin={() => {
          void guard.leave(() => {
            setQuery('');
            botSettings.open('join-computer');
          });
        }}
        t={t}
      />
    ) : undefined;
  const scope =
    !grouped ||
    active === undefined ||
    active.id === SETTINGS_HOME ? undefined : settingsCatalogEntry(active.id).environment ===
      'device' ? (
      t('environment.settings.deviceScope')
    ) : (
      <>
        {t('environment.settings.savedOn')}{' '}
        <span
          data-save-target={remote?.hostId ?? thisHost.id ?? THIS_HOST}
          {...stylex.props(styles.saveTarget)}
        >
          <TargetName
            hostId={remote?.hostId ?? thisHost.id ?? THIS_HOST}
            name={remoteName ?? hereName}
          />
        </span>
      </>
    );
  const writeAccess =
    active === undefined || active.id === SETTINGS_HOME
      ? 'any'
      : settingsCatalogEntry(active.id).write;
  const readOnly = !settingsAccessAllowed(writeAccess, remoteViewer ?? { member, team });
  const readOnlyNote = !readOnly
    ? undefined
    : writeAccess === 'owner'
      ? t('settings.readOnly.owner')
      : t('settings.readOnly.permission', {
          permission: t(`team.permission.${writeAccess}` as BotHarnessKey),
        });
  const caption =
    readOnlyNote === undefined ? (
      scope
    ) : (
      <>
        {scope === undefined ? null : <>{scope} · </>}
        <span data-settings-readonly={readOnlyNote}>{t('settings.readOnly')}</span>{' '}
        <InfoTip label={t('settings.readOnly')} text={readOnlyNote} />
      </>
    );
  const results = searchSettings(remote ? deviceRows : rows, query, t, state.clientOnly);
  return (
    <SettingsDialog
      title={t(state.clientOnly ? 'environment.settings.app' : 'settings.nav')}
      navTitle={t(state.clientOnly ? 'environment.settings.app' : 'settings.nav')}
      caption={state.clientOnly ? <Note>{t('environment.settings.clientScope')}</Note> : undefined}
      sections={navRows.map((row) => ({
        id: row.id,
        label: row.label,
        group:
          row.id === SETTINGS_HOME
            ? HOME_GROUP
            : settingsCatalogEntry(row.id).environment === 'device'
              ? DEVICE_GROUP
              : HOST_GROUP,
        icon: <Icon name={rowIcon(row.id)} />,
      }))}
      groups={
        grouped
          ? [
              { id: HOME_GROUP },
              { id: HOST_GROUP, label: hostLabel, control: picker },
              {
                id: DEVICE_GROUP,
                label: t('environment.settings.deviceGroup'),
              },
            ]
          : undefined
      }
      scope={caption}
      headerAction={
        pins !== undefined && home && active !== undefined && active.id !== SETTINGS_HOME ? (
          <PinToggle sectionId={navId ?? active.id} pins={pins} t={t} />
        ) : null
      }
      environmentAction={picker}
      overlay={guard.view}
      compactNavigation={{
        showList: state.compactList === true,
        onBack: back,
        onExpand: botSettings.showDetail,
        backLabel: t('settings.back'),
      }}
      activeId={navId}
      navigationSearch={<SettingsSearch query={query} onChange={setQuery} t={t} />}
      navigationResults={
        query.trim() ? (
          <div
            data-settings-search-results=""
            aria-label={t('settings.results')}
            {...stylex.props(styles.searchResults)}
          >
            {results.length ? (
              results.map((result) => (
                <NavItem
                  key={`${result.section}:${result.title}`}
                  icon={<Icon name={rowIcon(result.section)} />}
                  label={result.title}
                  description={result.title === result.page ? undefined : result.page}
                  onSelect={() => select(result.section, result.target)}
                />
              ))
            ) : (
              <Note>{t('settings.noResults')}</Note>
            )}
          </div>
        ) : undefined
      }
      onSelect={select}
      onClose={close}
      labels={{
        nav: t(state.clientOnly ? 'environment.settings.app' : 'botSettings.nav'),
        close: t('common.close'),
      }}
    >
      <span ref={heldRequest} hidden />
      <div ref={locate} data-settings-content={active?.id}>
        <SettingsReadOnly.Provider value={readOnly}>
          {active === undefined ? null : pins !== undefined && active.id === SETTINGS_HOME ? (
            <SettingsHome
              rows={[
                ...navRows.filter((row) => row.id !== SETTINGS_HOME),
                ...(remote
                  ? []
                  : rows.filter((row) => settingsPageTabs(row.id, rows).slice(1).includes(row))),
                ...(rows.some((row) => row.id === BOT_SETTINGS_SECTIONS.devices)
                  ? CONNECT_ACTIONS.map((action) => ({ id: action.id, label: t(action.label) }))
                  : []),
              ].map((row) => ({
                id: row.id,
                label: row.label,
                icon: <Icon name={rowIcon(row.id)} large />,
              }))}
              pins={pins}
              onOpen={(id) => {
                if (CONNECT_ACTIONS.some((action) => action.id === id))
                  void guard.leave(() => {
                    botSettings.open(id);
                  });
                else select(id);
              }}
              t={t}
            />
          ) : environments && remote && isRemoteSettingsSection(active.id) ? (
            <SettingsTabs
              tabs={tabs}
              active={active.id}
              label={navRows.find((row) => row.id === navId)?.label ?? active.label}
              onSelect={select}
              render={(id) =>
                isRemoteSettingsSection(id) ? (
                  <RemoteEnvironmentSection
                    key={id}
                    environments={environments}
                    hostId={remote.hostId}
                    name={remote.hostName}
                    section={id}
                    quiet={settingsPageStacked(id) && id !== tabs[0]?.id}
                    t={t}
                  />
                ) : null
              }
            />
          ) : active.id === HOST_LOOKS_SECTION ? (
            <HostLooksSection
              here={{ hostId: thisHost.id, name: hereName }}
              remotes={remotes.map(({ host }) => ({
                hostId: host.hostId,
                name: hostName(host.hostId, host.hostName),
              }))}
              t={t}
            />
          ) : active.id === COMPUTER_SECTION && merged ? (
            <>
              <SettingsSection title={t('botSettings.section.computer')}>
                {
                  renderSlot(
                    SECTION_SLOT,
                    { close, clientOnly: state.clientOnly === true },
                    { only: COMPUTER_SECTION },
                  ) as unknown as ReactNode
                }
              </SettingsSection>
              {rows.some((row) => row.id === BROWSER_SECTION) ? (
                <SettingsSection title={t('botSettings.section.browser')}>
                  {
                    renderSlot(
                      SECTION_SLOT,
                      { close, clientOnly: state.clientOnly === true },
                      { only: BROWSER_SECTION },
                    ) as unknown as ReactNode
                  }
                </SettingsSection>
              ) : null}
            </>
          ) : (
            <SettingsTabs
              tabs={tabs}
              active={active.id}
              label={navRows.find((row) => row.id === navId)?.label ?? active.label}
              onSelect={select}
              render={(id) =>
                renderSlot(
                  SECTION_SLOT,
                  {
                    close,
                    clientOnly: state.clientOnly === true,
                    pairPhone: state.pairPhone,
                  },
                  { only: id },
                ) as unknown as ReactNode
              }
            />
          )}
        </SettingsReadOnly.Provider>
      </div>
    </SettingsDialog>
  );
}

interface SectionLedger {
  slots: {
    entries(key: string): readonly {
      options: {
        id?: string;
        order?: number;
        label?: string | (() => string);
      };
    }[];
    getVersion(key: string): number;
    subscribe(key: string, listener: () => void): () => void;
  };
  locale: {
    getSnapshot(): { revision: number };
    subscribe(listener: () => void): () => void;
  };
}

export function botSettingsSectionSource(ctx: SectionLedger): BotSettingsSectionSource {
  let version = -1;
  let layoutVersion = -1;
  let revision = -1;
  let rows: readonly BotSettingsSectionRow[] = [];
  return {
    getSnapshot: () => {
      const nextVersion = ctx.slots.getVersion(SECTION_SLOT);
      const nextRevision = ctx.locale.getSnapshot().revision;
      const nextLayoutVersion = ctx.slots.getVersion('botharness.settings.layout');
      if (
        nextVersion !== version ||
        nextRevision !== revision ||
        nextLayoutVersion !== layoutVersion
      ) {
        version = nextVersion;
        layoutVersion = nextLayoutVersion;
        revision = nextRevision;
        rows = ctx.slots.entries(SECTION_SLOT).map(({ options }) => ({
          id: options.id ?? '',
          layoutAvailable: ctx.slots.entries('botharness.settings.layout').length > 0,
          clientLayoutAvailable: ctx.slots
            .entries('botharness.settings.layout')
            .some((entry) => entry.options.id === 'workspace-layout'),
          order: options.order ?? 0,
          label: typeof options.label === 'function' ? options.label() : (options.label ?? ''),
        }));
      }
      return rows;
    },
    subscribe: (listener) => {
      const offLedger = ctx.slots.subscribe(SECTION_SLOT, listener);
      const offLocale = ctx.locale.subscribe(listener);
      const offLayout = ctx.slots.subscribe('botharness.settings.layout', listener);
      return () => {
        offLedger();
        offLocale();
        offLayout();
      };
    },
  };
}

import { useCallback, useRef, useState, type ReactElement, type ReactNode } from 'react';

import type { BridgeActions } from './actions.js';
import { bridgeHost, type BridgeCall } from './bridge.js';
import type { DockPanel } from './dock-panels.js';
import { Button } from './ds/button.js';
import { Note } from './ds/note.js';
import type { BotHarnessTranslate } from './locale.js';
import { observeHumanAttention } from './messaging-defaults-live.js';
import { useMountedResource } from './mounted-resource.js';
import { readPairingRequests } from '@botharness/host-client/messaging';
import { STALE_HOST_ROLE } from '@botharness/host-client/team-roles';
import {
  loadMembers,
  loadTeamMode,
  teamRefusal,
  type TeamMember,
  type TeamModeView,
} from './team-bridge.js';
import {
  MANAGE_MEMBERS,
  MANAGE_ROLES,
  canManage,
  loadMemberPermissions,
  loadPermissionCatalog,
  loadRoles,
  updateRole,
  type PermissionEntry,
  type TeamRole,
} from './team-roles-bridge.js';
import { RoleDialog } from './team-roles.js';
import { teamErrorText } from './team-settings.js';
import { BotsSection } from './team-workbench/bots-section.js';
import { ChannelsSection } from './team-workbench/channels-section.js';
import { ExternalContactsSection } from './team-workbench/external-contacts-section.js';
import { ExternalRolesSection } from './team-workbench/external-roles-section.js';
import type { PersonFocus } from './team-workbench/pairing-request-model.js';
import { PairingRequestsSection } from './team-workbench/pairing-requests-section.js';
import { DetailNotice, EmptyDetail, WorkbenchFrame } from './team-workbench/frame.js';
import { ImConnectionsSection } from './team-workbench/im-connections-section.js';
import { InternalMembersSection } from './team-workbench/internal-members-section.js';
import { TeamNavigationContext, type TeamNavigation } from './team-workbench/next-step.js';
import { OversightPage, type OversightPageId } from './team-workbench/oversight-pages.js';
import { OverviewSection, type RequestCount } from './team-workbench/overview-section.js';
import { withChoice, type PermissionChoice } from './team-workbench/permission-model.js';
import { RoleBotScope } from './team-workbench/role-bot-scope.js';
import { RoleChannels, type ChannelFocus } from './team-workbench/role-channels.js';
import { RoleConflictNote, type RoleConflict } from './team-workbench/role-conflict.js';
import { RolesSection, type Inspection } from './team-workbench/roles-section.js';
import { SectionNav } from './team-workbench/section-nav.js';
import {
  TEAM_WORKBENCH_PANEL,
  imConnectionsOpener,
  teamSectionOpener,
  consumeTeamSectionRequests,
  pendingTeamSection,
} from './team-workbench/section-request.js';
import {
  resolveSection,
  visibleSections,
  type TeamSectionContext,
  type TeamSectionId,
} from './team-workbench/sections.js';

export {
  WORKBENCH_GROUPS,
  choiceOf,
  groupCatalog,
  withChoice,
  type PermissionChoice,
} from './team-workbench/permission-model.js';

export { TEAM_WORKBENCH_PANEL, imConnectionsOpener, teamSectionOpener };

export function TeamWorkbench({
  call,
  t,
  actions,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
  actions?: BridgeActions | undefined;
}): ReactElement {
  const [view, setView] = useState<TeamModeView>();
  const [roles, setRoles] = useState<readonly TeamRole[]>([]);
  const [catalog, setCatalog] = useState<readonly PermissionEntry[]>([]);
  const [members, setMembers] = useState<readonly TeamMember[]>([]);
  const [requested, setRequested] = useState(pendingTeamSection);
  const [editingRole, setEditingRole] = useState<TeamRole | 'new'>();
  const [selectedRole, setSelectedRole] = useState<string>();
  const [channelFocus, setChannelFocus] = useState<ChannelFocus>();
  const [personFocus, setPersonFocus] = useState<PersonFocus>();
  const [botFocus, setBotFocus] = useState<string>();
  const [focusToken, setFocusToken] = useState(0);
  const [requestCount, setRequestCount] = useState<RequestCount>();
  const [inspected, setInspected] = useState<Inspection>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [conflict, setConflict] = useState<RoleConflict>();
  const [inspectError, setInspectError] = useState<string>();
  const [pending, setPending] = useState<string>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const inspection = useRef(0);
  const inspecting = useRef<TeamMember | undefined>(undefined);

  const refresh = async (signal?: AbortSignal): Promise<void> => {
    try {
      const next = await loadTeamMode(call, signal);
      const admin = canManage(next.viewer, MANAGE_ROLES) || canManage(next.viewer, MANAGE_MEMBERS);
      const [roleList, permissions, people] = admin
        ? await Promise.all([
            loadRoles(call, signal),
            loadPermissionCatalog(call, signal),
            canManage(next.viewer, MANAGE_MEMBERS)
              ? loadMembers(call, signal)
              : Promise.resolve<TeamMember[]>([]),
          ])
        : [[], [], []];
      const pending = next.viewer.owner
        ? await readPairingRequests(bridgeHost(call, signal)).then(
            (result) => result.count,
            () => 'failed' as const,
          )
        : undefined;
      if (signal?.aborted === true) return;
      setRequestCount(pending);
      setView(next);
      setRoles(roleList);
      setCatalog(permissions);
      setMembers(people);
      setLoadFailed(false);
    } catch {
      if (signal?.aborted !== true) setLoadFailed(true);
    }
  };

  const mount = useMountedResource<HTMLElement>(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    const stop = consumeTeamSectionRequests((id, focus, token) => {
      setFocusToken(token);
      setChannelFocus(focus.channel);
      setPersonFocus(undefined);
      setBotFocus(focus.botSlug);
      setRequested(id);
    });
    return () => {
      stop();
      controller.abort();
    };
  }, [call]);

  const owner = view?.viewer.owner === true;
  const requestsLive = useMountedResource<HTMLElement>(() => {
    if (!owner) return undefined;
    let controller: AbortController | undefined;
    const read = (): void => {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      void readPairingRequests(bridgeHost(call, current.signal)).then(
        (result) => {
          if (!current.signal.aborted) setRequestCount(result.count);
        },
        () => {
          if (!current.signal.aborted) setRequestCount((count) => count ?? 'failed');
        },
      );
    };
    const stop = observeHumanAttention(read);
    return () => {
      stop();
      controller?.abort();
    };
  }, [call, owner]);
  const navRef = useCallback(
    (node: HTMLElement | null) => {
      mount(node);
      requestsLive(node);
    },
    [mount, requestsLive],
  );

  const clearInspection = (): void => {
    inspection.current++;
    inspecting.current = undefined;
    setInspected(undefined);
    setInspectError(undefined);
    setPending(undefined);
  };

  const inspect = async (member: TeamMember): Promise<void> => {
    const request = ++inspection.current;
    if (inspecting.current?.humanId !== member.humanId) setInspected(undefined);
    inspecting.current = member;
    setInspectError(undefined);
    setPending(member.humanId);
    try {
      const result = await loadMemberPermissions(call, member.humanId);
      if (request === inspection.current) setInspected({ member, result });
    } catch (failure) {
      if (request === inspection.current) setInspectError(teamErrorText(t, failure));
    } finally {
      if (request === inspection.current) setPending(undefined);
    }
  };

  const reinspect = async (): Promise<void> => {
    const member = inspecting.current;
    if (member === undefined) return;
    const reload = ++inspection.current;
    setPending(member.humanId);
    try {
      const result = await loadMemberPermissions(call, member.humanId);
      if (reload === inspection.current) {
        setInspected({ member, result });
        setInspectError(undefined);
      }
    } catch (failure) {
      if (reload === inspection.current) setInspectError(teamErrorText(t, failure));
    } finally {
      if (reload === inspection.current) setPending(undefined);
    }
  };

  const choose = async (target: TeamRole, id: string, choice: PermissionChoice): Promise<void> => {
    setBusy(true);
    setError(undefined);
    setConflict(undefined);
    try {
      const updated = await updateRole(call, {
        roleId: target.roleId,
        expectedRevision: target.revision,
        ...withChoice(target, id, choice),
      });
      setRoles((current) =>
        current.map((item) => (item.roleId === updated.roleId ? updated : item)),
      );
    } catch (failure) {
      if (teamRefusal(failure) === STALE_HOST_ROLE)
        setConflict({ roleId: target.roleId, id, choice, reloaded: false });
      else setError(teamErrorText(t, failure));
      setBusy(false);
      return;
    }
    await reinspect();
    setBusy(false);
  };

  const reloadRoles = async (): Promise<void> => {
    setBusy(true);
    try {
      setRoles(await loadRoles(call));
      setConflict((current) => (current === undefined ? current : { ...current, reloaded: true }));
    } catch (failure) {
      setError(teamErrorText(t, failure));
    }
    await reinspect();
    setBusy(false);
  };

  const reloadRoleList = async (): Promise<void> => {
    try {
      setRoles(await loadRoles(call));
    } catch (failure) {
      setError(teamErrorText(t, failure));
    }
  };

  const retry = async (): Promise<void> => {
    setRetrying(true);
    await refresh();
    setRetrying(false);
  };

  const openPerson = (id: 'externalContacts' | 'requests', focus: PersonFocus): void => {
    setPersonFocus(focus);
    setChannelFocus(undefined);
    setBotFocus(undefined);
    setRequested(id);
  };

  const openChannel = (focus: ChannelFocus): void => {
    setChannelFocus(focus);
    setBotFocus(undefined);
    setRequested('channels');
    clearInspection();
  };

  const context: TeamSectionContext = {
    view,
    roles,
    members,
    imConnections: actions !== undefined,
    requests: typeof requestCount === 'number' ? requestCount : undefined,
    focused: botFocus !== undefined ? 'bots' : channelFocus !== undefined ? 'channels' : undefined,
  };
  const sections = visibleSections(context);
  const section = view === undefined ? undefined : resolveSection(context, requested);

  const openSection = (id: TeamSectionId): void => {
    setRequested(id);
    setChannelFocus(undefined);
    setPersonFocus(undefined);
    setBotFocus(undefined);
    clearInspection();
  };

  const navigation: TeamNavigation = {
    canOpen: (id) => sections.some((item) => item.id === id),
    open: openSection,
  };

  const oversight = (id: OversightPageId): ReactNode =>
    view === undefined ? null : (
      <OversightPage id={id} call={call} t={t} view={view} roles={roles} members={members} />
    );

  const views: Record<TeamSectionId, () => ReactNode> = {
    overview: () =>
      view === undefined ? null : (
        <OverviewSection
          call={call}
          t={t}
          teamMode={view.enabled}
          requests={requestCount}
          actions={actions}
          onOpen={(id) => (navigation.canOpen(id) ? openSection(id) : undefined)}
        />
      ),
    roles: () =>
      view === undefined ? null : (
        <RolesSection
          t={t}
          view={view}
          roles={roles}
          catalog={catalog}
          members={members}
          selected={selectedRole}
          busy={busy}
          error={error}
          inspectError={inspectError}
          pending={pending}
          inspected={inspected}
          notice={
            conflict === undefined ? undefined : (
              <RoleConflictNote
                t={t}
                conflict={conflict}
                busy={busy}
                onReload={() => void reloadRoles()}
              />
            )
          }
          {...(canManage(view.viewer, MANAGE_ROLES)
            ? { onCreate: () => setEditingRole('new'), onEdit: setEditingRole }
            : {})}
          onSelect={(roleId) => {
            setSelectedRole(roleId);
            setConflict(undefined);
            clearInspection();
          }}
          resources={(role) =>
            view.enabled && canManage(view.viewer, MANAGE_ROLES) ? (
              <>
                <RoleBotScope
                  key={role.roleId}
                  call={call}
                  t={t}
                  roleId={role.roleId}
                  revision={role.revision}
                  onChanged={() => void reloadRoleList()}
                />
                <RoleChannels
                  key={`channels:${role.roleId}`}
                  call={call}
                  t={t}
                  roleId={role.roleId}
                  revision={role.revision}
                  onOpen={openChannel}
                />
              </>
            ) : null
          }
          onChoose={(role, id, choice) => void choose(role, id, choice)}
          onInspect={(member) => void inspect(member)}
        />
      ),
    members: () =>
      view === undefined ? null : (
        <InternalMembersSection
          call={call}
          t={t}
          view={view}
          members={members}
          roles={roles}
          catalog={catalog}
          inspected={inspected}
          pending={pending}
          inspectError={inspectError}
          onInspect={(member) => void inspect(member)}
          onChanged={() => refresh()}
        />
      ),
    bots: () =>
      view === undefined ? null : (
        <BotsSection
          key={botFocus === undefined ? 'bots' : `${botFocus}:${focusToken}`}
          call={call}
          t={t}
          view={view}
          roles={roles}
          members={members}
          actions={actions}
          focus={botFocus}
          onOpenChannel={openChannel}
        />
      ),
    externalContacts: () => (
      <ExternalContactsSection
        key={
          personFocus === undefined ? 'contacts' : `${personFocus.actorId}:${personFocus.botSlug}`
        }
        call={call}
        t={t}
        focus={personFocus}
        onOpenRequest={(focus) => openPerson('requests', focus)}
      />
    ),
    requests: () => (
      <PairingRequestsSection
        key={
          personFocus === undefined ? 'requests' : `${personFocus.actorId}:${personFocus.botSlug}`
        }
        call={call}
        t={t}
        focus={personFocus}
        onCount={setRequestCount}
        onOpenContact={(focus) => openPerson('externalContacts', focus)}
        onOpenRoles={() => {
          setPersonFocus(undefined);
          setRequested('externalRoles');
        }}
      />
    ),
    channels: () => (
      <ChannelsSection
        key={
          channelFocus === undefined
            ? 'channels'
            : `${channelFocus.channelId}:${channelFocus.tab}:${focusToken}`
        }
        call={call}
        t={t}
        focus={channelFocus}
      />
    ),
    spaces: () => oversight('spaces'),
    usage: () => oversight('usage'),
    audit: () => oversight('audit'),
    privateContent: () => oversight('privateContent'),
    externalRoles: () => <ExternalRolesSection call={call} t={t} />,
    imConnections: () =>
      actions === undefined ? null : <ImConnectionsSection call={call} t={t} actions={actions} />,
  };

  return (
    <WorkbenchFrame
      navRef={navRef}
      label={t('team.workbench.title')}
      nav={(compact) => (
        <SectionNav
          t={t}
          sections={view === undefined ? [] : sections}
          context={context}
          current={section?.id}
          compact={compact}
          onSelect={(id) => {
            if (id !== section?.id) openSection(id);
          }}
        />
      )}
    >
      {loadFailed ? (
        <DetailNotice>
          <Note tone="danger">
            {t('team.error.load')}
            <Button
              size="sm"
              variant="outline"
              disabled={retrying}
              data-team-retry=""
              onClick={() => void retry()}
            >
              {t('team.workbench.retry')}
            </Button>
          </Note>
        </DetailNotice>
      ) : view === undefined ? (
        <EmptyDetail icon="users">{t('team.workbench.loading')}</EmptyDetail>
      ) : section === undefined ? (
        <EmptyDetail icon="users">{t('team.workbench.noAccess')}</EmptyDetail>
      ) : (
        <TeamNavigationContext.Provider value={navigation}>
          {views[section.id]()}
          {editingRole === undefined || view === undefined ? null : (
            <RoleDialog
              call={call}
              t={t}
              role={editingRole === 'new' ? undefined : editingRole}
              catalog={catalog}
              viewer={view.viewer}
              onCancel={() => setEditingRole(undefined)}
              onSaved={() => {
                setEditingRole(undefined);
                clearInspection();
                void refresh();
              }}
              onReloaded={() => void refresh()}
            />
          )}
        </TeamNavigationContext.Provider>
      )}
    </WorkbenchFrame>
  );
}

export function createTeamWorkbenchPanel(
  call: BridgeCall,
  t: BotHarnessTranslate,
  actions: BridgeActions,
): DockPanel {
  return {
    id: TEAM_WORKBENCH_PANEL,
    title: t('team.workbench.title'),
    icon: 'users',
    scope: 'global',
    order: 400,
    presentation: 'workbench',
    defaultPosition: { zone: 'center' },
    component: () => <TeamWorkbench call={call} t={t} actions={actions} />,
  };
}

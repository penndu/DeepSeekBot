import { useCallback, useState, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';

import { listBots } from '@botharness/host-client/bots';
import { readExternalRoles, type HostExternalRole } from '@botharness/host-client/external-roles';
import {
  changeSenderAccess,
  readMessagingSnapshot,
  readPairingRequests,
  reviewPairingRequest,
  reviewPairingRequestWithCoverage,
} from '@botharness/host-client/messaging';
import type {
  ExternalContact,
  ExternalContactStatusFilter,
} from '@botharness/host-protocol/external-contacts';
import { bridgeHost, type BridgeCall } from '../bridge.js';
import type { DockPanel, DockPanelHost, DockPanelProps } from '../dock-panels.js';
import { Button } from '../ds/button.js';
import { PanelEmptyState } from '../ds/empty-state.js';
import { Icon } from '../ds/icon.js';
import { IconButton } from '../ds/icon-button.js';
import { Note } from '../ds/note.js';
import { SegmentedControl } from '../ds/segmented.js';
import { SettingsRow, SettingsSection } from '../ds/settings-row.js';
import { space } from '../ds/tobs.stylex.js';
import { Tooltip } from '../ds/tooltip.js';
import type { BotHarnessTranslate } from '../locale.js';
import { observeHumanAttention } from '../messaging-defaults-live.js';
import { useMountedResource } from '../mounted-resource.js';
import { loadTeamMode } from '../team-bridge.js';
import { BotContactsTab } from './bot-contacts-tab.js';
import { useBotContactsSubject } from './bot-contacts-subject.js';
import { ContactRoleDialog, type RoleChange, type RoleDraft } from './bot-contact-role-dialog.js';
import {
  contactPairings,
  exceptionLists,
  type BotContactsTabId,
  type ContactPairing,
} from './bot-contacts-model.js';
import { BotMembersTab } from './bot-members-tab.js';
import { CONTACT_FILTERS, contactName } from './external-contact-model.js';
import type { BotEntry } from './external-roles-section.js';
import { ChipFilter } from './frame.js';
import {
  RejectRequestDialog,
  ApproveRequestDialog,
  type DialogFailure,
} from './pairing-request-dialogs.js';
import {
  isStaleRefusal,
  requestErrorText,
  requesterName,
  rolesForBot,
  type PendingPairingRequest,
} from './pairing-request-model.js';
import { openTeamWorkbenchSection, type TeamSectionFocus } from './section-request.js';
import { followRosterRead } from './roster-read.js';
import { canManageContacts, type TeamSectionId } from './sections.js';

export const BOT_CONTACTS_PANEL = 'botharness-bot-contacts';

const styles = stylex.create({
  root: { display: 'flex', flexDirection: 'column', gap: space.x4, minWidth: 0 },
});

export type OpenTeam = (section: TeamSectionId, focus?: TeamSectionFocus) => void;

export function OpenInTeamButton({
  call,
  t,
  slug,
  openTeam,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
  slug: string;
  openTeam: OpenTeam;
}): ReactElement {
  const subject = useBotContactsSubject(call, slug);
  const label =
    typeof subject !== 'object'
      ? ''
      : subject.botPage
        ? t('team.botContacts.openTeam', { bot: subject.name })
        : t('team.botContacts.openRoles');
  return (
    <span hidden={typeof subject !== 'object'}>
      {typeof subject === 'object' ? (
        <Tooltip label={label} side="bottom" portal delayMs={500}>
          <IconButton
            aria-label={label}
            data-bot-contacts-open-team={slug}
            onClick={() =>
              typeof subject === 'object' && subject.botPage
                ? openTeam('bots', { botSlug: slug })
                : openTeam('externalRoles')
            }
          >
            <Icon name="external-link" />
          </IconButton>
        </Tooltip>
      ) : null}
    </span>
  );
}

export function BotContactsPanel({
  call,
  t,
  slug,
  openTeam,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
  slug: string;
  openTeam: OpenTeam;
}): ReactElement {
  const subject = useBotContactsSubject(call, slug);
  const [tab, setTab] = useState<BotContactsTabId>('external');
  const id = `bh-bot-contacts-${slug}`;
  return (
    <div
      data-bot-contacts={slug}
      data-bot-contacts-denied={subject === 'denied' ? '' : undefined}
      {...stylex.props(styles.root)}
    >
      {subject === undefined ? (
        <PanelEmptyState icon="users">{t('team.workbench.loading')}</PanelEmptyState>
      ) : subject === 'failed' ? (
        <Note tone="danger">{t('team.error.load')}</Note>
      ) : subject === 'denied' ? (
        <PanelEmptyState icon="users">{t('team.botContacts.noAccess')}</PanelEmptyState>
      ) : (
        <>
          <SegmentedControl<BotContactsTabId>
            id={id}
            label={t('team.botContacts.kind')}
            value={tab}
            controlsPanel
            options={[
              { value: 'external', label: t('team.botContacts.external') },
              { value: 'internal', label: t('team.botContacts.internal') },
            ]}
            onChange={setTab}
          />
          <div role="tabpanel" id={`${id}-${tab}-panel`} aria-labelledby={`${id}-${tab}`}>
            {tab === 'external' ? (
              <ExternalContactsPane
                call={call}
                t={t}
                slug={slug}
                botName={subject.name}
                owner={subject.access.owner}
                openTeam={openTeam}
              />
            ) : (
              <BotMembersTab
                call={call}
                t={t}
                slug={slug}
                memberName={() => undefined}
                seesAllMembers={subject.access.seesAllMembers}
                onOpen={(channel) => openTeam('channels', { channel })}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}

type Review = { readonly kind: 'approve' | 'reject'; readonly request: PendingPairingRequest };

interface RoleTarget {
  readonly contact: ExternalContact;
  readonly pairings: readonly ContactPairing[];
  readonly roles: readonly HostExternalRole[];
  readonly draft?: RoleDraft | undefined;
}

function ExternalContactsPane({
  call,
  t,
  slug,
  botName,
  owner,
  openTeam,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
  slug: string;
  botName: string;
  owner: boolean;
  openTeam: OpenTeam;
}): ReactElement {
  const [status, setStatus] = useState<ExternalContactStatusFilter>('all');
  const [revision, setRevision] = useState(0);
  const [requests, setRequests] = useState<readonly PendingPairingRequest[]>();
  const [requestsFailed, setRequestsFailed] = useState(false);
  const [bots, setBots] = useState<readonly BotEntry[]>([]);
  const [roles, setRoles] = useState<readonly HostExternalRole[]>([]);
  const [review, setReview] = useState<Review>();
  const [target, setTarget] = useState<RoleTarget>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<DialogFailure>();
  const [notice, setNotice] = useState<string>();

  const loadRequests = useCallback(
    async (signal?: AbortSignal): Promise<readonly PendingPairingRequest[]> => {
      const result = await readPairingRequests(bridgeHost(call, signal), { botSlugs: [slug] });
      if (signal?.aborted !== true) {
        setRequests(result.requests);
        setRequestsFailed(false);
      }
      return result.requests;
    },
    [call, slug],
  );

  const loadRoles = async (signal?: AbortSignal): Promise<readonly HostExternalRole[]> => {
    const list = await readExternalRoles(bridgeHost(call, signal));
    if (signal?.aborted !== true) setRoles(list);
    return list;
  };

  const mount = useMountedResource<HTMLDivElement>(() => {
    if (!owner) return undefined;
    const controller = new AbortController();
    const { signal } = controller;
    void listBots(bridgeHost(call, signal))
      .then((list) => {
        if (signal.aborted) return;
        setBots(
          list.map((bot) => ({
            slug: bot.slug,
            name: bot.tob?.defaultName === true ? t('tob.defaultName') : bot.displayName,
          })),
        );
      })
      .catch(() => undefined);
    void loadRoles(signal).catch(() => undefined);
    let current: AbortController | undefined;
    const read = (): void => {
      current?.abort();
      const next = new AbortController();
      current = next;
      void loadRequests(next.signal).catch(() => {
        if (!next.signal.aborted) setRequestsFailed(true);
      });
    };
    read();
    const stop = observeHumanAttention(read);
    return () => {
      stop();
      current?.abort();
      controller.abort();
    };
  }, [call, slug, owner, t, loadRequests]);

  const names = new Map(bots.map((bot) => [bot.slug, bot.name]));
  const roleText = (ids: readonly string[]): string =>
    ids.length === 0
      ? t('team.externalContacts.noRoles')
      : t('team.externalContacts.roles', {
          roles: ids.map((id) => roles.find((item) => item.id === id)?.name ?? id).join('、'),
        });
  const nameOf = (value: string): string =>
    value === slug ? botName : (names.get(value) ?? value);

  const closeDialog = (): void => {
    if (busy) return;
    setReview(undefined);
    setTarget(undefined);
    setFailure(undefined);
  };

  const decide = async (role?: HostExternalRole): Promise<void> => {
    if (review === undefined) return;
    const request = review.request;
    setBusy(true);
    setFailure(undefined);
    try {
      await reviewPairingRequestWithCoverage(
        bridgeHost(call),
        slug,
        role === undefined
          ? { kind: 'reject', id: request.id, expectedRevision: request.revision }
          : {
              kind: 'approve',
              id: request.id,
              expectedRevision: request.revision,
              roleId: role.id,
              expectedRoleRevision: role.revision,
            },
      );
      setReview(undefined);
      setRevision((value) => value + 1);
      await loadRequests().catch(() => setRequestsFailed(true));
    } catch (error) {
      setFailure({ text: requestErrorText(t, error), stale: isStaleRefusal(error) });
    } finally {
      setBusy(false);
    }
  };

  const refreshReview = async (): Promise<void> => {
    if (review === undefined) return;
    setBusy(true);
    try {
      const [loaded] = await Promise.all([loadRequests(), loadRoles()]);
      const fresh = loaded.find((item) => item.id === review.request.id);
      setFailure(undefined);
      if (fresh === undefined) {
        setReview(undefined);
        setNotice(t('team.requests.error.gone'));
      } else setReview({ kind: review.kind, request: fresh });
    } catch (error) {
      setFailure({ text: requestErrorText(t, error), stale: false });
    } finally {
      setBusy(false);
    }
  };

  const readTarget = async (contact: ExternalContact): Promise<RoleTarget> => {
    const host = bridgeHost(call);
    const [snapshot, list] = await Promise.all([
      readMessagingSnapshot(host, slug, 'saved'),
      loadRoles(),
    ]);
    return {
      contact,
      pairings: contactPairings(snapshot, contact),
      roles: rolesForBot(list, slug),
    };
  };

  const openRole = async (contact: ExternalContact): Promise<void> => {
    setBusy(true);
    setNotice(undefined);
    setFailure(undefined);
    try {
      const next = await readTarget(contact);
      if (next.pairings.length === 0) setNotice(t('team.externalContacts.error.notFound'));
      else setTarget(next);
    } catch (error) {
      setNotice(requestErrorText(t, error));
    } finally {
      setBusy(false);
    }
  };

  const refreshRole = async (draft: RoleDraft | undefined): Promise<void> => {
    if (target === undefined) return;
    setBusy(true);
    try {
      const next = await readTarget(target.contact);
      setFailure(undefined);
      if (next.pairings.length === 0) {
        setTarget(undefined);
        setNotice(t('team.externalContacts.error.notFound'));
      } else setTarget({ ...next, draft });
    } catch (error) {
      setFailure({ text: requestErrorText(t, error), stale: true });
    } finally {
      setBusy(false);
    }
  };

  const saveRole = async (change: RoleChange): Promise<void> => {
    const host = bridgeHost(call);
    setBusy(true);
    setFailure(undefined);
    let revision = change.pairing.revision;
    let roleSaved = false;
    try {
      if (change.role !== undefined) {
        revision = (
          await reviewPairingRequest(host, slug, {
            kind: 'reapprove',
            id: change.pairing.id,
            expectedRevision: revision,
            roleId: change.role.id,
            expectedRoleRevision: change.role.revision,
          })
        ).revision;
        roleSaved = true;
        setRevision((value) => value + 1);
      }
      if (change.choices !== undefined)
        await changeSenderAccess(host, slug, {
          kind: 'person-permissions',
          id: change.pairing.id,
          expectedRevision: revision,
          ...exceptionLists(change.choices),
        });
      setTarget(undefined);
      setRevision((value) => value + 1);
    } catch (error) {
      const reason = requestErrorText(t, error);
      if (!roleSaved || target === undefined) {
        setFailure({ text: reason, stale: isStaleRefusal(error) });
        return;
      }
      const fresh = await readTarget(target.contact).catch(() => undefined);
      const roleId = change.role?.id ?? change.pairing.roleId;
      const draft = { ...change.draft, roleId: undefined };
      if (fresh?.pairings.length === 0) {
        setTarget(undefined);
        setNotice(t('team.externalContacts.error.notFound'));
        return;
      }
      setTarget({
        ...(fresh ?? {
          ...target,
          pairings: target.pairings.map((item) =>
            item.id === change.pairing.id
              ? { ...item, ...(roleId === undefined ? {} : { roleId }), revision }
              : item,
          ),
        }),
        draft,
      });
      setFailure({
        text: t('team.botContacts.partial', { reason }),
        stale: fresh === undefined && isStaleRefusal(error),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={mount} data-bot-contacts-external={slug} {...stylex.props(styles.root)}>
      <ChipFilter<ExternalContactStatusFilter>
        id={`bh-bot-contacts-status-${slug}`}
        filter={{
          label: t('team.externalContacts.status'),
          value: status,
          onChange: setStatus,
          options: CONTACT_FILTERS.map((value) => ({
            value,
            label: t(`team.externalContacts.status.${value}`),
          })),
        }}
      />
      {owner ? (
        <SettingsSection
          title={t('team.botContacts.requests')}
          description={t('team.botContacts.requests.hint')}
        >
          {requestsFailed ? (
            <SettingsRow
              title={t('team.error.load')}
              control={
                <Button
                  size="sm"
                  variant="outline"
                  data-bot-contacts-requests-retry=""
                  onClick={() => void loadRequests().catch(() => setRequestsFailed(true))}
                >
                  {t('team.workbench.retry')}
                </Button>
              }
            />
          ) : requests === undefined ? (
            <SettingsRow title={t('team.workbench.loading')} />
          ) : requests.length === 0 ? (
            <SettingsRow title={t('team.botContacts.requests.none')} />
          ) : (
            requests.map((request) => (
              <SettingsRow
                key={request.id}
                icon={<Icon name="user-plus" />}
                title={requesterName(request)}
                description={request.accountName}
                data={{ 'data-bot-contacts-request': request.id }}
                control={
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={`${requesterName(request)} · ${t('team.botContacts.review')}`}
                    data-bot-contacts-review={request.id}
                    onClick={() => {
                      setFailure(undefined);
                      setReview({ kind: 'approve', request });
                    }}
                  >
                    {t('team.botContacts.review')}
                  </Button>
                }
              />
            ))
          )}
        </SettingsSection>
      ) : (
        <Note>
          <span data-bot-contacts-owner-only="">{t('team.botContacts.ownerOnly')}</span>
        </Note>
      )}
      {notice === undefined ? null : <Note>{notice}</Note>}
      <BotContactsTab
        call={call}
        t={t}
        slug={slug}
        botName={botName}
        status={status}
        revision={revision}
        detail={
          owner
            ? (contact, bot) =>
                bot.status === 'paired' ? (
                  <SettingsRow
                    icon={<Icon name="id-card" />}
                    title={roleText(bot.roleIds)}
                    data={{ 'data-bot-contact-role-row': contact.id }}
                    control={
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        aria-label={`${contactName(contact)} · ${t('team.botContacts.role')}`}
                        data-bot-contact-role-open={contact.id}
                        onClick={() => void openRole(contact)}
                      >
                        {t('team.botContacts.change')}
                      </Button>
                    }
                  />
                ) : null
            : undefined
        }
      />
      {review === undefined ? null : review.kind === 'approve' ? (
        <ApproveRequestDialog
          key={`${review.request.id}:${review.request.revision}`}
          t={t}
          request={review.request}
          roles={roles}
          bots={bots}
          botName={nameOf}
          busy={busy}
          failure={failure}
          onRefresh={() => void refreshReview()}
          onOpenRoles={() => {
            setReview(undefined);
            openTeam('externalRoles');
          }}
          onCancel={closeDialog}
          onApprove={(role) => void decide(role)}
          onReject={() => {
            setFailure(undefined);
            setReview({ kind: 'reject', request: review.request });
          }}
        />
      ) : (
        <RejectRequestDialog
          t={t}
          request={review.request}
          botName={nameOf}
          busy={busy}
          failure={failure}
          onRefresh={() => void refreshReview()}
          onCancel={closeDialog}
          onReject={() => void decide()}
        />
      )}
      {target === undefined ? null : (
        <ContactRoleDialog
          key={target.pairings.map((item) => `${item.id}:${item.revision}`).join('|')}
          t={t}
          name={contactName(target.contact)}
          bot={botName}
          pairings={target.pairings}
          roles={target.roles}
          draft={target.draft}
          busy={busy}
          failure={failure}
          onRefresh={(draft) => void refreshRole(draft)}
          onCancel={closeDialog}
          onSave={(change) => void saveRole(change)}
        />
      )}
    </div>
  );
}

function PanelBody({
  channel,
  call,
  t,
  openTeam,
}: DockPanelProps & { call: BridgeCall; t: BotHarnessTranslate; openTeam: OpenTeam }) {
  const slug = channel?.type === 'dm' ? channel.botSlug : undefined;
  if (slug === undefined)
    return <PanelEmptyState icon="users">{t('team.botContacts.noBot')}</PanelEmptyState>;
  return <BotContactsPanel key={slug} call={call} t={t} slug={slug} openTeam={openTeam} />;
}

function PanelAction({
  channel,
  call,
  t,
  openTeam,
}: DockPanelProps & { call: BridgeCall; t: BotHarnessTranslate; openTeam: OpenTeam }) {
  const slug = channel?.type === 'dm' ? channel.botSlug : undefined;
  if (slug === undefined) return null;
  return <OpenInTeamButton key={slug} call={call} t={t} slug={slug} openTeam={openTeam} />;
}

export function createBotContactsPanel(
  call: BridgeCall,
  t: BotHarnessTranslate,
  openTeam: OpenTeam,
): DockPanel {
  return {
    id: BOT_CONTACTS_PANEL,
    title: t('team.botContacts.title'),
    icon: 'users',
    scope: 'channel',
    binding: 'current-bot',
    order: 30,
    defaultPosition: { zone: 'right' },
    component: (props) => <PanelBody {...props} call={call} t={t} openTeam={openTeam} />,
    headerAction: (props) => <PanelAction {...props} call={call} t={t} openTeam={openTeam} />,
  };
}

export function registerBotContactsPanel(
  call: BridgeCall,
  t: BotHarnessTranslate,
  panels: DockPanelHost,
  locale: { subscribe(listener: () => void): () => void },
  activate: () => void,
): () => void {
  let release: (() => void) | undefined;
  let unsubscribe: (() => void) | undefined;
  const register = (): void => {
    release?.();
    release = panels.register(
      createBotContactsPanel(call, t, (section, focus) =>
        openTeamWorkbenchSection(panels, activate, section, focus),
      ),
    );
  };
  const withdraw = (): void => {
    unsubscribe?.();
    unsubscribe = undefined;
    release?.();
    release = undefined;
  };
  const stop = followRosterRead((signal) => {
    loadTeamMode(call, signal).then(
      (view) => {
        if (signal.aborted) return;
        if (!canManageContacts(view.viewer)) withdraw();
        else if (release === undefined) {
          register();
          unsubscribe = locale.subscribe(register);
        }
      },
      () => undefined,
    );
  });
  return () => {
    stop();
    withdraw();
  };
}

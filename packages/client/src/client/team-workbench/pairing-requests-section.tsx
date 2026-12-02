import { useState, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';

import { listBots } from '@botharness/host-client/bots';
import { readExternalRoles, type HostExternalRole } from '@botharness/host-client/external-roles';
import {
  readPairingRequests,
  reviewPairingRequestWithCoverage,
} from '@botharness/host-client/messaging';
import { bridgeHost, type BridgeCall } from '../bridge.js';
import { Button } from '../ds/button.js';
import { PanelEmptyState } from '../ds/empty-state.js';
import { Icon } from '../ds/icon.js';
import { MultiCombobox } from '../ds/multi-combobox.js';
import { NavItem } from '../ds/nav-item.js';
import { Note } from '../ds/note.js';
import { SettingsRow, SettingsSection, SettingsValue } from '../ds/settings-row.js';
import { space } from '../ds/tobs.stylex.js';
import type { BotHarnessTranslate } from '../locale.js';
import { useMountedResource } from '../mounted-resource.js';
import type { BotEntry } from './external-roles-section.js';
import { DetailColumn, EmptyDetail, ListColumn, PanelGap } from './frame.js';
import { NextStep } from './next-step.js';
import {
  keepKnownPolicies,
  readPairingPolicies,
  type PairingPolicies,
} from './pairing-policy-read.js';
import {
  ApprovedSummary,
  ApproveRequestDialog,
  RejectRequestDialog,
  type DialogFailure,
} from './pairing-request-dialogs.js';
import {
  formatMoment,
  isStaleRefusal,
  matchesPerson,
  requestErrorText,
  requesterName,
  type PendingPairingRequest,
  type PersonFocus,
} from './pairing-request-model.js';
import { followRosterRead } from './roster-read.js';

const styles = stylex.create({
  contents: { display: 'contents' },
  actions: { display: 'inline-flex', flexWrap: 'wrap', gap: space.x2 },
});

type Review = { readonly kind: 'approve' | 'reject'; readonly request: PendingPairingRequest };

interface Approved {
  readonly request: PendingPairingRequest;
  readonly others: readonly string[];
}

export function PairingRequestsSection({
  call,
  t,
  focus,
  onCount,
  onOpenContact,
  onOpenRoles,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
  focus?: PersonFocus | undefined;
  onCount(count: number): void;
  onOpenContact(focus: PersonFocus): void;
  onOpenRoles(): void;
}): ReactElement {
  const [requests, setRequests] = useState<readonly PendingPairingRequest[]>([]);
  const [bots, setBots] = useState<readonly BotEntry[]>([]);
  const [roles, setRoles] = useState<readonly HostExternalRole[]>([]);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<string>();
  const [query, setQuery] = useState('');
  const [botSlugs, setBotSlugs] = useState<readonly string[]>([]);
  const [review, setReview] = useState<Review>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<DialogFailure>();
  const [notice, setNotice] = useState<string>();
  const [approved, setApproved] = useState<Approved>();
  const [pairing, setPairing] = useState<PairingPolicies | 'failed'>();

  const loadRequests = async (signal?: AbortSignal): Promise<readonly PendingPairingRequest[]> => {
    const host = bridgeHost(call, signal);
    const [filtered, all] = await Promise.all([
      readPairingRequests(host, { botSlugs: [...botSlugs] }),
      botSlugs.length === 0 ? undefined : readPairingRequests(host),
    ]);
    if (signal?.aborted === true) return filtered.requests;
    setRequests(filtered.requests);
    onCount((all ?? filtered).count);
    return filtered.requests;
  };

  const loadRoles = async (signal?: AbortSignal): Promise<readonly HostExternalRole[]> => {
    const list = await readExternalRoles(bridgeHost(call, signal));
    if (signal?.aborted !== true) setRoles(list);
    return list;
  };

  const loadPairing = (signal?: AbortSignal): void => {
    void readPairingPolicies(call, signal).then(
      (next) => {
        if (signal?.aborted === true) return;
        setPairing((current) =>
          keepKnownPolicies(typeof current === 'object' ? current : undefined, next),
        );
      },
      () => {
        if (signal?.aborted !== true) setPairing((current) => current ?? 'failed');
      },
    );
  };

  const mount = useMountedResource<HTMLDivElement>(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const stopPairing = followRosterRead(call, loadPairing, { pairing: true });
    void Promise.all([listBots(bridgeHost(call, signal)), loadRoles(signal).catch(() => [])])
      .then(([botList]) => {
        if (signal.aborted) return;
        setBots(
          botList.map((bot) => ({
            slug: bot.slug,
            name: bot.tob?.defaultName === true ? t('tob.defaultName') : bot.displayName,
          })),
        );
      })
      .catch(() => undefined);
    return () => {
      stopPairing();
      controller.abort();
    };
  }, [call, t]);

  const list = useMountedResource<HTMLDivElement>(() => {
    const controller = new AbortController();
    void loadRequests(controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setFailed(false);
        setReady(true);
        if (focus !== undefined) {
          const match = loaded.find((item) => matchesPerson(focus, item.actorId, [item.botSlug]));
          if (match !== undefined) setSelected(match.id);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [call, botSlugs.join('\u0000'), attempt]);

  const names = new Map(bots.map((bot) => [bot.slug, bot.name]));
  const botName = (slug: string): string => names.get(slug) ?? slug;

  const needle = query.trim().toLocaleLowerCase();
  const shown = requests.filter(
    (item) =>
      needle === '' ||
      requesterName(item).toLocaleLowerCase().includes(needle) ||
      item.actorId.toLocaleLowerCase().includes(needle) ||
      botName(item.botSlug).toLocaleLowerCase().includes(needle),
  );
  const request =
    approved === undefined ? (shown.find((item) => item.id === selected) ?? shown[0]) : undefined;

  const open = (kind: Review['kind'], target: PendingPairingRequest): void => {
    setFailure(undefined);
    setNotice(undefined);
    setReview({ kind, request: target });
  };

  const close = (): void => {
    if (busy) return;
    setReview(undefined);
    setFailure(undefined);
  };

  const refresh = async (): Promise<void> => {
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

  const decide = async (role?: HostExternalRole): Promise<void> => {
    if (review === undefined) return;
    const target = review.request;
    setBusy(true);
    setFailure(undefined);
    try {
      const result = await reviewPairingRequestWithCoverage(
        bridgeHost(call),
        target.botSlug,
        role === undefined
          ? { kind: 'reject', id: target.id, expectedRevision: target.revision }
          : {
              kind: 'approve',
              id: target.id,
              expectedRevision: target.revision,
              roleId: role.id,
              expectedRoleRevision: role.revision,
            },
      );
      setReview(undefined);
      setApproved(
        role === undefined ? undefined : { request: target, others: result.otherBotSlugs },
      );
      setSelected(undefined);
      await loadRequests().catch(() => setAttempt((value) => value + 1));
    } catch (error) {
      setFailure({ text: requestErrorText(t, error), stale: isStaleRefusal(error) });
    } finally {
      setBusy(false);
    }
  };

  const retry = (): void => {
    setFailed(false);
    setAttempt((value) => value + 1);
  };

  const filtered = botSlugs.length > 0;
  const noRequests = ready && requests.length === 0 && !filtered;
  const known = typeof pairing === 'object' ? pairing : undefined;
  const pairingRequired = known?.policies.some((policy) => policy.restricted) === true;
  const pairingOpen =
    known !== undefined &&
    !pairingRequired &&
    (known.connections.length === 0 || known.policies.length > 0);
  const pairingUnread =
    !pairingRequired && (pairing === 'failed' || (known?.unread.length ?? 0) > 0);

  return (
    <div ref={mount} {...stylex.props(styles.contents)} data-panel-columns="">
      <div ref={list} {...stylex.props(styles.contents)} data-pairing-requests="">
        <ListColumn
          title={t('team.requests.title')}
          count={ready ? requests.length : undefined}
          search={{ label: t('team.requests.search'), value: query, onChange: setQuery }}
          tools={
            <MultiCombobox
              label={t('team.externalContacts.bots')}
              placeholder={t('team.externalContacts.allBots')}
              options={bots.map((bot) => ({ value: bot.slug, label: bot.name }))}
              value={botSlugs}
              onChange={setBotSlugs}
              removeLabel={(name) => t('team.externalContacts.removeBot', { name })}
              emptyLabel={t('team.externalContacts.noBotMatch')}
              data={{ 'data-pairing-requests-bots': '' }}
            />
          }
          status={
            failed ? (
              <Note tone="danger">
                {t('team.error.load')}
                <Button size="sm" variant="outline" data-pairing-requests-retry="" onClick={retry}>
                  {t('team.workbench.retry')}
                </Button>
              </Note>
            ) : !ready ? (
              <PanelEmptyState icon="user-plus">{t('team.workbench.loading')}</PanelEmptyState>
            ) : requests.length === 0 ? (
              <PanelEmptyState icon="user-plus">
                {filtered ? t('team.workbench.noMatch') : t('team.requests.none')}
              </PanelEmptyState>
            ) : shown.length === 0 ? (
              <Note>{t('team.workbench.noMatch')}</Note>
            ) : notice === undefined ? undefined : (
              <Note>{notice}</Note>
            )
          }
        >
          {shown.map((item) => (
            <li key={item.id}>
              <NavItem
                icon={<Icon name="user-plus" />}
                label={requesterName(item)}
                description={[botName(item.botSlug), item.accountName].join(' · ')}
                multiline
                current={item.id === request?.id}
                data={{ 'data-pairing-request': item.id }}
                onSelect={() => {
                  setApproved(undefined);
                  setNotice(undefined);
                  setSelected(item.id);
                }}
              />
            </li>
          ))}
        </ListColumn>
      </div>
      <PanelGap />
      {approved !== undefined ? (
        <DetailColumn
          icon={<Icon name="user-check" />}
          title={t('team.requests.approved', { name: requesterName(approved.request) })}
          action={
            <Button
              size="sm"
              variant="outline"
              data-pairing-request-contact=""
              onClick={() =>
                onOpenContact({
                  actorId: approved.request.actorId,
                  botSlug: approved.request.botSlug,
                })
              }
            >
              {t('team.requests.openContact')}
            </Button>
          }
          data={{ 'data-pairing-request-approved': approved.request.id }}
        >
          <ApprovedSummary
            t={t}
            bot={botName(approved.request.botSlug)}
            request={approved.request}
            others={approved.others.map((slug) => ({ slug, name: botName(slug) }))}
          />
        </DetailColumn>
      ) : request === undefined ? (
        <EmptyDetail
          icon="user-plus"
          action={
            noRequests && (pairingOpen || pairingUnread) ? (
              <>
                {pairingOpen ? (
                  <NextStep t={t} step="team.overview.next.pairing" to="imConnections" />
                ) : null}
                {pairingUnread ? (
                  <Note tone="warning">
                    {t('team.requests.pairingUnread')}{' '}
                    <Button
                      size="sm"
                      variant="outline"
                      data-pairing-policy-retry=""
                      onClick={() => loadPairing()}
                    >
                      {t('team.workbench.retry')}
                    </Button>
                  </Note>
                ) : null}
              </>
            ) : undefined
          }
        >
          {noRequests
            ? t(pairingRequired ? 'team.requests.waiting' : 'team.requests.empty')
            : t('team.requests.pick')}
        </EmptyDetail>
      ) : (
        <DetailColumn
          icon={<Icon name="user-plus" />}
          title={requesterName(request)}
          action={
            <span {...stylex.props(styles.actions)}>
              <Button
                size="sm"
                variant="outline"
                data-pairing-request-reject={request.id}
                onClick={() => open('reject', request)}
              >
                {t('team.requests.reject')}
              </Button>
              <Button
                size="sm"
                variant="primary"
                data-pairing-request-approve={request.id}
                onClick={() => open('approve', request)}
              >
                {t('team.requests.approve')}
              </Button>
            </span>
          }
          data={{ 'data-pairing-request-detail': request.id }}
        >
          <SettingsSection title={t('team.requests.wants', { bot: botName(request.botSlug) })}>
            <SettingsRow
              icon={<Icon name="bot" />}
              title={t('team.requests.bot')}
              control={<SettingsValue>{botName(request.botSlug)}</SettingsValue>}
            />
            <SettingsRow
              icon={<Icon name="messages-square" />}
              title={t('team.requests.app')}
              control={<SettingsValue>{request.accountName}</SettingsValue>}
            />
            {request.conversationKind === undefined ? null : (
              <SettingsRow
                title={t('team.requests.conversation')}
                control={
                  <SettingsValue>
                    {t(`team.requests.conversation.${request.conversationKind}`)}
                  </SettingsValue>
                }
              />
            )}
            <SettingsRow
              title={t('team.requests.requested')}
              control={<SettingsValue>{formatMoment(t, request.createdAt)}</SettingsValue>}
            />
            <SettingsRow
              title={t('team.requests.expires')}
              control={<SettingsValue>{formatMoment(t, request.expiresAt)}</SettingsValue>}
            />
            <SettingsRow
              title={t('team.requests.reference')}
              control={<SettingsValue>{request.reference}</SettingsValue>}
            />
          </SettingsSection>
          <SettingsSection>
            <SettingsRow
              icon={<Icon name="user" />}
              title={t('team.externalContacts.title')}
              description={request.actorId}
              control={
                <Button
                  size="sm"
                  variant="outline"
                  data-pairing-request-contact=""
                  onClick={() =>
                    onOpenContact({ actorId: request.actorId, botSlug: request.botSlug })
                  }
                >
                  {t('team.requests.openContact')}
                </Button>
              }
            />
          </SettingsSection>
        </DetailColumn>
      )}
      {review === undefined ? null : review.kind === 'approve' ? (
        <ApproveRequestDialog
          key={`${review.request.id}:${review.request.revision}`}
          t={t}
          request={review.request}
          roles={roles}
          bots={bots}
          botName={botName}
          busy={busy}
          failure={failure}
          onRefresh={() => void refresh()}
          onOpenRoles={() => {
            setReview(undefined);
            onOpenRoles();
          }}
          onCancel={close}
          onApprove={(role) => void decide(role)}
        />
      ) : (
        <RejectRequestDialog
          t={t}
          request={review.request}
          botName={botName}
          busy={busy}
          failure={failure}
          onRefresh={() => void refresh()}
          onCancel={close}
          onReject={() => void decide()}
        />
      )}
    </div>
  );
}

import { useRef, useState, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';

import { listBots } from '@botharness/host-client/bots';
import {
  EXTERNAL_CONTACT_PAGE,
  readExternalContacts,
} from '@botharness/host-client/external-contacts';
import { readExternalRoles } from '@botharness/host-client/external-roles';
import type {
  ExternalContact,
  ExternalContactStatusFilter,
} from '@botharness/host-protocol/external-contacts';
import { bridgeHost, type BridgeCall } from '../bridge.js';
import { Button } from '../ds/button.js';
import { PanelEmptyState } from '../ds/empty-state.js';
import { Icon } from '../ds/icon.js';
import { MultiCombobox } from '../ds/multi-combobox.js';
import { NavItem } from '../ds/nav-item.js';
import { Note } from '../ds/note.js';
import { SettingsRow, SettingsSection } from '../ds/settings-row.js';
import { Tag } from '../ds/tag.js';
import { space } from '../ds/tobs.stylex.js';
import type { BotHarnessTranslate } from '../locale.js';
import { useMountedResource } from '../mounted-resource.js';
import { ContactBotTags, useContactBlock } from './external-contact-block.js';
import {
  CONTACT_BOT_STATUS,
  CONTACT_FILTERS,
  contactName,
  leadingStatus,
  platformName,
  reachText,
} from './external-contact-model.js';
import type { BotEntry } from './external-roles-section.js';
import { DetailColumn, EmptyDetail, ListColumn, PanelGap } from './frame.js';
import { NextStep } from './next-step.js';
import { matchesPerson, type PersonFocus } from './pairing-request-model.js';

const styles = stylex.create({
  contents: { display: 'contents' },
  controls: { display: 'inline-flex', flexWrap: 'wrap', gap: space.x2 },
  more: { display: 'flex', justifyContent: 'center', paddingBlock: space.x2 },
});

const SEARCH_DELAY_MS = 250;

export function ExternalContactsSection({
  call,
  t,
  focus,
  onOpenRequest,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
  focus?: PersonFocus | undefined;
  onOpenRequest?: ((focus: PersonFocus) => void) | undefined;
}): ReactElement {
  const [contacts, setContacts] = useState<readonly ExternalContact[]>([]);
  const [total, setTotal] = useState(0);
  const [nextCursor, setNextCursor] = useState<string>();
  const [loadingMore, setLoadingMore] = useState(false);
  const generation = useRef(0);
  const [bots, setBots] = useState<readonly BotEntry[]>([]);
  const [roles, setRoles] = useState<ReadonlyMap<string, string>>(new Map());
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<string>();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<ExternalContactStatusFilter>('all');
  const [botSlugs, setBotSlugs] = useState<readonly string[]>([]);

  const needle = query.trim();
  const load = async (
    signal: AbortSignal | undefined,
    cursor?: string,
  ): Promise<readonly ExternalContact[]> => {
    const run = cursor === undefined ? ++generation.current : generation.current;
    const page = await readExternalContacts(bridgeHost(call, signal), {
      botSlugs: [...botSlugs],
      status,
      limit: EXTERNAL_CONTACT_PAGE,
      ...(needle === '' ? {} : { search: needle }),
      ...(cursor === undefined ? {} : { cursor }),
    });
    if (signal?.aborted === true || run !== generation.current) return page.contacts;
    setContacts((previous) =>
      cursor === undefined ? page.contacts : [...previous, ...page.contacts],
    );
    setTotal(page.total);
    setNextCursor(page.nextCursor);
    return page.contacts;
  };

  const focusContact = async (
    loaded: readonly ExternalContact[],
    signal: AbortSignal,
  ): Promise<void> => {
    if (focus === undefined || selected !== undefined) return;
    const matches = (item: ExternalContact) =>
      matchesPerson(
        focus,
        item.actorId,
        item.bots.map((bot) => bot.slug),
      );
    let match = loaded.find(matches);
    if (match === undefined) {
      const found = await readExternalContacts(bridgeHost(call, signal), {
        botSlugs: [focus.botSlug],
        search: focus.actorId,
        limit: 20,
      });
      match = found.contacts.find(matches);
      if (match === undefined || signal.aborted) return;
      const extra = match;
      setContacts((previous) =>
        previous.some((item) => item.id === extra.id) ? previous : [extra, ...previous],
      );
    }
    setSelected(match.id);
  };

  const loadMore = (): void => {
    if (nextCursor === undefined || loadingMore) return;
    setLoadingMore(true);
    void load(undefined, nextCursor)
      .catch(() => setFailed(true))
      .finally(() => setLoadingMore(false));
  };

  const mount = useMountedResource<HTMLDivElement>(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const host = bridgeHost(call, signal);
    void Promise.all([listBots(host), readExternalRoles(host).catch(() => [])])
      .then(([botList, roleList]) => {
        if (signal.aborted) return;
        setBots(
          botList.map((bot) => ({
            slug: bot.slug,
            name: bot.tob?.defaultName === true ? t('tob.defaultName') : bot.displayName,
          })),
        );
        setRoles(new Map(roleList.map((role) => [role.id, role.name])));
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [call, t]);

  const list = useMountedResource<HTMLDivElement>(() => {
    const controller = new AbortController();
    const start = (): void =>
      void load(controller.signal)
        .then((loaded) => {
          if (controller.signal.aborted) return;
          setFailed(false);
          setReady(true);
          return focusContact(loaded, controller.signal);
        })
        .catch(() => {
          if (!controller.signal.aborted) setFailed(true);
        });
    const timer = needle === '' ? undefined : setTimeout(start, SEARCH_DELAY_MS);
    if (timer === undefined) start();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [call, status, botSlugs.join('\u0000'), needle, attempt]);

  const names = new Map(bots.map((bot) => [bot.slug, bot.name]));
  const botName = (slug: string): string => names.get(slug) ?? slug;
  const roleName = (id: string): string => roles.get(id) ?? id;
  const block = useContactBlock({
    call,
    t,
    botName,
    onChanged: () => setAttempt((value) => value + 1),
  });

  const filtered = status !== 'all' || botSlugs.length > 0 || needle !== '';
  const contact = contacts.find((item) => item.id === selected) ?? contacts[0];
  const retry = (): void => {
    setFailed(false);
    setAttempt((value) => value + 1);
  };

  return (
    <div ref={mount} {...stylex.props(styles.contents)} data-panel-columns="">
      <div ref={list} {...stylex.props(styles.contents)} data-external-contacts="">
        <ListColumn<ExternalContactStatusFilter>
          title={t('team.externalContacts.title')}
          count={ready ? total : undefined}
          search={{ label: t('team.externalContacts.search'), value: query, onChange: setQuery }}
          tools={
            <MultiCombobox
              label={t('team.externalContacts.bots')}
              placeholder={t('team.externalContacts.allBots')}
              options={bots.map((bot) => ({ value: bot.slug, label: bot.name }))}
              value={botSlugs}
              onChange={setBotSlugs}
              removeLabel={(name) => t('team.externalContacts.removeBot', { name })}
              emptyLabel={t('team.externalContacts.noBotMatch')}
              data={{ 'data-external-contacts-bots': '' }}
            />
          }
          filter={{
            label: t('team.externalContacts.status'),
            value: status,
            onChange: setStatus,
            options: CONTACT_FILTERS.map((value) => ({
              value,
              label: t(`team.externalContacts.status.${value}`),
            })),
          }}
          status={
            failed ? (
              <Note tone="danger">
                {t('team.error.load')}
                <Button size="sm" variant="outline" data-external-contacts-retry="" onClick={retry}>
                  {t('team.workbench.retry')}
                </Button>
              </Note>
            ) : !ready ? (
              <PanelEmptyState icon="user">{t('team.workbench.loading')}</PanelEmptyState>
            ) : contacts.length === 0 ? (
              <PanelEmptyState icon="user">
                {filtered ? t('team.workbench.noMatch') : t('team.externalContacts.empty')}
              </PanelEmptyState>
            ) : undefined
          }
        >
          {contacts.map((item) => {
            const lead = leadingStatus(item);
            return (
              <li key={item.id}>
                <NavItem
                  icon={<Icon name="user" />}
                  label={
                    <>
                      {contactName(item)}{' '}
                      {lead === undefined ? null : (
                        <Tag tone={CONTACT_BOT_STATUS[lead].tone}>
                          {t(CONTACT_BOT_STATUS[lead].label)}
                        </Tag>
                      )}
                    </>
                  }
                  description={[
                    platformName(t, item),
                    ...item.bots.map((bot) => botName(bot.slug)),
                  ].join(' · ')}
                  multiline
                  current={item.id === contact?.id}
                  data={{ 'data-external-contact': item.id }}
                  onSelect={() => setSelected(item.id)}
                />
              </li>
            );
          })}
          {nextCursor === undefined ? null : (
            <li {...stylex.props(styles.more)}>
              <Button
                size="sm"
                variant="outline"
                disabled={loadingMore}
                data-external-contacts-more=""
                onClick={loadMore}
              >
                {t('team.externalContacts.more', { count: total - contacts.length })}
              </Button>
            </li>
          )}
        </ListColumn>
      </div>
      <PanelGap />
      {contact === undefined ? (
        <EmptyDetail
          icon="user"
          action={
            ready && contacts.length === 0 && !filtered ? (
              <NextStep t={t} step="team.overview.next.connectIm" to="imConnections" />
            ) : undefined
          }
        >
          {ready && contacts.length === 0
            ? t('team.externalContacts.empty')
            : t('team.externalContacts.pick')}
        </EmptyDetail>
      ) : (
        <DetailColumn
          icon={<Icon name="user" />}
          title={contactName(contact)}
          meta={
            <>
              <Tag tone="quiet">{platformName(t, contact)}</Tag>
              {contact.workspaceId === null ? null : (
                <Tag tone="quiet">
                  {t('team.externalContacts.workspace', { id: contact.workspaceId })}
                </Tag>
              )}
            </>
          }
          data={{ 'data-external-contact-detail': contact.id }}
        >
          {block.error === undefined ? null : <Note tone="danger">{block.error}</Note>}
          {contact.bots.some((bot) => bot.hasLegacyBlock) ? (
            <Note tone="warning">{t('team.externalContacts.legacyHint')}</Note>
          ) : null}
          <SettingsSection
            title={t('team.externalContacts.perBot')}
            description={reachText(t, contact)}
          >
            {contact.bots.map((bot) => (
              <SettingsRow
                key={bot.slug}
                icon={<Icon name="bot" />}
                title={botName(bot.slug)}
                description={
                  bot.roleIds.length === 0
                    ? t('team.externalContacts.noRoles')
                    : t('team.externalContacts.roles', {
                        roles: bot.roleIds.map(roleName).join(', '),
                      })
                }
                control={
                  bot.status === 'requested' && onOpenRequest !== undefined ? (
                    <span {...stylex.props(styles.controls)}>
                      <Button
                        size="sm"
                        variant="outline"
                        data-external-contact-request={bot.slug}
                        onClick={() =>
                          onOpenRequest({ actorId: contact.actorId, botSlug: bot.slug })
                        }
                      >
                        {t('team.requests.openRequest')}
                      </Button>
                      {block.control(contact, bot)}
                    </span>
                  ) : (
                    block.control(contact, bot)
                  )
                }
                data={{ 'data-external-contact-bot': bot.slug }}
              >
                <ContactBotTags t={t} bot={bot} />
              </SettingsRow>
            ))}
          </SettingsSection>
          <SettingsSection title={t('team.externalContacts.access')}>
            {contact.accessibleBotSlugs.length === 0 ? (
              <SettingsRow title={t('team.externalContacts.noAccess')} />
            ) : (
              contact.accessibleBotSlugs.map((slug) => (
                <SettingsRow
                  key={slug}
                  icon={<Icon name="bot" />}
                  title={botName(slug)}
                  data={{ 'data-external-contact-access': slug }}
                />
              ))
            )}
          </SettingsSection>
        </DetailColumn>
      )}
      {block.dialog}
    </div>
  );
}

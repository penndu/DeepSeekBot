import { useState, type ReactElement } from 'react';
import * as stylex from '@stylexjs/stylex';

import { listBots } from '@botharness/host-client/bots';
import { readExternalContacts } from '@botharness/host-client/external-contacts';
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
});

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
  const [bots, setBots] = useState<readonly BotEntry[]>([]);
  const [roles, setRoles] = useState<ReadonlyMap<string, string>>(new Map());
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<string>();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<ExternalContactStatusFilter>('all');
  const [botSlugs, setBotSlugs] = useState<readonly string[]>([]);

  const load = async (signal?: AbortSignal): Promise<readonly ExternalContact[]> => {
    const host = bridgeHost(call, signal);
    const result = await readExternalContacts(host, { botSlugs: [...botSlugs], status });
    if (signal?.aborted !== true) setContacts(result.contacts);
    return result.contacts;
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
    void load(controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return;
        setFailed(false);
        setReady(true);
        if (focus === undefined || selected !== undefined) return;
        const match = loaded.find((item) =>
          matchesPerson(
            focus,
            item.actorId,
            item.bots.map((bot) => bot.slug),
          ),
        );
        if (match !== undefined) setSelected(match.id);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [call, status, botSlugs.join('\u0000'), attempt]);

  const names = new Map(bots.map((bot) => [bot.slug, bot.name]));
  const botName = (slug: string): string => names.get(slug) ?? slug;
  const roleName = (id: string): string => roles.get(id) ?? id;
  const block = useContactBlock({
    call,
    t,
    botName,
    onChanged: async () => {
      await load();
    },
  });

  const needle = query.trim().toLocaleLowerCase();
  const shown = contacts.filter(
    (item) =>
      needle === '' ||
      contactName(item).toLocaleLowerCase().includes(needle) ||
      item.actorId.toLocaleLowerCase().includes(needle),
  );
  const contact = shown.find((item) => item.id === selected) ?? shown[0];
  const retry = (): void => {
    setFailed(false);
    setAttempt((value) => value + 1);
  };

  return (
    <div ref={mount} {...stylex.props(styles.contents)} data-panel-columns="">
      <div ref={list} {...stylex.props(styles.contents)} data-external-contacts="">
        <ListColumn<ExternalContactStatusFilter>
          title={t('team.externalContacts.title')}
          count={ready ? contacts.length : undefined}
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
                {status === 'all' && botSlugs.length === 0
                  ? t('team.externalContacts.empty')
                  : t('team.workbench.noMatch')}
              </PanelEmptyState>
            ) : shown.length === 0 ? (
              <Note>{t('team.workbench.noMatch')}</Note>
            ) : undefined
          }
        >
          {shown.map((item) => {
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
        </ListColumn>
      </div>
      <PanelGap />
      {contact === undefined ? (
        <EmptyDetail
          icon="user"
          action={
            ready && contacts.length === 0 && status === 'all' && botSlugs.length === 0 ? (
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

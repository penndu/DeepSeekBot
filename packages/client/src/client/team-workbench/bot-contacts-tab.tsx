import { Fragment, useState, type ReactElement, type ReactNode } from 'react';

import { readAllExternalContacts } from '@botharness/host-client/external-contacts';
import type {
  ExternalContact,
  ExternalContactBot,
  ExternalContactStatusFilter,
} from '@botharness/host-protocol/external-contacts';
import { bridgeHost, type BridgeCall } from '../bridge.js';
import { Button } from '../ds/button.js';
import { PanelEmptyState } from '../ds/empty-state.js';
import { NextStep } from './next-step.js';
import { Icon } from '../ds/icon.js';
import { Note } from '../ds/note.js';
import { SettingsRow, SettingsSection } from '../ds/settings-row.js';
import type { BotHarnessTranslate } from '../locale.js';
import { useMountedResource } from '../mounted-resource.js';
import { ContactBotTags, useContactBlock } from './external-contact-block.js';
import { contactName, platformName } from './external-contact-model.js';

export function BotContactsTab({
  call,
  t,
  slug,
  botName,
  status,
  revision = 0,
  detail,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
  slug: string;
  botName: string;
  status?: ExternalContactStatusFilter | undefined;
  revision?: number | undefined;
  detail?: ((contact: ExternalContact, bot: ExternalContactBot) => ReactNode) | undefined;
}): ReactElement {
  const [contacts, setContacts] = useState<readonly ExternalContact[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const load = async (signal?: AbortSignal): Promise<void> => {
    const contacts = await readAllExternalContacts(bridgeHost(call, signal), {
      botSlugs: [slug],
      ...(status === undefined ? {} : { status }),
    });
    if (signal?.aborted !== true) setContacts(contacts);
  };

  const mount = useMountedResource<HTMLDivElement>(() => {
    const controller = new AbortController();
    void load(controller.signal)
      .then(() => {
        if (!controller.signal.aborted) setFailed(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [call, slug, status, revision, attempt]);

  const block = useContactBlock({
    call,
    t,
    botName: () => botName,
    onChanged: () => setAttempt((value) => value + 1),
  });
  const rows = (contacts ?? []).flatMap((contact) => {
    const bot = contact.bots.find((item) => item.slug === slug);
    return bot === undefined ? [] : [{ contact, bot }];
  });

  return (
    <div ref={mount} data-team-bot-contacts={slug}>
      {failed ? (
        <Note tone="danger">
          {t('team.error.load')}
          <Button size="sm" variant="outline" onClick={() => setAttempt((value) => value + 1)}>
            {t('team.workbench.retry')}
          </Button>
        </Note>
      ) : contacts === undefined ? (
        <PanelEmptyState icon="user">{t('team.workbench.loading')}</PanelEmptyState>
      ) : rows.length === 0 ? (
        <>
          <PanelEmptyState icon="user">
            {t(
              status === undefined || status === 'all'
                ? 'team.externalContacts.botEmpty'
                : 'team.workbench.noMatch',
            )}
          </PanelEmptyState>
          {status === undefined || status === 'all' ? (
            <NextStep t={t} step="team.overview.next.connectIm" to="imConnections" />
          ) : null}
        </>
      ) : (
        <>
          {block.error === undefined ? null : <Note tone="danger">{block.error}</Note>}
          {rows.some(({ bot }) => bot.hasLegacyBlock) ? (
            <Note tone="warning">{t('team.externalContacts.legacyListHint')}</Note>
          ) : null}
          <SettingsSection
            title={t('team.externalContacts.title')}
            description={t('team.externalContacts.reach.summary')}
            info={{
              label: t('team.externalContacts.title'),
              text: t('team.externalContacts.reach.info'),
            }}
          >
            {rows.map(({ contact, bot }) => (
              <Fragment key={contact.id}>
                <SettingsRow
                  icon={<Icon name="user" />}
                  title={contactName(contact)}
                  description={platformName(t, contact)}
                  control={block.control(contact, bot)}
                  data={{ 'data-external-contact': contact.id }}
                >
                  <ContactBotTags t={t} bot={bot} />
                </SettingsRow>
                {detail?.(contact, bot)}
              </Fragment>
            ))}
          </SettingsSection>
        </>
      )}
      {block.dialog}
    </div>
  );
}

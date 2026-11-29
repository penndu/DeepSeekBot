import { useState, type ReactElement, type ReactNode } from 'react';
import * as stylex from '@stylexjs/stylex';

import type {
  ExternalContact,
  ExternalContactBot,
} from '@botharness/host-protocol/external-contacts';
import { setExternalContactBlock } from '@botharness/host-client/external-contacts';
import { bridgeHost, type BridgeCall } from '../bridge.js';
import { Button } from '../ds/button.js';
import { ConfirmDialog } from '../ds/form-dialog.js';
import { Tag } from '../ds/tag.js';
import { space } from '../ds/tobs.stylex.js';
import type { BotHarnessTranslate } from '../locale.js';
import {
  CONTACT_BOT_STATUS,
  blocksCrossApp,
  contactErrorText,
  contactName,
  platformName,
} from './external-contact-model.js';

const styles = stylex.create({
  tags: { display: 'flex', flexWrap: 'wrap', gap: space.x2, paddingBlockStart: space.x2 },
});

interface Pending {
  readonly contact: ExternalContact;
  readonly slug: string;
}

export interface ContactBlockControl {
  readonly busy: boolean;
  readonly error: string | undefined;
  readonly dialog: ReactNode;
  control(contact: ExternalContact, bot: ExternalContactBot): ReactElement;
}

export function useContactBlock({
  call,
  t,
  botName,
  onChanged,
}: {
  call: BridgeCall;
  t: BotHarnessTranslate;
  botName(slug: string): string;
  onChanged(): Promise<void>;
}): ContactBlockControl {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState<Pending>();
  const [dialogError, setDialogError] = useState<string>();

  const change = async (
    contact: ExternalContact,
    slug: string,
    blocked: boolean,
  ): Promise<boolean> => {
    setBusy(true);
    setError(undefined);
    setDialogError(undefined);
    try {
      await setExternalContactBlock(bridgeHost(call), { slug, contactId: contact.id, blocked });
      await onChanged();
      return true;
    } catch (failure) {
      const text = contactErrorText(t, failure);
      if (blocked) setDialogError(text);
      else setError(text);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const control = (contact: ExternalContact, bot: ExternalContactBot): ReactElement =>
    bot.personBlocked ? (
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        data-external-contact-unblock={bot.slug}
        onClick={() => void change(contact, bot.slug, false)}
      >
        {t('team.externalContacts.unblock')}
      </Button>
    ) : (
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        data-external-contact-block={bot.slug}
        onClick={() => {
          setDialogError(undefined);
          setPending({ contact, slug: bot.slug });
        }}
      >
        {t('team.externalContacts.block')}
      </Button>
    );

  const dialog =
    pending === undefined ? null : (
      <ConfirmDialog
        title={t('team.externalContacts.blockTitle', {
          name: contactName(pending.contact),
          bot: botName(pending.slug),
        })}
        description={t(
          blocksCrossApp(pending.contact)
            ? 'team.externalContacts.blockBody.crossApp'
            : 'team.externalContacts.blockBody.app',
          { bot: botName(pending.slug), platform: platformName(t, pending.contact) },
        )}
        labels={{ close: t('common.close'), cancel: t('common.cancel') }}
        confirmLabel={t('team.externalContacts.block')}
        busy={busy}
        error={dialogError}
        onCancel={() => {
          if (!busy) setPending(undefined);
        }}
        onConfirm={() =>
          void change(pending.contact, pending.slug, true).then((done) => {
            if (done) setPending(undefined);
          })
        }
      />
    );

  return { busy, error, dialog, control };
}

export function ContactBotTags({
  t,
  bot,
}: {
  t: BotHarnessTranslate;
  bot: ExternalContactBot;
}): ReactElement {
  const look = CONTACT_BOT_STATUS[bot.status];
  return (
    <span {...stylex.props(styles.tags)}>
      <Tag tone={look.tone} data-external-contact-status={bot.status}>
        {t(look.label)}
      </Tag>
      {bot.hasLegacyBlock ? (
        <Tag tone="warning" data-external-contact-legacy="">
          {t('team.externalContacts.legacy')}
        </Tag>
      ) : null}
      <Tag tone="quiet">
        {t(bot.canSpeak ? 'team.externalContacts.canSpeak' : 'team.externalContacts.cannotSpeak')}
      </Tag>
    </span>
  );
}

import * as stylex from '@stylexjs/stylex';
import type { ReactElement } from 'react';
import { svgImage } from '@botharness/host-client/shared/connector-logos';
import type { ImConnectPlatform } from '@botharness/host-client/shared/im-connect';
import { imPlatformSvg } from '@botharness/host-client/shared/im-platform-icons';

import { PersonaBotAvatar } from './avatar.js';
import { externalPlatformLabel } from './bridge-source-label.js';
import { BrandLogo } from './ds/brand-logo.js';
import { Button } from './ds/button.js';
import { hooked } from './ds/hooked.js';
import { Icon } from './ds/icon.js';
import { requestCardStyles as styles } from './ds/request-card.js';
import { ink, space } from './ds/tobs.stylex.js';
import type { BotHarnessTranslate } from './locale.js';
import type { BotSummary } from './store.js';

const MARK = 40;

const local = stylex.create({
  subject: { justifyItems: 'center', textAlign: 'center' },
  pair: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.x4,
    color: ink.tertiary,
  },
  title: { margin: 0, width: '100%' },
  toggle: { width: '100%', textAlign: 'center' },
});

export type RequestBot = Pick<
  BotSummary,
  'slug' | 'displayName' | 'avatar' | 'appearance' | 'avatarSeed'
>;

export function ImConnectSubject({
  platform,
  bot,
  open,
  detailsId,
  onToggle,
  t,
}: {
  platform: ImConnectPlatform;
  bot: RequestBot | undefined;
  open: boolean;
  detailsId: string;
  onToggle(): void;
  t: BotHarnessTranslate;
}): ReactElement {
  const svg = imPlatformSvg(platform);
  const name = externalPlatformLabel(platform, t);
  return (
    <div {...hooked('bh-im-connect-subject', styles.group, local.subject)}>
      <span aria-hidden="true" {...stylex.props(local.pair)}>
        {bot === undefined ? (
          <BrandLogo src={undefined} size={MARK} fallbackIcon="bot" />
        ) : (
          <PersonaBotAvatar
            personaBotId={bot.slug}
            name={bot.displayName}
            src={bot.avatar}
            appearance={bot.appearance}
            avatarSeed={bot.avatarSeed}
            size={MARK}
            indicator={false}
            nativeTitle={false}
            still
            t={t}
          />
        )}
        <Icon name="link" large />
        <BrandLogo
          src={svg === undefined ? undefined : svgImage(svg)}
          size={MARK}
          fallbackIcon="messages-square"
        />
      </span>
      <h4 {...stylex.props(local.title)}>
        <Button
          type="button"
          className="bh-request-summary"
          xstyle={[styles.summary, local.toggle]}
          aria-expanded={open}
          aria-controls={open ? detailsId : undefined}
          title={t(open ? 'approval.hideDetails' : 'approval.showDetails')}
          onClick={onToggle}
        >
          <span {...hooked('bh-tool-approval-sentence', styles.prompt)}>
            {bot === undefined
              ? t('appSetup.requestPlatform', { platform: name })
              : t('appSetup.join', { bot: bot.displayName, platform: name })}
          </span>
        </Button>
      </h4>
      <span {...hooked('bh-im-connect-effect', styles.caption)}>
        {bot === undefined
          ? t('appSetup.joinEffectUnnamed', { platform: name })
          : t('appSetup.joinEffect', { bot: bot.displayName, platform: name })}
      </span>
    </div>
  );
}

import * as stylex from '@stylexjs/stylex';
import { useState, type ReactElement, type ReactNode } from 'react';
import type {
  ExternalMarketplaceSkill,
  MarketplaceSkillAddResult,
} from '@botharness/host-protocol/marketplace-skill';

import type { BridgeActions } from './actions.js';
import { ConnectAppDialog, type PickedApp } from './app-connections-catalog.js';
import { Button } from './ds/button.js';
import { Callout } from './ds/callout.js';
import { CatalogCard } from './ds/catalog-grid.js';
import { Note } from './ds/note.js';
import { Tag } from './ds/tag.js';
import { space } from './ds/tokens.stylex.js';
import type { ConnectorsView } from './features/connectors/bridge.js';
import type { BotHarnessTranslate } from './locale.js';
import { installsLabel, SkillLogo } from './market-skills.js';
import { useMountedResource } from './mounted-resource.js';

const styles = stylex.create({
  stack: { display: 'flex', flexDirection: 'column', gap: space.x2, minWidth: 0 },
  actions: { display: 'flex', flexWrap: 'wrap', gap: space.x2 },
  meta: { display: 'inline-flex', alignItems: 'center', gap: space.x2, minWidth: 0 },
  notice: { display: 'flex', alignItems: 'center', gap: space.x2, minWidth: 0 },
  grow: { flexGrow: 1, minWidth: 0 },
});

const SKILL_LINK =
  /^https:\/\/(?:github\.com\/[\w.-]+\/[\w.-]+\/tree\/[^?#\s]+|(?:www\.)?skills\.sh\/[\w.-]+\/[\w.-]+\/[\w.-]+\/?)$/u;

export function isSkillLink(text: string): boolean {
  return SKILL_LINK.test(text.trim());
}

export function ExternalSkillCard({
  skill,
  t,
  onOpen,
}: {
  skill: ExternalMarketplaceSkill;
  t: BotHarnessTranslate;
  onOpen: () => void;
}): ReactElement {
  return (
    <CatalogCard
      title={skill.name}
      subtitle={t('market.skills.external.subtitle', { repo: skill.source })}
      meta={
        <span {...stylex.props(styles.meta)}>
          {skill.addable ? null : (
            <Tag tone="outline">{t('market.skills.external.notAddable')}</Tag>
          )}
          <span>{installsLabel(skill.installs, t)}</span>
        </span>
      }
      leading={<SkillLogo />}
      data={{
        'data-market-external-skill': skill.id,
        'data-market-external-addable': String(skill.addable),
      }}
      onClick={
        skill.addable ? onOpen : () => window.open(skill.url, '_blank', 'noopener,noreferrer')
      }
    />
  );
}

export type SkillConnectActions = Pick<
  BridgeActions,
  | 'connectors'
  | 'connectorConnect'
  | 'connectorSearch'
  | 'connectorLogos'
  | 'connectorMcpSearch'
  | 'connectorMcpAdd'
  | 'connectorKeySet'
  | 'connectorKeyClear'
  | 'connectorGoogleSetup'
  | 'connectorGoogleAdd'
  | 'connectorGoogleLogin'
>;

export function SkillConnectionsPrompt({
  missing,
  botName,
  t,
  onConnect,
}: {
  missing: NonNullable<MarketplaceSkillAddResult['missingConnections']>;
  botName: (target: string) => string;
  t: BotHarnessTranslate;
  onConnect?: ((service: string) => void) | undefined;
}): ReactElement {
  const services = [...new Set(missing.flatMap((entry) => entry.services))];
  return (
    <Callout title={t('market.skills.connections.title')} role="note">
      <div {...stylex.props(styles.stack)} data-market-skill-connections="">
        {missing.map((entry) => (
          <span key={entry.target}>
            {t('market.skills.connections.body', {
              bot: botName(entry.target),
              services: entry.services.join(', '),
            })}
          </span>
        ))}
        {onConnect === undefined ? (
          <span>{t('market.skills.connections.where')}</span>
        ) : (
          <div {...stylex.props(styles.actions)}>
            {services.map((service) => (
              <Button
                key={service}
                size="sm"
                variant="outline"
                type="button"
                data-market-skill-connect={service}
                onClick={() => onConnect(service)}
              >
                {t('market.skills.connections.connect', { service })}
              </Button>
            ))}
          </div>
        )}
      </div>
    </Callout>
  );
}

export function ConnectSkillApp({
  actions,
  service,
  t,
  onClose,
}: {
  actions: SkillConnectActions;
  service: string;
  t: BotHarnessTranslate;
  onClose: () => void;
}): ReactElement {
  const [view, setView] = useState<ConnectorsView>();
  const [failed, setFailed] = useState(false);
  const [signIn, setSignIn] = useState<string>();
  const mount = useMountedResource<HTMLDivElement>(() => {
    let live = true;
    void (actions.connectors?.() ?? Promise.reject(new Error('unavailable'))).then(
      (loaded) => {
        if (live) setView(loaded);
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [actions]);
  const app: PickedApp = {
    service,
    name: view?.catalog.find((entry) => entry.service === service)?.name ?? service,
  };
  const dismissible = (children: ReactNode) => (
    <div {...stylex.props(styles.notice)} data-market-skill-connect-note="">
      <div {...stylex.props(styles.grow)}>
        <Note inset>{children}</Note>
      </div>
      <Button size="sm" variant="ghost" type="button" onClick={onClose}>
        {t('common.close')}
      </Button>
    </div>
  );
  return (
    <div ref={mount}>
      {failed ? (
        dismissible(t('market.skills.connections.where'))
      ) : signIn !== undefined ? (
        dismissible(
          <>
            {t('connectors.market.opened')}{' '}
            <a href={signIn} target="_blank" rel="noopener noreferrer" onClick={onClose}>
              {t('connectors.accounts.signIn')}
            </a>
          </>,
        )
      ) : view === undefined ? null : (
        <ConnectAppDialog
          actions={actions}
          view={view}
          t={t}
          service={app}
          onClose={onClose}
          onView={setView}
          onLinked={(_accountId, url) => {
            if (url === undefined) onClose();
            else setSignIn(url);
          }}
        />
      )}
    </div>
  );
}

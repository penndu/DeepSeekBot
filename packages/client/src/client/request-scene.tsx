import * as stylex from '@stylexjs/stylex';
import { useMemo, type ReactElement } from 'react';
import { connectorRequestBotName } from '@botharness/host-client/shared/connector-request';
import { browserSiteView, type BrowserSiteView } from '@botharness/host-client/shared/browser-site';
import {
  skillInstallView,
  type SkillInstallView,
} from '@botharness/host-client/shared/skill-install';

import { PersonaBotAvatar } from './avatar.js';
import { BrandLogo } from './ds/brand-logo.js';
import { Button } from './ds/button.js';
import { Icon } from './ds/icon.js';
import { RequestDetail, RequestDetails, requestCardStyles as styles } from './ds/request-card.js';
import { Tag } from './ds/tag.js';
import { IsolatedCopy } from './isolated-copy.js';
import { accent, ink, layer, space, status, style, type } from './ds/tobs.stylex.js';
import type { BotHarnessTranslate } from './locale.js';
import type { ToolApprovalRequestCard } from './store.js';
import { useClientStore } from './use-client-store.js';

const SHOWN = 6;

const local = stylex.create({
  head: {
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0, 1fr)',
    columnGap: space.x4,
    alignItems: 'center',
  },
  text: { display: 'grid', minWidth: 0, overflowWrap: 'anywhere' },
  name: {
    margin: 0,
    color: ink.primary,
    fontSize: type.titleSize,
    lineHeight: type.titleLine,
    fontWeight: type.labelWeight,
  },
  bot: { display: 'inline-flex', alignItems: 'center', gap: space.x2, color: ink.primary },
  tags: { display: 'flex', flexWrap: 'wrap', gap: space.x2 },
  findings: { margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: space.x1 },
  warning: { color: status.warningInk },
  address: {
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0, 1fr)',
    columnGap: space.x3,
    alignItems: 'start',
    paddingBlock: space.x3,
    paddingInline: space.x4,
    borderRadius: style.radiusContainer,
    backgroundColor: layer.well,
    color: ink.secondary,
  },
  url: {
    fontSize: type.bodySize,
    lineHeight: type.bodyLine,
    overflowWrap: 'anywhere',
    unicodeBidi: 'isolate',
    direction: 'ltr',
  },
  host: { color: ink.primary },
  strong: { color: ink.primary, fontWeight: type.headingWeight },
  more: {
    justifySelf: 'start',
    minHeight: style.controlHeight,
    color: accent.ink,
    fontWeight: type.labelWeight,
  },
});

export type RequestScene =
  | { kind: 'skill'; view: SkillInstallView }
  | { kind: 'browser'; view: BrowserSiteView };

export function requestScene(
  request: Pick<ToolApprovalRequestCard, 'toolName' | 'input' | 'browserApproval'>,
): RequestScene | undefined {
  const skill = skillInstallView(request.toolName, request.input);
  if (skill !== undefined) return { kind: 'skill', view: skill };
  const browser = browserSiteView(request.toolName, request.browserApproval);
  return browser === undefined ? undefined : { kind: 'browser', view: browser };
}

export function useRequestScene(
  request: Pick<ToolApprovalRequestCard, 'toolName' | 'input' | 'browserApproval'>,
): RequestScene | undefined {
  const { toolName, input, browserApproval } = request;
  return useMemo(
    () => requestScene({ toolName, input, ...(browserApproval && { browserApproval }) }),
    [toolName, input, browserApproval],
  );
}

export function requestSceneSentence(
  scene: RequestScene,
  t: BotHarnessTranslate,
): string | undefined {
  if (scene.kind === 'skill') return t('approval.skill.install');
  if (scene.view.open === undefined) return undefined;
  return t(scene.view.open === 'tab' ? 'approval.browser.newTab' : 'approval.browser.open');
}

function Names({ names, t }: { names: readonly string[]; t: BotHarnessTranslate }): ReactElement {
  const more = names.length - SHOWN;
  return (
    <span {...stylex.props(local.tags)}>
      {names.slice(0, SHOWN).map((name, index) => (
        <Tag key={index} wrap>
          <bdi>{name}</bdi>
        </Tag>
      ))}
      {more > 0 ? (
        <span {...stylex.props(styles.caption)}>
          {t('approval.skill.more', { count: String(more) })}
        </span>
      ) : null}
    </span>
  );
}

function SkillTarget({
  target,
  t,
}: {
  target: SkillInstallView['target'];
  t: BotHarnessTranslate;
}): ReactElement {
  const slug = target.kind === 'bot' ? target.slug : undefined;
  const bot = useClientStore((state) => state.bots.find((entry) => entry.slug === slug));
  if (slug === undefined) return <>{t('approval.skill.all')}</>;
  const name = connectorRequestBotName(bot?.displayName) ?? slug;
  return (
    <span {...stylex.props(local.bot)}>
      {bot === undefined ? null : (
        <span aria-hidden="true">
          <PersonaBotAvatar
            t={t}
            personaBotId={bot.slug}
            name={bot.displayName}
            label={name}
            src={bot.avatar}
            appearance={bot.appearance}
            avatarSeed={bot.avatarSeed}
            size={20}
            indicator={false}
            nativeTitle={false}
            still
          />
        </span>
      )}
      <bdi>{name}</bdi>
    </span>
  );
}

function SkillScene({
  view,
  onShowCall,
  t,
}: {
  view: SkillInstallView;
  onShowCall: () => void;
  t: BotHarnessTranslate;
}): ReactElement {
  const { conflict, files, findings, other, scripts } = view;
  return (
    <section
      aria-label={t('approval.skill.category')}
      data-scene="skill"
      {...stylex.props(styles.group)}
    >
      <div {...stylex.props(local.head)}>
        <BrandLogo src={undefined} size={36} fallbackIcon="book-open" />
        <div {...stylex.props(local.text)}>
          <h4 {...stylex.props(local.name)}>
            <bdi>{view.name}</bdi>
          </h4>
          <bdi {...stylex.props(styles.caption)}>{view.source}</bdi>
        </div>
      </div>
      <RequestDetails>
        <RequestDetail label={t('approval.skill.for')}>
          <SkillTarget target={view.target} t={t} />
        </RequestDetail>
        <RequestDetail label={t('approval.skill.files', { count: String(files.length) })}>
          <Names names={files} t={t} />
        </RequestDetail>
        <RequestDetail label={t('approval.skill.scripts', { count: String(scripts.length) })}>
          {scripts.length === 0 ? t('approval.skill.noScripts') : <Names names={scripts} t={t} />}
        </RequestDetail>
        {findings.length === 0 ? null : (
          <RequestDetail label={t('approval.skill.flagged', { count: String(findings.length) })}>
            <ul {...stylex.props(local.findings)}>
              {findings.slice(0, SHOWN).map(({ kind, path, line }, index) => (
                <li key={index} data-skill-finding="" {...stylex.props(local.warning)}>
                  {t(`approval.skill.finding.${kind}`)} <bdi>{`${path}:${line}`}</bdi>
                </li>
              ))}
              {findings.length > SHOWN ? (
                <li>{t('approval.skill.more', { count: String(findings.length - SHOWN) })}</li>
              ) : null}
            </ul>
          </RequestDetail>
        )}
      </RequestDetails>
      {findings.length > 0 || view.verdict !== 'clean' ? null : (
        <span {...stylex.props(styles.caption)}>{t('approval.skill.unflagged')}</span>
      )}
      {conflict === undefined ? null : (
        <span
          role="note"
          {...stylex.props(styles.caption, conflict === 'replace' && local.warning)}
        >
          {t(`approval.skill.${conflict}`)}
        </span>
      )}
      {other.length === 0 ? null : (
        <span {...stylex.props(styles.caption)}>
          {t('approval.action.other')} <bdi>{other.join(', ')}</bdi>
        </span>
      )}
      <ViewCall onShowCall={onShowCall} t={t} />
    </section>
  );
}

function ViewCall({
  onShowCall,
  t,
}: {
  onShowCall: () => void;
  t: BotHarnessTranslate;
}): ReactElement {
  return (
    <Button type="button" variant="text" xstyle={local.more} onClick={onShowCall}>
      {t('approval.action.viewCall')}
    </Button>
  );
}

function BrowserScene({
  view,
  onShowCall,
  t,
}: {
  view: BrowserSiteView;
  onShowCall: () => void;
  t: BotHarnessTranslate;
}): ReactElement {
  const { address, profile } = view;
  return (
    <section
      aria-label={t('approval.category.browser')}
      data-scene="browser"
      {...stylex.props(styles.group)}
    >
      {address === undefined ? null : (
        <div
          role="group"
          aria-label={t('approval.browser.address')}
          data-scene-address=""
          {...stylex.props(local.address)}
        >
          <Icon name="globe" />
          <span {...stylex.props(local.url)}>
            {address.scheme}
            <span {...stylex.props(local.host)}>{address.before}</span>
            <strong {...stylex.props(local.strong)}>{address.strong}</strong>
            <span {...stylex.props(local.host)}>{address.after}</span>
            {address.rest}
          </span>
        </div>
      )}
      {address?.insecure === true ? (
        <span role="note" {...stylex.props(styles.caption, local.warning)}>
          {t('approval.browser.insecure')}
        </span>
      ) : null}
      {address?.credentials === true ? (
        <span role="note" {...stylex.props(styles.caption, local.warning)}>
          {t('approval.browser.credentials')}
        </span>
      ) : null}
      {address?.unicode === undefined ? null : (
        <span role="note" {...stylex.props(styles.caption, local.warning)}>
          <IsolatedCopy
            copy={(name) => t('approval.browser.unicode', { name })}
            values={[address.unicode]}
          />{' '}
          <Tag tone="warning">{t('approval.action.unusual')}</Tag>
        </span>
      )}
      {address?.cut === true ? (
        <span {...stylex.props(styles.caption)}>{t('approval.browser.cut')}</span>
      ) : null}
      <RequestDetails>
        <RequestDetail label={t('approval.browser.with')}>
          {t(`approval.browser.target.${view.target}`)}
          {profile === undefined ? null : (
            <>
              {' · '}
              <IsolatedCopy
                copy={(name) => t('approval.browser.profile', { name })}
                values={[profile]}
              />
            </>
          )}
        </RequestDetail>
      </RequestDetails>
      <span role="note" {...stylex.props(styles.caption)}>
        {t(`approval.browser.session.${view.session}`)}
      </span>
      <ViewCall onShowCall={onShowCall} t={t} />
    </section>
  );
}

export function RequestSceneSubject({
  scene,
  onShowCall,
  t,
}: {
  scene: RequestScene;
  onShowCall: () => void;
  t: BotHarnessTranslate;
}): ReactElement {
  return scene.kind === 'skill' ? (
    <SkillScene view={scene.view} onShowCall={onShowCall} t={t} />
  ) : (
    <BrowserScene view={scene.view} onShowCall={onShowCall} t={t} />
  );
}

import { useContext } from 'react';
import { Platform, View } from 'react-native';

import type { ApprovalContent } from '@botharness/host-client/requests';
import { browserSiteView, type BrowserSiteView } from '@botharness/host-client/shared/browser-site';
import {
  skillInstallView,
  type SkillInstallView,
} from '@botharness/host-client/shared/skill-install';
import { connectorRequestBotName } from '@botharness/host-client/shared/connector-request';

import { useDesignTheme } from '../design/theme';
import { radius, rowFill, space } from '../design/tokens';
import { InlineText, Text } from '../primitives/text';
import { BookIcon, GlobeIcon } from '../shell/icons';
import { useStrings, t as strings } from '../strings';
import { isolated, Labelled } from './connector-mail';
import { SceneHead } from './connector-scene';
import { MessageIdentities } from './message-identities';

const SHOWN = 6;
const MARK = 28;

export type RequestScene =
  | { kind: 'skill'; view: SkillInstallView }
  | { kind: 'browser'; view: BrowserSiteView };

export function requestScene(
  request: Pick<ApprovalContent, 'toolName' | 'input' | 'browserApproval'>,
): RequestScene | undefined {
  const skill = skillInstallView(request.toolName, request.input);
  if (skill !== undefined) return { kind: 'skill', view: skill };
  const browser = browserSiteView(request.toolName, request.browserApproval);
  return browser === undefined ? undefined : { kind: 'browser', view: browser };
}

export function requestSceneTitle(scene: RequestScene | undefined): string | undefined {
  if (scene === undefined) return undefined;
  if (scene.kind === 'skill') return strings.scene.install;
  return scene.view.open === undefined ? undefined : strings.scene.open[scene.view.open];
}

function Names({ names }: { names: readonly string[] }) {
  const t = useStrings();
  return (
    <>
      {names.slice(0, SHOWN).map((name, index) => (
        <Text key={index} selectable variant="meta">
          {isolated(name)}
        </Text>
      ))}
      {names.length > SHOWN ? (
        <Text variant="meta" tone="muted">
          {t.scene.more(names.length - SHOWN)}
        </Text>
      ) : null}
    </>
  );
}

function SkillScene({ view }: { view: SkillInstallView }) {
  const t = useStrings();
  const theme = useDesignTheme();
  const { bots } = useContext(MessageIdentities);
  const { conflict, files, findings, other, scripts, target } = view;
  const owner =
    target.kind === 'all'
      ? t.scene.allBots
      : isolated(
          connectorRequestBotName(bots.find(({ slug }) => slug === target.slug)?.displayName) ??
            target.slug,
        );
  return (
    <View testID="scene-skill" style={{ gap: space.x4 }}>
      <SceneHead
        mark={<BookIcon size={MARK * Math.min(theme.fontScale, 1.5)} color={theme.color.fg} />}
      >
        <Text testID="scene-skill-name" accessibilityRole="header" selectable variant="title">
          {isolated(view.name)}
        </Text>
        <Text selectable variant="meta" tone="muted">
          {isolated(view.source)}
        </Text>
      </SceneHead>
      <Labelled label={t.scene.skillFor}>
        <Text testID="scene-skill-for" variant="meta">
          {owner}
        </Text>
      </Labelled>
      <Labelled label={t.scene.files(files.length)}>
        <Names names={files} />
      </Labelled>
      <Labelled label={t.scene.scripts(scripts.length)}>
        {scripts.length === 0 ? (
          <Text variant="meta">{t.scene.noScripts}</Text>
        ) : (
          <Names names={scripts} />
        )}
      </Labelled>
      {findings.length === 0 ? null : (
        <Labelled label={t.scene.flagged(findings.length)}>
          {findings.slice(0, SHOWN).map(({ kind, path, line }, index) => (
            <Text key={index} testID="scene-skill-finding" variant="meta" tone="warning">
              {`${t.scene.finding[kind]} ${isolated(`${path}:${line}`)}`}
            </Text>
          ))}
          {findings.length > SHOWN ? (
            <Text variant="meta" tone="muted">
              {t.scene.more(findings.length - SHOWN)}
            </Text>
          ) : null}
        </Labelled>
      )}
      {findings.length > 0 || view.verdict !== 'clean' ? null : (
        <Text variant="meta" tone="muted">
          {t.scene.unflagged}
        </Text>
      )}
      {conflict === undefined ? null : (
        <Text variant="meta" tone={conflict === 'replace' ? 'warning' : 'muted'}>
          {t.scene.conflict[conflict]}
        </Text>
      )}
      {other.length === 0 ? null : (
        <Text variant="meta" tone="muted">
          {t.action.other(isolated(other.join(', ')))}
        </Text>
      )}
    </View>
  );
}

function BrowserScene({ view }: { view: BrowserSiteView }) {
  const t = useStrings();
  const theme = useDesignTheme();
  const { address, profile } = view;
  const ownPathLine = Platform.OS === 'android';
  return (
    <View testID="scene-browser" style={{ gap: space.x4 }}>
      {address === undefined ? null : (
        <View
          accessible
          accessibilityLabel={`${t.scene.address}: ${isolated(
            `${address.scheme}${address.before}${address.strong}${address.after}${address.rest}`,
          )}`}
          style={{
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: space.x3,
            borderRadius: radius.md,
            padding: space.x4,
            backgroundColor: theme.tone.canvas.fill,
          }}
        >
          <View>
            <GlobeIcon size={theme.type.body.line * theme.fontScale} color={theme.color.muted} />
          </View>
          <View style={rowFill}>
            <Text testID="scene-address" selectable variant="support" tone="muted">
              {`\u2066${address.scheme}`}
              <InlineText style={{ color: theme.color.fg }}>{address.before}</InlineText>
              <InlineText
                testID="scene-host"
                style={{ color: theme.color.fg, fontWeight: theme.weight.strong }}
              >
                {address.strong}
              </InlineText>
              <InlineText style={{ color: theme.color.fg }}>{address.after}</InlineText>
              {`${ownPathLine ? '' : address.rest}\u2069`}
            </Text>
            {ownPathLine && address.rest !== '' ? (
              <Text testID="scene-path" selectable variant="support" tone="muted">
                {isolated(address.rest)}
              </Text>
            ) : null}
          </View>
        </View>
      )}
      {address?.insecure === true ? (
        <Text variant="meta" tone="warning">
          {t.scene.insecure}
        </Text>
      ) : null}
      {address?.credentials === true ? (
        <Text variant="meta" tone="warning">
          {t.scene.credentials}
        </Text>
      ) : null}
      {address?.unicode === undefined ? null : (
        <Text variant="meta" tone="warning">
          {`${t.scene.unicode(isolated(address.unicode))} (${t.action.unusual})`}
        </Text>
      )}
      {address?.cut === true ? (
        <Text variant="meta" tone="muted">
          {t.scene.cut}
        </Text>
      ) : null}
      <Labelled label={t.scene.browser}>
        <Text variant="meta">
          {[
            t.scene.target[view.target],
            ...(profile === undefined ? [] : [isolated(t.scene.profile(profile))]),
          ].join(' · ')}
        </Text>
      </Labelled>
      <Text variant="meta" tone="muted">
        {t.scene.session[view.session]}
      </Text>
    </View>
  );
}

export function RequestSceneSubject({ scene }: { scene: RequestScene }) {
  return scene.kind === 'skill' ? (
    <SkillScene view={scene.view} />
  ) : (
    <BrowserScene view={scene.view} />
  );
}

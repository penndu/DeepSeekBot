import type { ReactNode } from 'react';
import { View } from 'react-native';

import {
  connectorRequestAccess,
  connectorRequestBotName,
  connectorRequestLogo,
  connectorRequestText,
  type ConnectorRequestView,
} from '@botharness/host-client/shared/connector-request';
import type { ImConnectPlatform } from '@botharness/host-client/shared/im-connect';
import {
  connectorCaveatText,
  connectorRequestOriginText,
  connectorSenderText,
} from '@botharness/host-protocol/connector-request-origin';
import type { ConnectorRequestOrigin } from '@botharness/host-protocol/wire';
import { useDesignTheme } from '../design/theme';
import { radius, space } from '../design/tokens';
import { Text } from '../primitives/text';
import { locale, useStrings } from '../strings';
import { CardEmbed } from './action-card';
import { AppMark, JoinedMarks, type RequestAsker } from './request-mark';

interface ConnectorContent {
  connectorRequest?: ConnectorRequestView | undefined;
  connectorRequestOrigin?: ConnectorRequestOrigin | undefined;
}

const isolated = (text: string) => `\u2068${text}\u2069`;

export function requestBotName(asker: RequestAsker | undefined): string | undefined {
  const name = connectorRequestBotName(asker?.name);
  return name === undefined ? undefined : isolated(name);
}

export function connectorRequestName(request: ConnectorRequestView): string {
  return isolated(connectorRequestText(request.name));
}

function Block({ children }: { children: ReactNode }) {
  return (
    <CardEmbed>
      <View style={{ gap: space.x4 }}>{children}</View>
    </CardEmbed>
  );
}

export function ConnectorAccountBlock({
  request,
  content,
}: {
  request: ConnectorRequestView;
  content: ConnectorContent;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const { account } = request;
  const holder = account?.holder === 'bot' ? t.connector.botOwn : t.connector.shared;
  const access = connectorRequestAccess(request);
  const write = access !== 'read';
  const asked = request.access === 'write' ? t.connector.write : t.connector.read;
  return (
    <Block>
      <View
        style={{
          flexDirection: theme.largeText ? 'column' : 'row',
          alignItems: theme.largeText ? 'flex-start' : 'center',
          gap: space.x4,
        }}
      >
        <AppMark service={connectorRequestLogo(content)} />
        {account?.label === '' ? null : (
          <View
            testID="connector-request-account"
            style={{ flexShrink: 1, minWidth: 0, gap: space.x1 }}
          >
            {account === undefined ? (
              <Text variant="meta" tone="muted">
                {t.connector.noAccount}
              </Text>
            ) : (
              <>
                <Text selectable strong>
                  {account.label}
                </Text>
                <Text selectable variant="meta" tone="muted">
                  {account.identity === undefined ? holder : `${account.identity} · ${holder}`}
                </Text>
              </>
            )}
          </View>
        )}
      </View>
      <View
        testID="connector-request-access"
        style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.x3 }}
      >
        <Text variant="meta" tone="muted">
          {t.connector.access}
        </Text>
        <View
          style={{
            borderRadius: radius.round,
            paddingHorizontal: space.x4,
            paddingVertical: space.x1,
            backgroundColor: write ? theme.tone.special.fill : theme.layer.well.fill,
          }}
        >
          <Text
            variant="meta"
            strong
            style={{ color: write ? theme.tone.special.ink : theme.color.fg }}
          >
            {access === undefined ? t.connector.signIn : asked}
          </Text>
        </View>
        <Text variant="meta" tone="muted" style={{ flexShrink: 1 }}>
          {access === undefined
            ? account === undefined
              ? t.connector.signInDetail(asked)
              : t.connector.signInKnown
            : write
              ? t.connector.writeDetail
              : t.connector.readDetail}
        </Text>
      </View>
    </Block>
  );
}

export function ConnectorReasonBlock({
  reason,
  asker,
}: {
  reason: string;
  asker: RequestAsker | undefined;
}) {
  const t = useStrings();
  if (reason === '') return null;
  return (
    <CardEmbed>
      <View style={{ gap: space.x1 }}>
        <Text variant="meta" tone="muted">
          {t.connector.reasonBy(requestBotName(asker))}
        </Text>
        <Text selectable testID="connector-request-reason">
          {connectorRequestText(reason)}
        </Text>
      </View>
    </CardEmbed>
  );
}

export function ConnectorSourceBlock({ content }: { content: ConnectorContent }) {
  useStrings();
  const theme = useDesignTheme();
  const origin = content.connectorRequestOrigin ?? { kind: 'unknown' as const };
  const sender = connectorSenderText(origin, locale);
  const lines = [
    ['connector-request-origin', connectorRequestOriginText(origin, locale)],
    ...(sender === undefined ? [] : [['connector-sender', sender]]),
    ['connector-caveat', connectorCaveatText(locale)],
  ] as const;
  return (
    <CardEmbed>
      <View
        testID="connector-request-source"
        style={{
          backgroundColor: theme.layer.well.fill,
          borderRadius: radius.md,
          paddingHorizontal: space.x4,
          paddingVertical: space.x3,
          gap: space.x2,
        }}
      >
        {lines.map(([id, text]) => (
          <Text key={id} testID={id} variant="meta" tone="muted">
            {text}
          </Text>
        ))}
      </View>
    </CardEmbed>
  );
}

export function ImConnectBlock({
  platform,
  asker,
}: {
  platform: ImConnectPlatform;
  asker: RequestAsker | undefined;
}) {
  const t = useStrings();
  return (
    <Block>
      <JoinedMarks platform={platform} avatar={asker?.avatar} />
      <Text testID="im-connect-effect" variant="meta" tone="muted" style={{ textAlign: 'center' }}>
        {t.chatPlatform.effect(requestBotName(asker), t.imApps.platform(platform))}
      </Text>
    </Block>
  );
}

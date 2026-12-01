import type { ReactNode } from 'react';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import type {
  ConnectorChatView,
  ConnectorEventView,
  ConnectorSceneView,
} from '@botharness/host-client/shared/connector-scene';
import { imPlatformIcon } from '@botharness/host-client/shared/im-platform-icons';

import { useDesignTheme } from '../design/theme';
import { mailSubject, radius, space } from '../design/tokens';
import { Text } from '../primitives/text';
import { CalendarIcon, MessageIcon } from '../shell/icons';
import { useStrings } from '../strings';
import { Fact, isolated, Message, Named, type MailFactRow } from './connector-mail';

const DAY = 56;
const MARK = 32;

const PLATFORMS: Readonly<Record<string, string>> = { slack: 'slack', discordbot: 'discord' };

function accountRow(account: NonNullable<ConnectorEventView['account']>): MailFactRow {
  return {
    key: 'account',
    values: [account.label, ...(account.identity === undefined ? [] : [account.identity])],
    omitted: 0,
    marked: [],
    hidden: false,
    unnamed: 0,
  };
}

function useRowLabel(): (key: string) => string {
  const t = useStrings();
  return (key) =>
    key in t.scene.field
      ? t.scene.field[key as keyof typeof t.scene.field]
      : t.action.field[key as keyof typeof t.action.field];
}

export function SceneHead({ mark, children }: { mark: ReactNode; children: ReactNode }) {
  const theme = useDesignTheme();
  return (
    <View
      style={{
        flexDirection: theme.largeText ? 'column' : 'row',
        alignItems: 'flex-start',
        gap: space.x4,
      }}
    >
      {mark}
      <View style={theme.largeText ? { gap: space.x1 } : { flex: 1, gap: space.x1 }}>
        {children}
      </View>
    </View>
  );
}

function EventTime({ view }: { view: ConnectorEventView }) {
  const t = useStrings();
  const { when, issue, raw } = view;
  if (when === undefined)
    return (
      <>
        {raw.map((value, index) => (
          <Text key={index} testID="scene-raw" selectable>
            {isolated(value)}
          </Text>
        ))}
        {issue !== undefined ? (
          <Text testID="scene-issue" variant="meta" tone="warning">
            {t.scene.issue[issue]}
          </Text>
        ) : view.change === 'delete' ? null : (
          <Text variant="meta" tone="muted">
            {t.scene.noTime}
          </Text>
        )}
      </>
    );
  const until =
    when.until === undefined
      ? undefined
      : when.exclusive === true
        ? t.scene.exclusive(when.until)
        : when.until;
  return (
    <>
      <Text testID="scene-date" selectable>
        {when.time === undefined && until !== undefined ? `${when.date} – ${until}` : when.date}
      </Text>
      {when.time === undefined ? null : (
        <Text testID="scene-time" selectable>
          {until === undefined ? when.time : `${when.time} – ${until}`}
        </Text>
      )}
      {when.allDay === true ? (
        <Text variant="meta" tone="muted">
          {t.scene.allDay}
        </Text>
      ) : null}
      {when.zone !== undefined ? (
        <Text testID="scene-zone" variant="meta" tone="muted">
          {isolated(when.zone)}
        </Text>
      ) : when.time === undefined ? null : (
        <Text testID="scene-zone" variant="meta" tone="warning">
          {t.scene.noZone}
        </Text>
      )}
      {when.local === undefined ? null : (
        <Text variant="meta" tone="muted">
          {t.scene.local(when.local)}
        </Text>
      )}
    </>
  );
}

function EventDay({ view }: { view: ConnectorEventView }) {
  const theme = useDesignTheme();
  const { when } = view;
  if (when === undefined)
    return <CalendarIcon size={MARK * Math.min(theme.fontScale, 1.5)} color={theme.color.muted} />;
  return (
    <View
      testID="scene-day"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        minWidth: DAY * Math.min(theme.fontScale, 1.5),
        alignItems: 'center',
        borderRadius: radius.md,
        paddingVertical: space.x2,
        paddingHorizontal: space.x3,
        backgroundColor: theme.tone.canvas.fill,
      }}
    >
      <Text variant="meta" tone="danger" strong>
        {when.day.month}
      </Text>
      <Text variant="title" style={mailSubject}>
        {when.day.day}
      </Text>
      <Text variant="meta" tone="muted">
        {when.day.weekday}
      </Text>
    </View>
  );
}

function EventScene({ view, onShowCall }: { view: ConnectorEventView; onShowCall?(): void }) {
  const t = useStrings();
  const label = useRowLabel();
  const { account, body, change, title } = view;
  return (
    <View testID="scene-event" style={{ gap: space.x4 }}>
      <SceneHead mark={<EventDay view={view} />}>
        {title === undefined && change !== 'delete' ? (
          <Text accessibilityRole="header" variant="title" strong={false} tone="muted">
            {t.scene.noTitle}
          </Text>
        ) : null}
        {title?.values.map((value, index) => (
          <Named key={index} label={title.labels?.[index]}>
            <Text accessibilityRole="header" selectable variant="title">
              {isolated(value)}
            </Text>
          </Named>
        ))}
        {title?.hidden === true ? (
          <Text variant="support" tone="muted">
            {t.action.hidden}
          </Text>
        ) : null}
        {change === 'delete' ? (
          <Text accessibilityRole="header" variant="support" tone="muted">
            {t.scene.remove}
          </Text>
        ) : null}
        <EventTime view={view} />
      </SceneHead>
      {change === 'update' ? (
        <Text variant="meta" tone="warning">
          {t.scene.update}
        </Text>
      ) : null}
      <View style={{ gap: space.x3 }}>
        {account === undefined ? null : (
          <Fact label={t.action.field.account} row={accountRow(account)} />
        )}
        {view.rows.map((row) => (
          <Fact key={row.key} label={label(row.key)} row={row} />
        ))}
      </View>
      {body === undefined ? null : (
        <View style={{ gap: space.x1 }}>
          <Text variant="meta" tone="muted">
            {t.scene.field.description}
          </Text>
          <Message body={body} {...(onShowCall === undefined ? {} : { onShowCall })} />
        </View>
      )}
    </View>
  );
}

function ServiceMark({ service }: { service: string }) {
  const theme = useDesignTheme();
  const size = MARK * Math.min(theme.fontScale, 1.5);
  const platform = Object.hasOwn(PLATFORMS, service) ? PLATFORMS[service] : undefined;
  const icon = platform === undefined ? undefined : imPlatformIcon(platform);
  if (icon === undefined) return <MessageIcon size={size} color={theme.color.muted} />;
  return (
    <SvgXml
      testID={`scene-logo-${platform}`}
      xml={`<svg viewBox="${icon.viewBox}">${icon.markup}</svg>`}
      width={size}
      height={size}
      color={'tint' in icon ? icon.tint : theme.color.fg}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}

function ChatScene({
  view,
  service,
  app,
  onShowCall,
}: {
  view: ConnectorChatView;
  service: string;
  app: string;
  onShowCall?(): void;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const label = useRowLabel();
  const { account, body, to } = view;
  const fill = theme.tone.canvas.fill;
  return (
    <View testID="scene-chat" style={{ gap: space.x4 }}>
      <SceneHead mark={<ServiceMark service={service} />}>
        <Text testID="scene-to" selectable variant="title">
          {isolated(to.values[0] ?? '')}
        </Text>
        {to.marked.length === 0 ? null : (
          <Text variant="meta" tone="warning" strong>
            {t.action.unusual}
          </Text>
        )}
        <Text variant="meta" tone="muted">
          {t.scene.to[view.destination]}
        </Text>
        <Text variant="meta" tone="muted">
          {[app, account?.label, account?.identity]
            .flatMap((part) => (part === undefined ? [] : [isolated(part)]))
            .join(' · ')}
        </Text>
      </SceneHead>
      {view.reply ? (
        <Text variant="meta" tone="muted">
          {t.scene.reply}
        </Text>
      ) : null}
      <View style={{ borderRadius: radius.md, padding: space.x4, backgroundColor: fill }}>
        <Message body={body} surface={fill} {...(onShowCall === undefined ? {} : { onShowCall })} />
      </View>
      {view.rows.map((row) => (
        <Fact key={row.key} label={label(row.key)} row={row} />
      ))}
    </View>
  );
}

export function ConnectorScene({
  view,
  service,
  app,
  onShowCall,
}: {
  view: ConnectorSceneView;
  service: string;
  app: string;
  onShowCall?(): void;
}) {
  const open = onShowCall === undefined ? {} : { onShowCall };
  return view.kind === 'event' ? (
    <EventScene view={view} {...open} />
  ) : (
    <ChatScene view={view} service={service} app={app} {...open} />
  );
}

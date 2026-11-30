import { SheetLoading } from './sheet';
import { Pressable } from '../primitives/press';
import { ReadFailure } from '../primitives/read-failure';
import { useCallback, useState, useSyncExternalStore, type ReactNode } from 'react';
import { FlatList, View, type ViewInstance } from 'react-native';
import type { BotProfile, MemoryEntry, ProfileAssignment } from '../../host/bot-profile';
import type { RosterBot, RosterChannel } from '@botharness/host-client/client';
import type { SessionStopper } from '../../host/session-stop';
import type { MemoryChange, MemoryChangesPage } from '../../host/memory-changes';
import type { BotScheduleSummary } from '@botharness/host-protocol/wire';
import { botBanner } from '../../marketplace/artwork';
import { BotAvatar } from '../bot-avatar';
import { accessibilityTextSize } from '../design/large-text-fallback';
import { useDesignTheme } from '../design/theme';
import { edge, memoryGrid, profileShell, radius, rowGlyph, space } from '../design/tokens';
import { profileTabPaths, profileTabSymbols } from '../design/profile-tab-icons';
import { useProfileFocusEffect } from './profile-visibility';
import { SettingsHeading, SettingsRow, SettingsSection } from '../primitives/settings-row';
import { Text } from '../primitives/text';
import { useMounted } from '../mounted';
import type { IconTabOption } from '../primitives/icon-tabs';
import { useSheetContent } from '../primitives/sheet-content';
import { HeaderIconButton, type HeaderIcon } from '../shell/header-icon-button';
import {
  ChevronRightIcon,
  ClockIcon,
  FolderIcon,
  MembersIcon,
  MentionIcon,
  MemoryIcon,
  SettingsIcon,
  WorkIcon,
} from '../shell/icons';
import { useStrings, t } from '../strings';
import { ActivityGlance } from './activity-glance';
import { AssignmentActivityIcon } from './assignment-marks';
import { botStateTone } from './bot-tone';
import { stepLabel } from './bot-steps';
import { useSessionStops, type SessionStops } from './session-stops';
import { MemoryGridRow, MemoryPinnedCards, useMemoryColumns } from './memory-browser';
import { NewRoutineButton, RoutineGroupCard, type RoutineChanges } from './profile-routines';
import { LoadingIndicator } from '../primitives/loading-indicator';
import { Button } from '../primitives/button';
import { ActionMenuButton } from '../primitives/action-menu-button';
import { showActionMenu } from '../primitives/app-dialog';
import { Segmented } from '../primitives/segmented';
import { memoryChangeTime, useMemoryChanges } from './memory-changes';
import {
  AvatarSettings,
  EditableAvatar,
  useAvatarEditor,
  type AvatarActions,
} from './avatar-editor';
import { ProfileShell, type ProfileRow as ShellRow, type ProfileTabBody } from './profile-shell';
import {
  openingTab,
  profileTabs,
  type ProfileTab,
  type ProfileTabMemory,
  type RememberedProfileKind,
} from './profile-tabs';
import { RenameBotSheet } from './bot-name-setting';
import { BannerEditor, type BannerActions } from './banner-editor';
import { ProfileHero } from './profile-hero';
import {
  type Row,
  sessionTitle,
  profileRows,
  workingRows,
  memoryChangeRows,
} from './bot-profile-rows';
export {
  PROFILE_SECTIONS,
  type ProfileSection,
  workingRows,
  sessionTitle,
  workRowBodies,
  memoryChangeRows,
  assignmentRows,
  profileRows,
  type WorkRow,
} from './bot-profile-rows';

type MemoryView = 'files' | 'changes';

export interface BotProfileActions {
  onComputer?(): void;
  onBrowser?(): void;
  onNotifications(): void;
  onOpenMemory(entry: MemoryEntry): void;
  onOpenMemoryChange?(change: MemoryChange): void;
  onOpenRoutine?(routine: BotScheduleSummary): void;
  onOpenAssignment?(assignment: ProfileAssignment): void;
  onOpenSession?(id: string, title: string): void;
  onNewRoutine?(): void;
  routines?: RoutineChanges;
  stops?: SessionStops | undefined;
  onOpenActivity(): void;
  onClose(): void;
}

export function workingGap<T>(
  node: (key: string, render: () => ReactNode) => T,
  error: string | undefined,
): T {
  return node('working:gap', () => (
    <View testID="working-now-end" style={{ paddingTop: space.x3, paddingBottom: space.x3 }}>
      {error === undefined ? null : (
        <Text testID="working-stop-failed" variant="meta" tone="danger">
          {t.sessionStopFailed(error)}
        </Text>
      )}
    </View>
  ));
}

const TAB_GLYPHS: Record<ProfileTab, typeof WorkIcon> = {
  work: WorkIcon,
  memory: MemoryIcon,
  files: FolderIcon,
  routines: ClockIcon,
  settings: SettingsIcon,
  members: MembersIcon,
  bots: MentionIcon,
};

export function profileTabOptions(tabs: readonly ProfileTab[]): IconTabOption<ProfileTab>[] {
  return tabs.map((tab) => {
    const Glyph = TAB_GLYPHS[tab];
    return {
      value: tab,
      label: t.profileTabs[tab],
      symbol: profileTabSymbols[tab],
      path: profileTabPaths[tab],
      glyph: (color, size) => <Glyph color={color} size={size} />,
    };
  });
}

function RoundAction({
  label,
  testID,
  icon,
  onPress,
}: {
  label: string;
  testID: string;
  icon: HeaderIcon;
  onPress(): void;
}) {
  return <HeaderIconButton icon={icon} label={label} testID={testID} onPress={onPress} />;
}

function BotIdentity({
  bot,
  actions,
  avatar,
  onRename,
  onChangeBanner,
  onChangeAvatar,
}: {
  bot: RosterBot;
  actions: BotProfileActions;
  avatar: ReturnType<typeof useAvatarEditor>;
  onRename?: (() => void) | undefined;
  onChangeBanner?: (() => void) | undefined;
  onChangeAvatar?: (() => void) | undefined;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  return (
    <ProfileHero
      banner={{ source: botBanner(bot), headers: bot.bannerHeaders }}
      editBanner={onChangeBanner && { label: t.profileBanner.change, onPress: onChangeBanner }}
      name={bot.displayName}
      editName={onRename && { label: t.botRename + ' · ' + bot.displayName, onPress: onRename }}
      avatar={
        <EditableAvatar
          editor={avatar}
          corner={radius.round}
          testID="bot-avatar-change"
          onChange={onChangeAvatar}
        >
          <BotAvatar bot={bot} size={profileShell.avatar} />
        </EditableAvatar>
      }
    >
      <Text pointerEvents="none" variant="meta" tone={botStateTone(bot)}>
        {[bot.paused ? t.paused : t.state[bot.state], ...bot.roles].join(' · ')}
      </Text>
      {bot.description === undefined || bot.description.trim() === '' ? null : (
        <Text
          variant="support"
          pointerEvents="none"
          tone="muted"
          numberOfLines={accessibilityTextSize(theme.fontScale) ? undefined : 3}
          style={{ textAlign: 'center' }}
        >
          {bot.description}
        </Text>
      )}
      {actions.onBrowser === undefined && actions.onComputer === undefined ? null : (
        <View
          pointerEvents="box-none"
          style={{ flexDirection: 'row', gap: space.x4, paddingTop: space.x1 }}
        >
          {actions.onBrowser === undefined ? null : (
            <RoundAction
              label={t.profileBrowser}
              testID="profile-browser"
              icon="browser"
              onPress={actions.onBrowser}
            />
          )}
          {actions.onComputer === undefined ? null : (
            <RoundAction
              label={t.profileComputer}
              testID="profile-computer"
              icon="computer"
              onPress={actions.onComputer}
            />
          )}
        </View>
      )}
    </ProfileHero>
  );
}

function rowShape(theme: ReturnType<typeof useDesignTheme>, row: Row) {
  return {
    backgroundColor: theme.layer.raised.fill,
    paddingHorizontal: space.x5,
    paddingVertical: space.x4,
    borderTopLeftRadius: row.first ? radius.md : 0,
    borderTopRightRadius: row.first ? radius.md : 0,
    borderBottomLeftRadius: row.last ? radius.md : 0,
    borderBottomRightRadius: row.last ? radius.md : 0,
    borderBottomWidth: row.last ? 0 : edge.hairline,
    borderBottomColor: theme.color.divider,
    gap: space.x2,
  };
}

const HEAD_AVATAR = 20;

function StopMenu({
  title,
  action,
  stopping,
  testID,
  onStop,
  compact = false,
}: {
  title: string;
  action: string;
  stopping: boolean;
  testID: string;
  onStop(): void;
  compact?: boolean;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const bleed = compact
    ? { marginVertical: -Math.max(0, theme.touch - theme.type.body.line * theme.fontScale) / 2 }
    : {};
  if (stopping)
    return (
      <View
        testID={`${testID}-stopping`}
        accessible
        accessibilityLabel={t.sessionStopping}
        accessibilityLiveRegion="polite"
        style={{
          width: theme.touch,
          minHeight: theme.touch,
          alignItems: 'center',
          justifyContent: 'center',
          ...bleed,
        }}
      >
        <LoadingIndicator size="control" color={theme.color.muted} />
      </View>
    );
  return (
    <View style={{ flexShrink: 0, ...bleed }}>
      <ActionMenuButton
        label={t.sessionMenu(title)}
        testID={testID}
        actions={[{ label: action, icon: 'stop', destructive: true, run: onStop }]}
        onOpen={() =>
          showActionMenu(title, [
            {
              text: action,
              icon: 'stop',
              style: 'destructive',
              onPress: onStop,
            },
          ])
        }
      />
    </View>
  );
}

export function WorkListRow({
  row,
  onRetry,
  onOpen,
  onOpenSession,
  stops,
}: {
  row: Row;
  onRetry(): void;
  onOpen?: ((assignment: ProfileAssignment) => void) | undefined;
  onOpenSession?: BotProfileActions['onOpenSession'];
  stops?: SessionStops | undefined;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  if (row.kind === 'day')
    return (
      <Text
        variant="meta"
        tone="muted"
        strong
        style={{
          paddingTop: row.key.endsWith(':0') || row.key === 'working:heading' ? 0 : space.x4,
          paddingBottom: space.x2,
        }}
      >
        {row.label}
      </Text>
    );
  if (row.kind === 'working-head')
    return (
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: space.x3,
          paddingTop: row.lead ? 0 : space.x4,
          paddingBottom: space.x2,
        }}
      >
        {row.bot === undefined ? null : (
          <BotAvatar
            bot={row.bot}
            size={HEAD_AVATAR * theme.fontScale}
            ring={false}
            corner={radius.sm}
          />
        )}
        <Text strong style={{ flex: 1, minWidth: 0 }}>
          {row.label}
        </Text>
        {stops === undefined ? null : (
          <StopMenu
            compact
            title={row.label}
            action={t.sessionStopAll}
            stopping={row.sessionIds.every((id) => stops.stopping(row.botSlug, id))}
            testID={`working-stop-all-${row.botSlug}`}
            onStop={() => stops.stopAll(row.botSlug)}
          />
        )}
      </View>
    );
  const shape = rowShape(theme, row);
  if (row.kind === 'session') {
    const { session } = row;
    const title = sessionTitle(session);
    const stopping = stops?.stopping(row.botSlug, session.id) === true;
    const state = stopping ? t.sessionStopping : stepLabel(session.activity, session.state);
    const Body = onOpenSession === undefined ? View : Pressable;
    return (
      <View
        testID={`working-session-${session.id}`}
        accessible={false}
        style={[
          shape,
          {
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.x3,
            minHeight: theme.touch,
            paddingRight: space.x3,
          },
        ]}
      >
        <Body
          accessible
          accessibilityLabel={[title, state].join(', ')}
          {...(onOpenSession === undefined
            ? {}
            : {
                accessibilityRole: 'button' as const,
                testID: `working-open-${session.id}`,
                onPress: () => onOpenSession(session.id, title),
              })}
          style={{ flex: 1, flexDirection: 'row', gap: space.x3 }}
        >
          <View
            style={{ paddingTop: ((theme.type.body.line - rowGlyph.size) * theme.fontScale) / 2 }}
          >
            <AssignmentActivityIcon
              activity={stopping ? 'stopping' : 'working'}
              size={rowGlyph.size * theme.fontScale}
            />
          </View>
          <View style={{ flex: 1, gap: space.x1 }}>
            <Text numberOfLines={theme.largeText ? undefined : 2}>{title}</Text>
            <Text variant="meta" tone="muted" numberOfLines={theme.largeText ? undefined : 1}>
              {state}
            </Text>
          </View>
        </Body>
        {stops === undefined ? null : (
          <StopMenu
            title={title}
            action={t.sessionStop}
            stopping={stopping}
            testID={`working-stop-${session.id}`}
            onStop={() => stops.stop(row.botSlug, session.id)}
          />
        )}
      </View>
    );
  }
  if (row.kind === 'assignment') {
    const { assignment } = row;
    const time = new Date(assignment.updatedAt).toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
    const state = t.profileAssignmentState[assignment.activity];
    const description = assignment.description?.trim() ?? '';
    return (
      <Pressable
        testID={`profile-assignment-${assignment.sessionId}`}
        accessibilityRole={onOpen === undefined ? undefined : 'button'}
        accessibilityLabel={[assignment.title, state, description, time]
          .filter((part) => part !== '')
          .join(', ')}
        accessibilityHint={
          onOpen === undefined ? undefined : t.profileAssignmentOpen(assignment.title)
        }
        disabled={onOpen === undefined}
        onPress={() => onOpen?.(assignment)}
        style={({ pressed }) => [
          shape,
          {
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: space.x3,
            minHeight: theme.touch,
            backgroundColor: pressed ? theme.layer.raised.pressed : theme.layer.raised.fill,
          },
        ]}
      >
        <View
          style={{ paddingTop: ((theme.type.body.line - rowGlyph.size) * theme.fontScale) / 2 }}
        >
          <AssignmentActivityIcon
            activity={assignment.activity}
            size={rowGlyph.size * theme.fontScale}
          />
        </View>
        <View style={{ flex: 1, gap: space.x1 }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'baseline',
              gap: space.x3,
            }}
          >
            <Text numberOfLines={theme.largeText ? undefined : 2} style={{ flex: 1 }}>
              {assignment.title}
            </Text>
            <Text variant="meta" tone="muted">
              {time}
            </Text>
          </View>
          {description === '' ? null : (
            <Text variant="meta" tone="muted" numberOfLines={theme.largeText ? undefined : 2}>
              {description}
            </Text>
          )}
        </View>
      </Pressable>
    );
  }
  if (row.kind === 'loading')
    return (
      <View style={[shape, { flexDirection: 'row', alignItems: 'center', gap: space.x3 }]}>
        <LoadingIndicator />
        <Text variant="meta" tone="muted">
          {t.profileLoading}
        </Text>
      </View>
    );
  if (row.kind === 'failed')
    return (
      <View style={shape}>
        <ReadFailure title={t.profileFailed} detail={row.error} onRetry={onRetry} />
      </View>
    );
  if (row.kind === 'note')
    return (
      <View style={shape}>
        <Text variant="support" tone="muted">
          {row.text}
        </Text>
      </View>
    );
  return null;
}

function ProfileRow({
  bot,
  row,
  onRetry,
  onMore,
  actions,
}: {
  bot: RosterBot;
  row: Row;
  onRetry(): void;
  onMore?: (() => void) | undefined;
  actions: BotProfileActions;
}) {
  const theme = useDesignTheme();
  if (row.kind === 'activity')
    return <ActivityGlance bot={bot} activity={row.activity} onOpen={actions.onOpenActivity} />;
  if (row.kind === 'pinned')
    return <MemoryPinnedCards pinned={row.pinned} onOpen={actions.onOpenMemory} />;
  if (row.kind === 'grid')
    return (
      <View style={{ paddingTop: row.lead ? space.x5 : memoryGrid.gap }}>
        <MemoryGridRow entries={row.entries} columns={row.columns} onOpen={actions.onOpenMemory} />
      </View>
    );
  if (
    row.kind === 'day' ||
    row.kind === 'working-head' ||
    row.kind === 'session' ||
    row.kind === 'assignment' ||
    row.kind === 'loading' ||
    row.kind === 'failed' ||
    row.kind === 'note'
  )
    return (
      <WorkListRow
        row={row}
        onRetry={onRetry}
        onOpen={actions.onOpenAssignment}
        onOpenSession={actions.onOpenSession}
        stops={actions.stops}
      />
    );
  const shape = rowShape(theme, row);
  if (row.kind === 'commit') {
    const { change } = row;
    const time = memoryChangeTime(change.authoredAt);
    const status = change.status === 'accepted' ? '' : t.memoryChangeStatus[change.status];
    return (
      <Pressable
        testID={`memory-change-${change.sha}`}
        accessibilityRole="button"
        accessibilityLabel={[change.subject, status, time].filter((part) => part !== '').join(', ')}
        accessibilityHint={t.memoryChangeOpen}
        disabled={actions.onOpenMemoryChange === undefined}
        onPress={() => actions.onOpenMemoryChange?.(change)}
        style={({ pressed }) => [
          shape,
          {
            minHeight: theme.touch,
            gap: space.x1,
            backgroundColor: pressed ? theme.layer.raised.pressed : theme.layer.raised.fill,
          },
        ]}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'baseline',
            gap: space.x3,
          }}
        >
          <Text numberOfLines={2} style={{ flex: 1 }}>
            {change.subject}
          </Text>
          <Text variant="meta" tone="muted">
            {time}
          </Text>
        </View>
        {status === '' ? null : (
          <Text variant="meta" tone="warning">
            {status}
          </Text>
        )}
      </Pressable>
    );
  }
  if (row.kind === 'more')
    return (
      <View style={{ paddingTop: space.x3, alignItems: 'center' }}>
        <Button
          label={t.memoryChangesMore}
          variant="text"
          testID="memory-changes-more"
          busy={row.busy}
          onPress={() => onMore?.()}
        />
      </View>
    );
  if (row.kind === 'routine-group')
    return (
      <RoutineGroupCard
        group={row.group}
        routines={row.routines}
        first={row.first}
        changes={actions.routines}
        onOpen={actions.onOpenRoutine}
        onChanged={onRetry}
      />
    );
  if (row.kind === 'item')
    return (
      <View style={[shape, { gap: space.x1 }]}>
        <Text numberOfLines={1}>{row.title}</Text>
        {row.detail === undefined ? null : (
          <Text variant="meta" tone="muted" numberOfLines={2}>
            {row.detail}
          </Text>
        )}
      </View>
    );
  return null;
}

export function useRememberedProfileTab(
  memory: ProfileTabMemory,
  tabs: readonly ProfileTab[],
  kind: RememberedProfileKind = 'bot',
) {
  const remembered = useSyncExternalStore(memory.subscribe, () => memory.get(kind));
  return [openingTab(tabs, remembered), (next: ProfileTab) => memory.remember(kind, next)] as const;
}

export function BotProfilePage({
  bot,
  channels,
  load,
  actions,
  settings,
  permissions,
  workActions,
  files,
  memoryChanges,
  initialProfile,
  avatar,
  rename,
  onChangeAvatar,
  banner,
  tabMemory,
  stopper,
}: {
  bot: RosterBot;
  channels: RosterChannel[];
  load: () => Promise<BotProfile>;
  actions: BotProfileActions;
  stopper?: SessionStopper | undefined;
  settings?: (onRename: (() => void) | undefined) => ReactNode;
  permissions?: ReactNode;
  workActions?: ReactNode;
  files?: ((active: boolean, render: (body: ProfileTabBody) => ReactNode) => ReactNode) | undefined;
  memoryChanges?: ((offset: number) => Promise<MemoryChangesPage>) | undefined;
  initialProfile?: BotProfile | undefined;
  avatar: AvatarActions;
  banner?: BannerActions | undefined;
  onChangeAvatar?: (() => void) | undefined;
  rename?: ((name: string) => Promise<void>) | undefined;
  tabMemory: ProfileTabMemory;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const avatarEditor = useAvatarEditor(avatar);
  const [editingName, setEditingName] = useState(false);
  const onRename = rename && (() => setEditingName(true));
  const [editingBanner, setEditingBanner] = useState(false);
  const onChangeBanner = banner && (() => setEditingBanner(true));
  const stops = useSessionStops(stopper, [bot]);
  const [profile, setProfile] = useState(initialProfile);
  const content = useSheetContent();
  const columns = useMemoryColumns();
  const tabs = profileTabs('bot');
  const [tab, setTab] = useRememberedProfileTab(tabMemory, tabs);
  const [readAttempt, setReadAttempt] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const retrySessions = () => {
    setRetrying(true);
    setReadAttempt((attempt) => attempt + 1);
  };
  const read = useCallback(() => {
    let live = true;
    void load().then((value) => {
      if (!live) return;
      setProfile(value);
      setRetrying(false);
    });
    return () => {
      live = false;
    };
  }, [load, readAttempt]);
  useProfileFocusEffect(read);
  const rows = profileRows(content.ready ? profile : undefined, channels, columns);
  const [memoryView, setMemoryView] = useState<MemoryView>('files');
  const changes = useMemoryChanges(memoryChanges);
  const attached =
    memoryChanges !== undefined &&
    profile?.memory.status === 'ready' &&
    profile.memory.value.status === 'attached';
  const showChanges = attached && memoryView === 'changes';
  const rowOf = (row: Row): ShellRow => ({
    key: row.key,
    render: () => <ProfileRow bot={bot} row={row} onRetry={read} actions={{ ...actions, stops }} />,
  });
  const changeRowOf = (row: Row): ShellRow => ({
    key: `changes:${row.key}`,
    render: () => (
      <ProfileRow
        bot={bot}
        row={row}
        onRetry={changes.reload}
        onMore={changes.more}
        actions={actions}
      />
    ),
  });
  const node = (key: string, render: () => ReactNode): ShellRow => ({
    key,
    render,
  });
  const section = (key: string, child: ReactNode) =>
    node(key, () => <View style={{ paddingTop: space.x5 }}>{child}</View>);
  const settingsHeading = (key: string, title: string) =>
    node(`${key}:heading`, () => (
      <View style={{ paddingTop: space.x5, paddingBottom: space.x2 }}>
        <SettingsHeading>{title}</SettingsHeading>
      </View>
    ));
  const working = workingRows([bot], false);
  const sessions = profile?.orchestrators;
  const sessionsError = sessions?.status === 'failed' ? sessions.error : sessions?.staleError;
  const bodies: Record<Exclude<ProfileTab, 'files' | 'members' | 'bots'>, ProfileTabBody> = {
    work: {
      rows: [
        ...(workActions === undefined ? [] : [node('work:actions', () => workActions)]),
        ...working.map(rowOf),
        ...(working.length === 0 ? [] : [workingGap(node, stops?.error)]),
        ...(actions.onOpenSession === undefined
          ? []
          : [
              settingsHeading('work:sessions', t.sessionDetail.list),
              ...(profile === undefined
                ? [node('work:sessions:loading', () => <SheetLoading />)]
                : []),
              ...(sessionsError === undefined
                ? []
                : [
                    node('work:sessions:failed', () => (
                      <View style={{ paddingHorizontal: space.x5 }}>
                        <ReadFailure
                          title={t.sessionDetail.listFailed}
                          detail={sessionsError}
                          onRetry={retrySessions}
                          busy={retrying}
                        />
                      </View>
                    )),
                  ]),
              ...(sessions?.status === 'ready'
                ? sessions.value.map((session) =>
                    node(`profile-session:${session.id}`, () => (
                      <SettingsRow
                        on="raised"
                        testID={`profile-session-${session.id}`}
                        title={session.title}
                        detail={[
                          session.current ? t.sessionDetail.current : undefined,
                          new Date(session.createdAt).toLocaleDateString(),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                        accessibilityLabel={t.sessionDetail.open(
                          session.current
                            ? `${session.title}, ${t.sessionDetail.current}`
                            : session.title,
                        )}
                        onPress={() => actions.onOpenSession?.(session.id, session.title)}
                      />
                    )),
                  )
                : []),
            ]),
        ...rows.work.map(rowOf),
      ],
    },
    memory: {
      rows: [
        ...(attached
          ? [
              node('memory:views', () => (
                <View testID="memory-views" style={{ paddingBottom: space.x5 }}>
                  <Segmented<MemoryView>
                    label={t.memoryViews}
                    options={[
                      { value: 'files', label: t.memoryViewFiles },
                      { value: 'changes', label: t.memoryViewChanges },
                    ]}
                    value={memoryView}
                    onChange={(next) => {
                      setMemoryView(next);
                      if (next === 'changes') changes.reload();
                    }}
                  />
                </View>
              )),
            ]
          : []),
        ...(showChanges
          ? memoryChangeRows(changes.state).map(changeRowOf)
          : rows.memory.map(rowOf)),
      ],
    },
    routines: {
      ...(actions.onNewRoutine === undefined
        ? {}
        : { action: <NewRoutineButton onPress={actions.onNewRoutine} /> }),
      rows: rows.routines.map(rowOf),
    },
    settings: {
      rows: [
        ...rows.activity.map(rowOf),
        ...(permissions === undefined
          ? []
          : [
              settingsHeading('settings:permissions', t.approvals.permissions),
              node('settings:permissions:rows', () => permissions),
            ]),
        ...(content.ready && settings !== undefined
          ? [section('settings:panel', settings(onRename))]
          : [
              node('settings:bot', () => (
                <View style={{ paddingTop: space.x5 }}>
                  <SettingsHeading>{t.profileSettingsBot}</SettingsHeading>
                </View>
              )),
            ]),
        ...(content.ready && settings !== undefined
          ? []
          : [
              section(
                'settings:notifications',
                <SettingsSection on="raised">
                  <SettingsRow
                    on="raised"
                    testID="profile-notifications"
                    title={t.profileNotifications}
                    trailing={
                      <ChevronRightIcon
                        color={theme.color.muted}
                        size={theme.type.body.line * theme.fontScale}
                      />
                    }
                    onPress={actions.onNotifications}
                  />
                </SettingsSection>,
              ),
            ]),
        section(
          'settings:avatar',
          <AvatarSettings
            on="raised"
            editor={avatarEditor}
            hasAvatar={bot.avatarUrl !== undefined}
            portrait={<BotAvatar bot={bot} size={32} ring={false} corner={radius.sm} />}
            testID="bot-avatar-settings"
            onChange={onChangeAvatar}
          />,
        ),
        ...(onChangeBanner === undefined
          ? []
          : [
              section(
                'settings:banner',
                <SettingsSection on="raised">
                  <SettingsRow
                    on="raised"
                    title={t.profileBanner.change}
                    testID="bot-banner-settings"
                    control={{ kind: 'chevron' }}
                    onPress={onChangeBanner}
                  />
                </SettingsSection>,
              ),
            ]),
        settingsHeading('channels', t.profileSection.channels),
        ...rows.channels.map(rowOf),
        settingsHeading('files', t.profileSection.files),
        ...rows.files.map(rowOf),
      ],
    },
  };
  const shell = (filesBody: ProfileTabBody) => (
    <ProfileShell
      identity={
        <BotIdentity
          bot={bot}
          actions={actions}
          avatar={avatarEditor}
          onRename={onRename}
          onChangeBanner={onChangeBanner}
          onChangeAvatar={onChangeAvatar}
        />
      }
      tabs={tabs}
      options={profileTabOptions(tabs)}
      tab={tab}
      onTab={setTab}
      body={(page) =>
        page === 'files' || page === 'members' || page === 'bots' ? filesBody : bodies[page]
      }
      onClose={actions.onClose}
    />
  );
  return (
    <View ref={content.mount} style={{ flex: 1 }}>
      {files === undefined
        ? shell({
            rows: [
              node('files:none', () => (
                <Text variant="support" testID="profile-files-none" tone="muted">
                  {t.channelFiles.empty}
                </Text>
              )),
            ],
          })
        : files(tab === 'files', shell)}
      {editingName && rename ? (
        <RenameBotSheet
          name={bot.displayName}
          onSave={rename}
          onClose={() => setEditingName(false)}
        />
      ) : null}
      {editingBanner && banner ? (
        <BannerEditor actions={banner} onClose={() => setEditingBanner(false)} />
      ) : null}
    </View>
  );
}

export function MemoryFileChanges({
  bot,
  load,
  onOpen,
}: {
  bot: RosterBot;
  load: (offset: number) => Promise<MemoryChangesPage>;
  onOpen(change: MemoryChange): void;
}) {
  const changes = useMemoryChanges(load);
  const mount = useMounted<ViewInstance>(() => changes.reload(), [load]);
  const actions: BotProfileActions = {
    onNotifications: () => undefined,
    onOpenMemory: () => undefined,
    onOpenActivity: () => undefined,
    onClose: () => undefined,
    onOpenMemoryChange: onOpen,
  };
  return (
    <View ref={mount} style={{ flex: 1 }}>
      <FlatList
        testID="memory-file-history"
        data={memoryChangeRows(changes.state, new Date(), t.memoryHistoryEmpty)}
        keyExtractor={(row) => row.key}
        contentContainerStyle={{ padding: space.x5 }}
        renderItem={({ item }) => (
          <ProfileRow
            bot={bot}
            row={item}
            onRetry={changes.reload}
            onMore={changes.more}
            actions={actions}
          />
        )}
      />
    </View>
  );
}

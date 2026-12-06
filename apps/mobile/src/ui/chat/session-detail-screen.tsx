import type { HostSessionProject } from '@botharness/host-protocol/host-sessions';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { Platform, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { stopSession } from '@botharness/host-client/bot-control';
import { archiveHostSession, stopHostSession } from '@botharness/host-client/host-sessions';
import { errorText } from '../refusal-text';
import type { HostClient } from '@botharness/host-client/client';
import type { DecisionResult } from '@botharness/host-client/requests';
import {
  sendOrchestratorMessage,
  sendSessionRequest,
  sessionOwner,
  setSessionArchived,
} from '@botharness/host-client/session-detail';
import { Pressable } from '../primitives/press';
import { useHostSession, useHostSnapshot } from '../../host/host-session';
import { useSourceDraft } from '../../host/native-source-drafts';
import { hostDraftKey } from '../../host/source-drafts';
import { useHostLook } from '../../host/native-host-look';
import { shownHostName } from '@botharness/host-client/ui/design/host-look';
import { sessionReadHost } from '../../host/session-detail';
import { sendJumpPreferences } from '../../host/native-send-jump';
import { loadAssignmentTimeline, type AssignmentTimeline } from '../../host/assignment-timeline';
import { useDesignTheme } from '../design/theme';
import { rowGlyph, space } from '../design/tokens';
import { ChatList, type ChatListHandle } from '../primitives/chat-list';
import { confirmAppDialog } from '../primitives/app-dialog';
import { Button } from '../primitives/button';
import { ReadFailure } from '../primitives/read-failure';
import { Text } from '../primitives/text';
import { ChevronDownIcon, ChevronUpIcon } from '../shell/icons';
import {
  useInSessionsTab,
  useSessionsStackFit,
  useSessionDrawerRoot,
} from '../../features/sessions/drawer-root';
import { useDrawerSessionScreen } from '../../features/sessions/drawer-session-screen';
import {
  SessionSwap,
  useReportSessionReady,
  useSessionLayerShown,
} from '../../features/sessions/session-swap';
import { forgetLastSession, rememberLastSession } from '../../features/sessions/last-session';
import { NativeSessionInputCards } from '../../features/sessions/native-session-input-cards';
import {
  nativeSessionControls,
  shownPendingInput,
} from '../../features/sessions/native-session-input';
import { canCreateNativeSession } from '../shell/page-create-actions';
import { openNewSession } from '../../features/sessions/session-drawer-navigation';
import { enterDrawerRoot, openSessionDrawer } from '../../features/sessions/session-drawer-state';
import { useSessionNavigationStyle } from '../interface-preferences';
import { useStrings } from '../strings';
import { AssignmentDetail } from './assignment-screen';
import type { ChatHeaderMenu } from './chat-header-actions';
import { ChatHeaderRow } from './chat-header-row';
import { sessionHeaderTitle } from './session-header-title';
import { sessionEngineLabel, sessionPlace } from './session-place';
import { SessionTitleMenu } from './session-title-menu';
import { useChannelViewport } from './channel-viewport';
import {
  ChatTimelineFrame,
  chatLatestSpacer,
  chatStackOptions,
  useChatInitialScroll,
  useChatTimelineChrome,
} from './chat-timeline-chrome';
import { ChatKeyboardTimeline, timelineRowSpacing } from './chat-keyboard-timeline';
import { Composer, type ComposerInput } from './composer';
import { ConversationTopBar } from './conversation-top-bar';
import {
  SessionModelLogo,
  SessionModelPicker,
  useSessionModelControl,
  useSessionModelMenuLabel,
} from './session-model-composer';
import { SessionTranscriptRow, sessionRowShows } from './session-transcript-row';
import { SheetFailed, SheetLoading, SheetNote } from './sheet';
import { useSessionTranscript } from './use-session-transcript';

function SessionHeader({
  hostId,
  title,
  pending = false,
  cwd,
  project,
  engine,
  menu,
  onHeight,
}: {
  title: string;
  pending?: boolean;
  engine?: string | undefined;
  cwd?: string | undefined;
  project?: HostSessionProject | undefined;
  menu?: ChatHeaderMenu | undefined;
  hostId: string | undefined;
  onHeight(height: number): void;
}) {
  const theme = useDesignTheme();
  const t = useStrings();
  const router = useRouter();
  const drawer = useSessionDrawerRoot();
  const inSessions = useInSessionsTab();
  const shown = useSessionLayerShown();
  const { saved } = useHostSession(hostId);
  const stacked = useSessionNavigationStyle() === 'stacked';
  const look = useHostLook(saved?.hostId);
  const place =
    saved == null
      ? undefined
      : sessionPlace({
          hostIcon: look.icon,
          hostName: shownHostName(look, saved.hostName),
          cwd,
          project,
          engine,
        });
  const compose =
    inSessions && canCreateNativeSession(saved)
      ? () =>
          drawer
            ? openNewSession()
            : stacked
              ? openNewSession('session')
              : router.dismissTo('/sessions')
      : undefined;
  const back = () => {
    if (router.canGoBack()) router.back();
    else router.replace(inSessions ? '/sessions' : '/');
  };
  return (
    <>
      {shown ? (
        <Stack.Screen
          options={{
            ...chatStackOptions(theme.color.base),
            title,
            headerBackVisible: false,
            headerTitle: () => (
              <ChatHeaderRow
                back={{ label: t.back, testID: 'session-back-button', onPress: back }}
                {...(drawer
                  ? {
                      leading: {
                        icon: 'menu',
                        label: t.hostSessions.openDrawer,
                        testID: 'session-drawer-button',
                        onPress: openSessionDrawer,
                      },
                    }
                  : {})}
                controls={{
                  kind: 'actions',
                  actions:
                    compose === undefined
                      ? []
                      : [
                          {
                            icon: 'edit',
                            label: t.hostSessions.create,
                            testID: 'session-new',
                            onPress: compose,
                          },
                        ],
                }}
                title={
                  <SessionTitleMenu
                    title={title}
                    pending={pending}
                    place={place}
                    hint={t.sessionDetail.options}
                    menu={menu}
                  />
                }
              />
            ),
          }}
        />
      ) : null}
      {Platform.OS === 'android' ? (
        <ConversationTopBar
          variant="session"
          title={title}
          titlePending={pending}
          place={place}
          leading={drawer ? 'drawer' : 'back'}
          onBack={drawer ? openSessionDrawer : back}
          onCompose={compose}
          titleMenu={menu}
          onHeight={onHeight}
        />
      ) : null}
    </>
  );
}

function SessionNotice({
  hostId,
  title,
  pending = false,
  cwd,
  ready = true,
  children,
}: {
  hostId: string | undefined;
  title: string;
  pending?: boolean;
  cwd?: string | undefined;
  ready?: boolean;
  children: ReactNode;
}) {
  const theme = useDesignTheme();
  const { headerOverlap, headerPadding, setMeasuredHeaderHeight } = useChatTimelineChrome();
  useReportSessionReady(ready);
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.color.base,
        paddingTop: Math.max(headerOverlap, headerPadding),
      }}
    >
      {children}
      <SessionHeader
        hostId={hostId}
        title={title}
        pending={pending}
        cwd={cwd}
        onHeight={setMeasuredHeaderHeight}
      />
    </View>
  );
}

export function SessionDetailScreen() {
  const { hostId, slug, id, session, source, title, fresh } = useLocalSearchParams<{
    hostId?: string;
    slug?: string;
    id?: string;
    session?: string;
    source?: string;
    title?: string;
    fresh?: string;
  }>();
  const t = useStrings().sessionDetail;
  const { client, saved } = useHostSession(hostId);
  const [openedOn, setOpenedOn] = useState(saved?.hostId);
  if (openedOn === undefined && saved?.hostId !== undefined) setOpenedOn(saved.hostId);
  const sessionId = session ?? id;
  const matchingHost = (hostId ?? openedOn) === saved?.hostId;
  const drawer = useSessionDrawerRoot();
  const inSessions = useInSessionsTab();
  useSessionsStackFit();
  useDrawerSessionScreen(drawer);
  useFocusEffect(
    useCallback(
      () => (drawer ? enterDrawerRoot(sessionId, hostId ?? openedOn) : undefined),
      [drawer, sessionId, hostId, openedOn],
    ),
  );
  useFocusEffect(
    useCallback(() => {
      const on = hostId ?? openedOn;
      if (!inSessions || sessionId === undefined || on === undefined) return;
      rememberLastSession({
        hostId: on,
        sessionId,
        ...(source === 'native' || slug === undefined ? {} : { slug }),
        ...(title === undefined ? {} : { title }),
      });
    }, [inSessions, sessionId, hostId, openedOn, source, slug, title]),
  );
  return (
    <SessionSwap
      layer={
        client === undefined || saved == null || !matchingHost || sessionId === undefined
          ? {
              key: `unavailable:${hostId}:${sessionId}`,
              node: (
                <SessionNotice hostId={hostId} title={title ?? t.title}>
                  <SheetNote>{t.unavailable}</SheetNote>
                </SessionNotice>
              ),
            }
          : {
              key: `${saved.hostId}:${saved.deviceId}:${source}:${slug}:${sessionId}`,
              node: (
                <SessionTarget
                  client={client}
                  hostId={saved.hostId}
                  slug={source === 'native' ? null : slug}
                  id={sessionId}
                  title={title}
                  fresh={fresh === '1'}
                />
              ),
            }
      }
    />
  );
}

function SessionTarget({
  client,
  hostId,
  slug,
  id,
  title,
  fresh,
}: {
  client: HostClient;
  hostId: string;
  slug: string | null | undefined;
  id: string;
  title: string | undefined;
  fresh: boolean;
}) {
  const t = useStrings().sessionDetail;
  const [owner, setOwner] = useState<string | null>();
  const [attempt, setAttempt] = useState(0);
  const online = useHostSnapshot(client).connection.status === 'connected';
  useFocusEffect(
    useCallback(() => {
      if (slug !== undefined || !online) return;
      const abort = new AbortController();
      void sessionOwner(sessionReadHost(client, abort.signal), id).then(
        (value) => {
          if (!abort.signal.aborted) setOwner(value?.botSlug ?? null);
        },
        () => {
          if (!abort.signal.aborted) setOwner(null);
        },
      );
      return () => abort.abort();
    }, [client, id, slug, online, attempt]),
  );

  const resolved = slug === undefined ? owner : slug;
  if (slug === undefined && resolved == null)
    return (
      <SessionNotice
        hostId={hostId}
        title={title || t.title}
        pending={fresh}
        ready={resolved === null || !online}
      >
        {resolved === null ? (
          <SheetFailed message={t.unavailable} onRetry={() => setAttempt((value) => value + 1)} />
        ) : online ? (
          <SheetLoading />
        ) : (
          <SheetNote>{t.unavailable}</SheetNote>
        )}
      </SessionNotice>
    );
  if (resolved === undefined) return null;
  return (
    <SessionDetailBody
      client={client}
      hostId={hostId}
      slug={resolved}
      id={id}
      title={title}
      fresh={fresh}
      online={online}
    />
  );
}

type SessionCommand =
  | { kind: 'send'; text: string }
  | { kind: 'stop' }
  | { kind: 'archive'; archived: boolean };

export function SessionDetailBody({
  client,
  hostId,
  slug,
  id,
  title,
  fresh = false,
  online,
}: {
  client: HostClient;
  hostId: string;
  slug: string | null;
  id: string;
  title?: string | undefined;
  fresh?: boolean;
  online: boolean;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const router = useRouter();
  const inSessions = useInSessionsTab();
  const drawer = useSessionDrawerRoot();
  const { saved } = useHostSession(hostId);
  const view = useSessionTranscript(client, slug, id, online);
  const transcript = view.transcript;
  const role = transcript?.role;
  const native = nativeSessionControls({
    native: role === 'native',
    host: saved,
    running: view.running,
  });
  const [handled, setHandled] = useState<ReadonlySet<string>>(() => new Set());
  const { refresh } = view;
  const settleInput = useCallback(
    (requestId: string, result: DecisionResult) => {
      if (result === 'accepted') setHandled((current) => new Set(current).add(requestId));
      refresh();
    },
    [refresh],
  );
  const pendingInput = native.answer ? shownPendingInput(view.pendingInput, handled) : [];
  const model = useSessionModelControl({
    slug,
    sessionId: id,
    host: client,
    hostId,
    enabled: online && role !== undefined,
    running: view.running,
    target: transcript?.currentTarget,
  });
  const modelMenuLabel = useSessionModelMenuLabel(model);
  const chrome = useChatTimelineChrome();
  const { headerOverlap, headerPadding, nativeSpacer, setMeasuredHeaderHeight } = chrome;
  const android = Platform.OS === 'android';
  const rows = useMemo(
    () =>
      view.items
        .map((item, index) => ({
          item,
          index,
          id:
            item.kind === 'tool'
              ? `tool:${item.id}`
              : `${item.kind}:${(view.transcript?.start ?? 0) + index}`,
          ...(item.kind === 'reply' ? { author: 'bot' as const } : {}),
        }))
        .filter((row) => sessionRowShows(row.item)),
    [view.items, view.transcript?.start],
  );
  const list = useRef<ChatListHandle<(typeof rows)[number]>>(null);
  const attachList = useCallback((node: typeof list.current) => {
    list.current = node;
  }, []);
  const data = useMemo(() => (android ? rows.toReversed() : rows), [android, rows]);
  const latest = useChannelViewport(
    list,
    rows,
    undefined,
    0,
    transcript !== undefined && rows.length === 0,
    0,
    android,
  );
  const { key, ...initialScrollProps } = useChatInitialScroll(
    true,
    rows.length,
    transcript !== undefined,
  );
  const { composerHeight, viewportHeight, jumpToLatest } = latest;
  useReportSessionReady(transcript !== undefined && (latest.ready || rows.length === 0));
  const composerInput = useRef<ComposerInput>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [assignmentRead, setAssignmentRead] = useState<{
    timeline?: AssignmentTimeline;
    archiveRevision?: number;
    error?: string;
    loading: boolean;
  }>({ loading: false });
  const [assignmentAttempt, setAssignmentAttempt] = useState(0);
  const [archiveRevision, setArchiveRevision] = useState(0);
  const assignment = assignmentRead.timeline;
  const [busy, setBusy] = useState<SessionCommand['kind']>();
  const [error, setError] = useState<string>();
  const pending = useRef(false);
  const focused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      return () => {
        focused.current = false;
      };
    }, []),
  );
  useFocusEffect(
    useCallback(() => {
      if (!online || role !== 'assignment' || slug === null) return;
      const abort = new AbortController();
      setAssignmentRead((current) => ({ ...current, loading: true }));
      void loadAssignmentTimeline(sessionReadHost(client, abort.signal), slug, id).then(
        (timeline) => {
          if (!abort.signal.aborted)
            setAssignmentRead({ timeline, archiveRevision, loading: false });
        },
        (error: unknown) => {
          if (!abort.signal.aborted)
            setAssignmentRead((current) => ({
              ...current,
              error: errorText(error),
              loading: false,
            }));
        },
      );
      return () => abort.abort();
    }, [client, id, online, role, slug, view.running, assignmentAttempt, archiveRevision]),
  );
  const header = sessionHeaderTitle({
    resolved:
      assignment?.assignment.title ||
      (role === 'assignment' ? title : undefined) ||
      transcript?.displayTitle,
    placeholder: title,
    fresh,
    transcript:
      transcript === undefined
        ? undefined
        : { ...transcript, running: view.running, items: view.items },
    fallback: fresh ? t.hostSessions.create : id,
  });
  const sessionTitle = header.text;

  async function run(command: SessionCommand): Promise<boolean> {
    if (!online || role === undefined || pending.current) return false;
    pending.current = true;
    setBusy(command.kind);
    setError(undefined);
    try {
      switch (command.kind) {
        case 'stop':
          if (role === 'native') await stopHostSession(client, id);
          else if (slug === null) return false;
          else await stopSession(client, { botSlug: slug, sessionId: id });
          break;
        case 'archive':
          if (role === 'native') {
            await archiveHostSession(client, id);
            if (saved !== null && saved !== undefined) forgetLastSession(saved.hostId, id);
            if (!focused.current) return true;
            if (inSessions && drawer) openNewSession();
            else if (inSessions) router.dismissTo('/sessions');
            else if (router.canGoBack()) router.back();
            else router.replace('/');
            return true;
          }
          if (slug === null) return false;
          await setSessionArchived(client, slug, id, command.archived);
          setArchiveRevision((revision) => revision + 1);
          break;
        case 'send':
          if (role === 'assignment' && slug !== null)
            await sendSessionRequest(client, slug, id, command.text, view.running);
          else await sendOrchestratorMessage(client, slug, id, command.text);
          latest.send(sendJumpPreferences.getSnapshot().enabled);
          break;
      }
      view.refresh();
      return true;
    } catch (cause) {
      const message = errorText(cause);
      setError(
        {
          send: t.sessionDetail.sendFailed,
          stop: t.sessionStopFailed,
          archive: t.sessionDetail.archiveFailed,
        }[command.kind](message),
      );
      return false;
    } finally {
      pending.current = false;
      setBusy(undefined);
    }
  }

  const stop = () => void run({ kind: 'stop' });
  const canStop = (slug !== null && view.running) || native.stop;
  const archiveNative = () =>
    void confirmAppDialog(
      t.sessionDetail.archiveConfirm,
      t.sessionDetail.archiveConfirmDetail,
      t.sessionDetail.archive,
    ).then((confirmed) => {
      if (confirmed) void run({ kind: 'archive', archived: true });
    });
  const canArchive =
    busy === undefined &&
    !view.running &&
    assignmentRead.archiveRevision === archiveRevision &&
    assignment !== undefined &&
    assignment.assignment.activity !== 'working' &&
    assignment.assignment.activity !== 'stopping';
  const isArchived = assignment?.assignment.archivedAt !== undefined;
  const menu: ChatHeaderMenu | undefined =
    online && role !== undefined
      ? {
          label: t.sessionDetail.options,
          testID: 'session-options',
          items: [
            ...(canStop
              ? [{ label: t.sessionStop, testID: 'session-stop', icon: 'stop' as const, run: stop }]
              : []),
            ...(native.archive && busy === undefined
              ? [
                  {
                    label: t.sessionDetail.archive,
                    testID: 'session-archive',
                    icon: 'archive' as const,
                    run: archiveNative,
                  },
                ]
              : []),
            ...(canArchive
              ? [
                  {
                    label: isArchived ? t.sessionDetail.unarchive : t.sessionDetail.archive,
                    testID: isArchived ? 'session-unarchive' : 'session-archive',
                    icon: isArchived ? ('unarchive' as const) : ('archive' as const),
                    run: () => void run({ kind: 'archive', archived: !isArchived }),
                  },
                ]
              : []),
            {
              label: modelMenuLabel,
              testID: 'session-model-choice',
              icon: 'model',
              disabled: busy !== undefined,
              run: () => {
                if (!pending.current) model.show();
              },
            },
          ],
        }
      : undefined;

  if (transcript === undefined)
    return (
      <SessionNotice
        hostId={hostId}
        title={sessionTitle}
        pending={header.pending}
        ready={view.error !== undefined || !online}
      >
        {view.error !== undefined ? (
          <SheetFailed
            message={
              view.error === 'unavailable'
                ? t.sessionDetail.unavailable
                : t.sessionDetail.loadFailed
            }
            onRetry={view.retry}
          />
        ) : online ? (
          <SheetLoading />
        ) : (
          <SheetNote>{t.sessionDetail.unavailable}</SheetNote>
        )}
      </SessionNotice>
    );

  const oldest = (
    <>
      {role === 'assignment' &&
      online &&
      assignment === undefined &&
      assignmentRead.error === undefined ? (
        <SheetLoading />
      ) : null}
      {role === 'assignment' && assignment !== undefined ? (
        <>
          <Pressable
            testID="session-assignment-details"
            accessibilityRole="button"
            accessibilityLabel={t.sessionDetail.assignmentDetails}
            accessibilityState={{ expanded: detailsOpen }}
            onPress={() => {
              latest.hold();
              setDetailsOpen((open) => !open);
            }}
            style={{
              minHeight: theme.touch,
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: space.x5,
              gap: space.x2,
            }}
          >
            <Text variant="meta" tone="muted">
              {t.sessionDetail.assignmentDetails}
            </Text>
            {detailsOpen ? (
              <ChevronUpIcon size={rowGlyph.size} color={theme.color.muted} />
            ) : (
              <ChevronDownIcon size={rowGlyph.size} color={theme.color.muted} />
            )}
          </Pressable>
          {detailsOpen ? (
            <AssignmentDetail timeline={assignment} showTitle={false} showAskInChat={false} />
          ) : null}
        </>
      ) : null}
      {transcript.omitted === 0 ? null : view.canLoadEarlier ? (
        <View style={{ paddingTop: space.x3, alignItems: 'center' }}>
          <Button
            testID="session-load-earlier"
            variant="text"
            label={t.sessionDetail.loadEarlier(transcript.omitted)}
            disabled={!online || view.earlierPending}
            onPress={view.loadEarlier}
          />
        </View>
      ) : (
        <SheetNote>{t.sessionDetail.omitted(transcript.omitted)}</SheetNote>
      )}
      {rows.length === 0 ? <SheetNote>{t.sessionDetail.empty}</SheetNote> : null}
    </>
  );
  const newest = (
    <>
      {role === 'assignment' && assignmentRead.error !== undefined ? (
        <View style={{ paddingHorizontal: space.x5 }}>
          <ReadFailure
            title={t.sessionDetail.assignmentFailed}
            detail={assignmentRead.error}
            onRetry={() => setAssignmentAttempt((attempt) => attempt + 1)}
            busy={online && assignmentRead.loading}
            disabled={!online}
          />
        </View>
      ) : null}
      <NativeSessionInputCards
        client={client}
        sessionId={id}
        pending={pendingInput}
        cwd={transcript.cwd}
        items={view.items}
        asker={t.sessionDetail.asker}
        onSettled={settleInput}
      />
      {chatLatestSpacer(latest, nativeSpacer)}
    </>
  );

  return (
    <View style={{ flex: 1 }}>
      <ChatTimelineFrame
        latest={latest}
        nativeSpacer={nativeSpacer}
        backgroundColor={theme.color.base}
        composer={
          <SessionComposer
            inputRef={composerInput}
            draftKey={hostDraftKey(hostId, 'session', id)}
            online={online}
            busy={busy}
            error={error}
            onStop={canStop ? stop : undefined}
            onSend={(text) => run({ kind: 'send', text })}
            model={model}
          />
        }
      >
        <ChatKeyboardTimeline
          latest={latest}
          chrome={chrome}
          composerHeight={composerHeight}
          viewportHeight={viewportHeight}
          ready={latest.ready || rows.length === 0}
          loading={!latest.ready && rows.length > 0}
          fadeColor={theme.color.base}
          compose={{
            enabled: online && role !== undefined && busy === undefined,
            hint: online && role !== undefined,
            onCompose: () => {
              jumpToLatest();
              composerInput.current?.focus();
            },
          }}
          list={(layout, pull) => (
            <ChatList
              key={key}
              {...initialScrollProps}
              ref={attachList}
              testID="session-transcript"
              data={data}
              keyExtractor={(row) => row.id}
              {...layout}
              {...latest.listProps}
              onScrollBeginDrag={(event: ScrollEvent) => {
                pull.onScrollBeginDrag(event);
                latest.listProps.onScrollBeginDrag();
              }}
              onScroll={(event: ScrollEvent) => {
                latest.listProps.onScroll(event);
                pull.onScroll(event);
              }}
              onScrollEndDrag={(event: ScrollEvent) => {
                latest.listProps.onScrollEndDrag(event);
                pull.onScrollEndDrag(event);
              }}
              onScrollToIndexFailed={latest.retry}
              scrollEventThrottle={android && !latest.ready ? 16 : 32}
              ListHeaderComponent={android ? newest : oldest}
              ListFooterComponent={android ? oldest : newest}
              renderItem={({ item: row }) => (
                <View style={timelineRowSpacing()}>
                  <SessionTranscriptRow
                    item={row.item}
                    id={`${id}:${row.index}`}
                    catalog={model.catalog}
                    native={role === 'native'}
                  />
                </View>
              )}
            />
          )}
        />
      </ChatTimelineFrame>
      <SessionHeader
        hostId={hostId}
        title={sessionTitle}
        pending={header.pending}
        cwd={transcript?.cwd}
        project={transcript?.project}
        engine={sessionEngineLabel(transcript?.currentTarget, transcript?.engine)}
        menu={menu}
        onHeight={setMeasuredHeaderHeight}
      />
      <SessionModelPicker control={model} />
    </View>
  );
}

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;

function SessionComposer({
  inputRef,
  draftKey,
  online,
  busy,
  error,
  onStop,
  onSend,
  model,
}: {
  inputRef: Ref<ComposerInput>;
  draftKey: string;
  busy: SessionCommand['kind'] | undefined;
  error: string | undefined;
  online: boolean;
  onStop: (() => void) | undefined;
  onSend(text: string): Promise<boolean>;
  model: ReturnType<typeof useSessionModelControl>;
}) {
  const [draft, setDraft, persistence] = useSourceDraft(draftKey);
  async function send() {
    const text = draft.trim();
    if (text === '' || model.saving !== undefined || model.visible) return;
    if ((await onSend(text)) && persistence.read() === draft) persistence.take(draft);
  }

  return (
    <Composer
      inputRef={inputRef}
      value={draft}
      disabled={!online || busy !== undefined}
      files={[]}
      canAttach={false}
      dictation="idle"
      canDictate={false}
      onChange={setDraft}
      onSend={() => void send()}
      onPick={() => {}}
      onRemove={() => {}}
      onDictate={() => {}}
      onStopDictation={() => {}}
      onCancelDictation={() => {}}
      above={
        error === undefined ? null : (
          <View style={{ paddingHorizontal: space.x3, paddingBottom: space.x2 }}>
            <Text accessibilityRole="alert" tone="danger" variant="meta">
              {error}
            </Text>
          </View>
        )
      }
      sessionControls={{
        blocksSend: model.visible || model.saving !== undefined,
        stopping: busy !== undefined || !online,
        onStop,
        model: <SessionModelLogo control={model} disabled={!online || busy !== undefined} />,
      }}
    />
  );
}

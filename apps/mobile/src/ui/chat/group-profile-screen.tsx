import { useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { View, type ViewInstance } from 'react-native';

import {
  canDisbandGroup,
  groupActions,
  groupInfo,
  loadGroupAssignments,
} from '../../host/group-channel';
import { readGroupDetailsEditable } from '@botharness/host-client/group-details';
import {
  readRemovableHumans,
  type RemovableHumans,
} from '@botharness/host-client/channel-human-removal';
import { useHostSession, useHostSnapshot } from '../../host/host-session';
import { pickAvatarImage } from '../../host/pick-avatar-image';
import { followConnection } from '../../host/follow-connection';
import { settleScoped, type Scoped } from '../../host/scoped-value';
import {
  loadChannelNickname,
  saveChannelNickname,
  useHumanIdentity,
} from '../../host/human-profile';
import { useMounted } from '../mounted';
import { sessionStopper } from '../../host/session-stop';
import { ChannelFilesTab } from './channel-files-tab';
import { GroupProfilePage } from './group-info';
import { profileTabMemory } from './native-profile-tab-memory';
import { useDesignTheme } from '../design/theme';
import { space } from '../design/tokens';
import { Text } from '../primitives/text';
import { useStrings } from '../strings';
import { useProfileFocused } from './profile-visibility';

export function GroupProfileScreen({
  id,
  hostId,
  onClose,
}: {
  id: string;
  hostId?: string | undefined;
  onClose?: () => void;
}) {
  const t = useStrings();
  const focused = useProfileFocused();

  const router = useRouter();
  const theme = useDesignTheme();
  const { client, saved } = useHostSession(hostId);
  const [openedOn, setOpenedOn] = useState(saved?.hostId);
  if (openedOn === undefined && saved?.hostId !== undefined) setOpenedOn(saved.hostId);
  const sourceChanged = (hostId ?? openedOn) !== saved?.hostId;
  const snapshot = useHostSnapshot(sourceChanged ? undefined : client, focused);
  const roster = snapshot.roster;
  const refused = snapshot.connection.status === 'refused';
  const info = useMemo(
    () => (sourceChanged ? undefined : groupInfo(roster, id ?? '')),
    [sourceChanged, roster, id],
  );
  const actions = useMemo(
    () =>
      sourceChanged || client === undefined || id === undefined
        ? undefined
        : groupActions(client, id),
    [sourceChanged, client, id],
  );
  const [loadedNickname, setNickname] = useState<Scoped<string | null>>();
  const latestSave = useRef(0);
  const scope = `${saved?.hostId}:${id}`;
  const nickname = loadedNickname?.scope === scope ? loadedNickname.value : undefined;
  const human = useHumanIdentity(sourceChanged ? undefined : client);
  const nicknameMount = useMounted<ViewInstance>(() => {
    let live = true;
    setNickname(undefined);
    if (sourceChanged || client === undefined || id === undefined) return;
    const unfollow = followConnection(client, () =>
      loadChannelNickname(client, id).then((value) => {
        if (live) setNickname({ scope, value });
      }),
    );
    return () => {
      live = false;
      unfollow();
    };
  }, [sourceChanged, client, id, scope]);
  const owner = canDisbandGroup(saved);
  const [details, setDetails] = useState<Scoped<boolean>>();
  const [detailsRead, setDetailsRead] = useState(0);
  const editDetails = owner || (details?.scope === scope && details.value);
  const detailsMount = useMounted<ViewInstance>(() => {
    let live = true;
    if (owner || sourceChanged || client === undefined || id === undefined) return;
    const unfollow = followConnection(client, () =>
      readGroupDetailsEditable(client, id).then((value) => {
        if (live) setDetails({ scope, value });
      }),
    );
    return () => {
      live = false;
      unfollow();
    };
  }, [owner, sourceChanged, client, id, scope, detailsRead]);
  const [removable, setRemovable] = useState<Scoped<RemovableHumans>>();
  const [removableRead, setRemovableRead] = useState(0);
  const people = (info?.people ?? []).map((person) => person.humanId).join('\n');
  const removableMount = useMounted<ViewInstance>(() => {
    let live = true;
    if (sourceChanged || client === undefined || id === undefined || !people.includes('\n')) return;
    const unfollow = followConnection(client, () =>
      readRemovableHumans(client, id, people.split('\n')).then((value) => {
        if (live) setRemovable({ scope, value });
      }),
    );
    return () => {
      live = false;
      unfollow();
    };
  }, [sourceChanged, client, id, scope, people, removableRead]);
  const humanMount = human.mount;
  const profileMount = useCallback(
    (node: ViewInstance | null) => {
      nicknameMount(node);
      humanMount(node);
      detailsMount(node);
      removableMount(node);
    },
    [nicknameMount, humanMount, detailsMount, removableMount],
  );
  const loadWork = useCallback(
    () =>
      client === undefined || id === undefined
        ? Promise.resolve([])
        : loadGroupAssignments(client, id),
    [client, id],
  );

  if (sourceChanged || info === undefined || actions === undefined || client === undefined)
    return (
      <View style={{ flex: 1, padding: space.x6, backgroundColor: theme.overlay.fill }}>
        {sourceChanged ? (
          <Text variant="support" tone="muted">
            {t.sourceChanged}
          </Text>
        ) : roster === undefined ? null : (
          <Text variant="support" tone="muted">
            {t.groupGone}
          </Text>
        )}
      </View>
    );

  const params = { id: info.channel.id, hostId: saved?.hostId };
  return (
    <View ref={profileMount} style={{ flex: 1 }}>
      <GroupProfilePage
        nickname={{
          value: nickname,
          name: human.identity?.displayName,
          save: async (next) => {
            const save = ++latestSave.current;
            const result = {
              scope: `${saved?.hostId}:${info.channel.id}`,
              value: await saveChannelNickname(client, info.channel.id, next),
            };
            if (save === latestSave.current)
              setNickname((current) => settleScoped(current, result));
          },
        }}
        key={`${saved?.hostId}:${info.channel.id}`}
        client={client}
        info={info}
        actions={actions}
        tabMemory={profileTabMemory}
        pickAvatar={pickAvatarImage}
        onClose={onClose ?? (() => router.back())}
        onOpenBot={(slug) =>
          router.push({
            pathname: '/bot/[slug]',
            params: { slug, hostId: saved?.hostId },
          })
        }
        editDetails={editDetails}
        onDetailsRefused={() => setDetailsRead((count) => count + 1)}
        {...(removable?.scope === scope ? { removablePeople: removable.value } : {})}
        onPersonRemoved={() => {
          setRemovableRead((count) => count + 1);
          void client.refresh().catch(() => undefined);
        }}
        {...(owner ? { onDisbanded: () => router.dismissAll() } : {})}
        {...(refused ? {} : { loadWork, stopper: sessionStopper(client, info.channel.id) })}
        onOpenAssignment={(assignment) => {
          if (assignment.botSlug === undefined) return;
          router.push({
            pathname: '/group/[id]/assignment/[session]',
            params: {
              ...params,
              slug: assignment.botSlug,
              session: assignment.sessionId,
            },
          });
        }}
        onChatBackground={() =>
          router.push({
            pathname: '/group/[id]/chat-background',
            params: { ...params, channelId: info.channel.id },
          })
        }
        onNotifications={() => router.push({ pathname: '/group/[id]/notifications', params })}
        files={
          saved && !refused
            ? (active, render) => (
                <ChannelFilesTab
                  client={client}
                  hostId={saved.hostId}
                  channelId={info.channel.id}
                  active={active && focused}
                >
                  {render}
                </ChannelFilesTab>
              )
            : undefined
        }
      />
    </View>
  );
}

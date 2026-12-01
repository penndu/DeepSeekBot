import { Stack } from 'expo-router';
import { useRef, useState, useSyncExternalStore } from 'react';
import { FlatList, Platform, View, type ViewInstance } from 'react-native';

import type { HostClient } from '@botharness/host-client/client';
import { useHostSnapshot } from '../../host/host-session';
import { space } from '../design/tokens';
import { Button } from '../primitives/button';
import { LoadingIndicator } from '../primitives/loading-indicator';
import { PullToRefresh } from '../primitives/pull-to-refresh';
import { SectionChoice, SectionChoiceDivider } from './section-choice';
import { KeyboardFormScroll } from '../primitives/keyboard-form';
import { Text } from '../primitives/text';
import { TextField } from '../primitives/text-field';
import { useStrings } from '../strings';
import { useMounted } from '../mounted';
import { createSectionFlow } from './conversation-sections';
import { ConversationSectionHeader } from './conversation-section-header';

export function ConversationSectionSheet({
  client,
  channelId,
  isCurrent,
  onClose,
}: {
  client: HostClient | undefined;
  channelId: string;
  isCurrent(): boolean;
  onClose(): void;
}) {
  const t = useStrings();
  const snapshot = useHostSnapshot(client);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const refreshingRef = useRef(false);
  const mounted = useRef(true);
  const mount = useMounted<ViewInstance>(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [flow] = useState(() =>
    createSectionFlow(
      client ?? {
        call: async () => {
          throw Error('missing Host');
        },
        refresh: async () => {},
      },
      channelId,
      () => mounted.current && isCurrent(),
    ),
  );
  const state = useSyncExternalStore(flow.subscribe, flow.getSnapshot);
  const current = isCurrent();
  const sections =
    current && snapshot.roster ? (snapshot.roster.arrangement?.sections ?? []) : undefined;
  const currentSectionId =
    sections?.find((section) => section.channelIds.includes(channelId))?.id ?? null;
  const choose = (section: { id: string | null; name: string }) => {
    if (!current || state.busy || sections === undefined) return;
    if (section.id === currentSectionId && !state.error) onClose();
    else void run(() => flow.choose(section));
  };
  const unavailable =
    !snapshot.roster && ['unreachable', 'refused', 'stopped'].includes(snapshot.connection.status);
  const close = () => {
    if (!state.busy) onClose();
  };
  const run = async (work: () => Promise<void>) => {
    await work();
    if (!mounted.current) return;
    const next = flow.getSnapshot();
    if (next.complete && !next.busy && !next.error && isCurrent()) onClose();
  };
  const error =
    !current || state.error === 'changed'
      ? t.conversationSection.changed
      : state.error === 'create'
        ? t.conversationSection.createFailed
        : state.error === 'assign'
          ? t.conversationSection.assignFailed
          : state.error === 'refresh'
            ? t.conversationSection.refreshFailed
            : loadFailed || unavailable
              ? t.conversationSection.loadFailed
              : undefined;
  const notice = error ? (
    <Text accessibilityRole="alert" tone="danger">
      {error}
    </Text>
  ) : null;
  const reload = async () => {
    if (!isCurrent() || !client || refreshingRef.current) return;
    refreshingRef.current = true;
    setRefreshing(true);
    setLoadFailed(false);
    try {
      await client.refresh();
    } catch {
      if (mounted.current) setLoadFailed(true);
    } finally {
      refreshingRef.current = false;
      if (mounted.current) setRefreshing(false);
    }
  };
  const submit = () => void run(() => (state.selected ? flow.retry() : flow.create(name)));
  const returnToList = () => {
    if (state.busy) return;
    setCreating(false);
    void reload();
  };
  return (
    <View ref={mount} style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          headerShown: Platform.OS !== 'android',
          headerBackVisible: false,
          title: creating ? t.conversationSection.create : t.rowActions.section,
          gestureEnabled: !state.busy,
        }}
      />
      <ConversationSectionHeader
        title={creating ? t.conversationSection.create : t.rowActions.section}
        leading={{
          label: creating ? t.back : t.close,
          icon: creating ? 'back' : 'close',
          disabled: state.busy,
          onPress: creating ? returnToList : close,
        }}
        trailing={{
          label: creating
            ? state.selected
              ? t.retry
              : t.conversationSection.submit
            : t.conversationSection.create,
          icon: creating ? 'check' : 'add',
          disabled: !current || state.busy || (creating && !state.selected && !name.trim()),
          onPress: creating
            ? submit
            : () => {
                flow.reset();
                setName('');
                setCreating(true);
              },
        }}
      />
      {creating ? (
        <KeyboardFormScroll
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ padding: space.x5, gap: space.x4 }}
        >
          {notice}
          {state.busy ? <LoadingIndicator accessibilityLabel={t.loading} /> : null}
          {state.selected ? (
            <Text>{state.selected.name}</Text>
          ) : (
            <TextField
              testID="section-name"
              accessibilityLabel={t.conversationSection.name}
              placeholder={t.conversationSection.name}
              value={name}
              onChangeText={setName}
              editable={!state.busy && current}
              autoFocus
              returnKeyType="done"
              onSubmitEditing={() => {
                if (!state.busy && current && name.trim()) submit();
              }}
            />
          )}
        </KeyboardFormScroll>
      ) : (
        <PullToRefresh
          refreshing={refreshing}
          onRefresh={() => {
            if (!state.busy) void reload();
          }}
        >
          {(pull) => (
            <FlatList
              {...pull}
              data={sections ?? []}
              keyExtractor={(section) => section.id}
              contentInsetAdjustmentBehavior="automatic"
              contentContainerStyle={{ padding: space.x5, gap: space.x3 }}
              ListHeaderComponent={
                <View style={{ gap: space.x4 }}>
                  <SectionChoice
                    title={t.conversationSection.unsectioned}
                    testID="section-unsectioned"
                    selected={sections !== undefined && currentSectionId === null}
                    onPress={
                      current && !state.busy && sections !== undefined
                        ? () => choose({ id: null, name: t.conversationSection.unsectioned })
                        : undefined
                    }
                  />
                  <SectionChoiceDivider />
                  {notice}
                  {state.busy ? <LoadingIndicator accessibilityLabel={t.loading} /> : null}
                  {state.selected && state.error ? (
                    <Button
                      label={`${t.retry}: ${state.selected.name}`}
                      busy={state.busy}
                      disabled={!current}
                      onPress={() => void run(flow.retry)}
                    />
                  ) : (loadFailed || unavailable) && current ? (
                    <Button label={t.retry} busy={refreshing} onPress={() => void reload()} />
                  ) : null}
                </View>
              }
              ListEmptyComponent={
                error ? (
                  <View />
                ) : (
                  <View style={{ paddingVertical: space.x6 }}>
                    {sections === undefined ? (
                      <LoadingIndicator accessibilityLabel={t.loading} />
                    ) : (
                      <Text variant="support" tone="muted">
                        {t.conversationSection.empty}
                      </Text>
                    )}
                  </View>
                )
              }
              renderItem={({ item }) => (
                <SectionChoice
                  title={item.name}
                  testID={`section-${item.id}`}
                  selected={item.id === currentSectionId}
                  onPress={current && !state.busy ? () => choose(item) : undefined}
                />
              )}
            />
          )}
        </PullToRefresh>
      )}
    </View>
  );
}

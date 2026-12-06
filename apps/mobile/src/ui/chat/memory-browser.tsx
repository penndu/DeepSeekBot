import { ReadFailure } from '../primitives/read-failure';
import { useCallback, useRef, useState } from 'react';
import type { MemoryFolderPage } from '@botharness/host-client/memory';
import { failureDetail } from '../../host/failure-detail';
import { Button } from '../primitives/button';
import { FlatList, View, useWindowDimensions } from 'react-native';

import { Pressable } from '../primitives/press';
import { type MemoryEntry, type PinnedMemory, type PinnedRole } from '../../host/bot-profile';
import { useDesignTheme } from '../design/theme';
import { edge, memoryGrid, radius, rowFill, space } from '../design/tokens';
import { useMounted } from '../mounted';
import { Text } from '../primitives/text';
import { SystemSymbol, type SystemSymbolProps } from '../primitives/system-symbol';
import { useStrings } from '../strings';
import { LoadingIndicator } from '../primitives/loading-indicator';

type Loaded<T> =
  | { status: 'loading' }
  | { status: 'ready'; value: T }
  | { status: 'failed'; error: string };

export function useLoad<T, N>(load: () => Promise<T>) {
  const [state, setState] = useState<Loaded<T>>({ status: 'loading' });
  const generation = useRef(0);
  const read = useCallback(() => {
    const current = ++generation.current;
    setState({ status: 'loading' });
    load().then(
      (value) => {
        if (current === generation.current) setState({ status: 'ready', value });
      },
      (error: unknown) => {
        if (current === generation.current)
          setState({ status: 'failed', error: failureDetail(error) });
      },
    );
  }, [load]);
  const mount = useMounted<N>(() => {
    read();
    return () => {
      generation.current++;
    };
  }, [read]);
  return { state, read, mount };
}

type Symbol = SystemSymbolProps['name'];

const SYMBOLS = {
  folder: { ios: 'folder.fill', android: 'folder' },
  text: { ios: 'doc.text', android: 'description' },
  image: { ios: 'photo', android: 'image' },
  data: { ios: 'curlybraces', android: 'data_object' },
  other: { ios: 'doc', android: 'draft' },
  soul: { ios: 'person.text.rectangle', android: 'badge' },
  coreMemory: { ios: 'brain', android: 'psychology' },
} as const satisfies Record<string, Symbol>;

const EXTENSIONS: Record<string, MemoryFileKind> = {
  md: 'text',
  markdown: 'text',
  txt: 'text',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  svg: 'image',
  json: 'data',
  yaml: 'data',
  yml: 'data',
  toml: 'data',
};

export type MemoryFileKind = 'text' | 'image' | 'data' | 'other';

export function memoryFileKind(name: string): MemoryFileKind {
  const dot = name.lastIndexOf('.');
  return dot <= 0 ? 'other' : (EXTENSIONS[name.slice(dot + 1).toLowerCase()] ?? 'other');
}

export function memorySymbol(entry: MemoryEntry): keyof typeof SYMBOLS {
  return entry.kind === 'folder' ? 'folder' : memoryFileKind(entry.name);
}

export function memoryColumns(width: number, largeText: boolean): number {
  if (largeText) return memoryGrid.largeColumns;
  return width >= memoryGrid.wide ? memoryGrid.wideColumns : memoryGrid.columns;
}

export function useMemoryColumns(): number {
  const theme = useDesignTheme();
  const { width } = useWindowDimensions();
  return memoryColumns(width, theme.largeText);
}

export function memoryGridRows<T>(entries: readonly T[], columns: number): T[][] {
  const rows: T[][] = [];
  for (let index = 0; index < entries.length; index += columns)
    rows.push(entries.slice(index, index + columns));
  return rows;
}

function MemoryTile({ entry, onOpen }: { entry: MemoryEntry; onOpen(entry: MemoryEntry): void }) {
  const t = useStrings();
  const theme = useDesignTheme();
  const symbol = memorySymbol(entry);
  const caption =
    entry.kind === 'folder' ? t.memoryItems(entry.count) : t.memoryKind[memoryFileKind(entry.name)];
  return (
    <Pressable
      testID={`memory-entry-${entry.path}`}
      accessibilityRole="button"
      accessibilityLabel={`${entry.name}, ${caption}`}
      onPress={() => onOpen(entry)}
      style={({ pressed }) => ({
        flex: 1,
        gap: space.x3,
        padding: space.x4,
        borderRadius: radius.lg,
        backgroundColor: pressed ? theme.layer.raised.pressed : theme.layer.raised.fill,
      })}
    >
      <SystemSymbol
        name={SYMBOLS[symbol]}
        size={memoryGrid.icon}
        color={symbol === 'folder' ? theme.color.accent : theme.color.muted}
      />
      <View style={{ gap: space.x1 }}>
        <Text numberOfLines={theme.largeText ? undefined : 1}>{entry.name}</Text>
        <Text variant="meta" tone="muted" numberOfLines={1}>
          {caption}
        </Text>
      </View>
    </Pressable>
  );
}

export function MemoryGridRow({
  entries,
  columns,
  onOpen,
}: {
  entries: readonly MemoryEntry[];
  columns: number;
  onOpen(entry: MemoryEntry): void;
}) {
  return (
    <View style={{ flexDirection: 'row', gap: memoryGrid.gap }}>
      {Array.from({ length: columns }, (_, index) => {
        const entry = entries[index];
        return entry === undefined ? (
          <View key={`gap:${index}`} style={rowFill} />
        ) : (
          <MemoryTile key={entry.path} entry={entry} onOpen={onOpen} />
        );
      })}
    </View>
  );
}

export function MemoryPinnedCards({
  pinned,
  onOpen,
}: {
  pinned: readonly PinnedMemory[];
  onOpen(entry: MemoryEntry): void;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  return (
    <View
      testID="memory-pinned"
      style={{ flexDirection: theme.largeText ? 'column' : 'row', gap: memoryGrid.gap }}
    >
      {pinned.map((file) => {
        const name = file.path.split('/').at(-1) ?? file.path;
        const caption = file.present ? t.memoryPinned[file.role] : t.memoryPinnedMissing;
        return (
          <Pressable
            key={file.role}
            testID={`memory-pinned-${file.role}`}
            accessibilityRole="button"
            accessibilityLabel={`${name}, ${caption}`}
            accessibilityState={{ disabled: !file.present }}
            disabled={!file.present}
            onPress={() => onOpen({ kind: 'file', name, path: file.path, role: file.role })}
            style={({ pressed }) => ({
              flex: theme.largeText ? undefined : 1,
              minHeight: theme.touch,
              gap: space.x3,
              padding: space.x5,
              borderRadius: radius.lg,
              backgroundColor: pressed ? theme.layer.raised.pressed : theme.layer.raised.fill,
            })}
          >
            <SystemSymbol
              name={SYMBOLS[file.role]}
              size={memoryGrid.icon}
              color={file.present ? theme.color.accent : theme.color.subtle}
            />
            <View style={{ gap: space.x1 }}>
              <Text strong tone={file.present ? 'fg' : 'muted'} numberOfLines={1}>
                {name}
              </Text>
              <Text variant="meta" tone="muted">
                {caption}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export function MemoryAbout({ role }: { role: PinnedRole }) {
  const t = useStrings();
  const theme = useDesignTheme();
  return (
    <View
      testID="memory-about"
      style={{
        borderLeftWidth: edge.focus,
        borderLeftColor: theme.color.border,
        paddingLeft: space.x4,
        paddingVertical: space.x1,
      }}
    >
      <Text variant="support" tone="muted" style={{ fontStyle: 'italic' }}>
        <Text strong tone="fg" style={{ fontStyle: 'italic' }}>
          {t.memoryAboutTitle}
        </Text>{' '}
        {t.memoryAbout[role]}
      </Text>
    </View>
  );
}

export function Status({
  state,
  onRetry,
}: {
  state: Exclude<Loaded<unknown>, { status: 'ready' }>;
  onRetry(): void;
}) {
  const t = useStrings();
  if (state.status === 'loading')
    return (
      <View style={{ padding: space.x6, alignItems: 'center' }}>
        <LoadingIndicator />
      </View>
    );
  return (
    <View style={{ padding: space.x5, gap: space.x3 }}>
      <ReadFailure title={t.profileFailed} detail={state.error} onRetry={onRetry} />
    </View>
  );
}

type FolderPages =
  | { status: 'loading' }
  | { status: 'failed'; error: string }
  | {
      status: 'ready';
      entries: MemoryEntry[];
      total: number;
      next?: string;
      more: 'idle' | 'loading' | { error: string };
    };

export function useMemoryFolderPages<N>(load: (cursor?: string) => Promise<MemoryFolderPage>) {
  const [state, setState] = useState<FolderPages>({ status: 'loading' });
  const generation = useRef(0);
  const busy = useRef(false);
  const read = useCallback(() => {
    const current = ++generation.current;
    busy.current = false;
    setState({ status: 'loading' });
    load().then(
      (page) => {
        if (current !== generation.current) return;
        setState({
          status: 'ready',
          entries: page.entries,
          total: page.total,
          ...(page.nextCursor === undefined ? {} : { next: page.nextCursor }),
          more: 'idle',
        });
      },
      (error: unknown) => {
        if (current === generation.current)
          setState({ status: 'failed', error: failureDetail(error) });
      },
    );
  }, [load]);
  const more = useCallback(() => {
    if (state.status !== 'ready' || state.next === undefined || busy.current) return;
    const current = generation.current;
    const cursor = state.next;
    busy.current = true;
    setState({ ...state, more: 'loading' });
    load(cursor).then(
      (page) => {
        if (current !== generation.current) return;
        busy.current = false;
        setState((latest) => {
          if (latest.status !== 'ready' || latest.next !== cursor) return latest;
          return {
            status: 'ready',
            entries: latest.entries.concat(page.entries),
            total: page.total,
            ...(page.nextCursor === undefined ? {} : { next: page.nextCursor }),
            more: 'idle',
          };
        });
      },
      (error: unknown) => {
        if (current !== generation.current) return;
        busy.current = false;
        setState((latest) =>
          latest.status === 'ready' ? { ...latest, more: { error: failureDetail(error) } } : latest,
        );
      },
    );
  }, [load, state]);
  const mount = useMounted<N>(() => {
    read();
    return () => {
      generation.current++;
    };
  }, [read]);
  return { state, read, more, mount };
}

function FolderFooter({ state, onMore }: { state: FolderPages; onMore(): void }) {
  const t = useStrings();
  if (state.status !== 'ready' || state.next === undefined) return null;
  if (state.more === 'loading')
    return (
      <View testID="memory-folder-loading-more" style={{ padding: space.x5, alignItems: 'center' }}>
        <LoadingIndicator />
      </View>
    );
  if (state.more !== 'idle')
    return (
      <View style={{ paddingVertical: space.x5 }}>
        <ReadFailure title={t.profileFailed} detail={state.more.error} onRetry={onMore} />
      </View>
    );
  return (
    <View style={{ paddingTop: space.x3, alignItems: 'center' }}>
      <Button
        testID="memory-folder-more"
        variant="text"
        label={t.memoryFolderMore(Math.max(0, state.total - state.entries.length))}
        onPress={onMore}
      />
    </View>
  );
}

export function MemoryFolderView({
  load,
  onOpen,
}: {
  load: (cursor?: string) => Promise<MemoryFolderPage>;
  onOpen(entry: MemoryEntry): void;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const columns = useMemoryColumns();
  const { state, read, more, mount } = useMemoryFolderPages<FlatList<MemoryEntry[]>>(load);
  const entries = state.status === 'ready' ? state.entries : [];
  return (
    <FlatList
      ref={mount}
      testID="memory-folder"
      data={memoryGridRows(entries, columns)}
      keyExtractor={(row) => row[0]!.path}
      style={{ flex: 1, backgroundColor: theme.overlay.fill }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: space.x5, gap: memoryGrid.gap }}
      initialNumToRender={12}
      windowSize={7}
      onEndReachedThreshold={1.5}
      onEndReached={more}
      renderItem={({ item }) => <MemoryGridRow entries={item} columns={columns} onOpen={onOpen} />}
      ListFooterComponent={<FolderFooter state={state} onMore={more} />}
      ListEmptyComponent={
        state.status === 'ready' ? (
          <Text variant="support" tone="muted" style={{ padding: space.x5 }}>
            {t.memoryEmptyFolder}
          </Text>
        ) : (
          <Status state={state} onRetry={read} />
        )
      }
    />
  );
}

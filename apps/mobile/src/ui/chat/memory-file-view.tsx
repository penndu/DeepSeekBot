import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { Lexer } from 'marked';
import { FlatList, View, type ViewInstance } from 'react-native';

import type { HostClient } from '@botharness/host-client/client';
import type { MemoryPreviewIO } from '../../host/memory-preview';
import type { PinnedRole } from '../../host/bot-profile';
import type { MemoryFile } from '@botharness/host-protocol/wire';
import { useDesignTheme } from '../design/theme';
import { space } from '../design/tokens';
import { Text } from '../primitives/text';
import { useStrings } from '../strings';
import { MemoryAbout, useLoad, Status } from './memory-browser';
import { MemoryMarkdownBlock } from './memory-markdown';
import { MemoryPreviewImage } from './memory-preview-image';
import { Button } from '../primitives/button';
import { fileSize } from './message-attachments';
import { createMemoryVisibility, MemoryVisibility } from './memory-visibility';

export function MemoryFileView({
  load,
  preview,
  role,
  notice,
  onShareFull,
}: {
  load: () => Promise<MemoryFile | undefined>;
  onShareFull?: ((size: number) => Promise<void>) | undefined;
  preview?: { client: HostClient; io: MemoryPreviewIO; slug: string; path: string };
  role?: PinnedRole | undefined;
  notice?: ReactNode;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const { state, read, mount } = useLoad<MemoryFile | undefined, ViewInstance>(load);
  const frame = useRef<ViewInstance | null>(null);
  const visibility = useMemo(() => createMemoryVisibility(() => frame.current), []);
  const attach = useCallback(
    (node: ViewInstance | null) => {
      frame.current = node;
      mount(node);
    },
    [mount],
  );
  const file = state.status === 'ready' ? state.value : undefined;
  const [sharing, setSharing] = useState(false);
  const [shareFailure, setShareFailure] = useState<string>();
  const truncated =
    file?.truncated === true ? (
      <View testID="memory-truncated" style={{ gap: space.x2, alignItems: 'flex-start' }}>
        <Text variant="support" tone="muted">
          {t.memoryTruncated(
            fileSize(new TextEncoder().encode(file.body).length),
            fileSize(file.size ?? 0),
          )}
        </Text>
        {onShareFull === undefined ? null : (
          <Button
            label={t.memoryShareFull}
            variant="text"
            disabled={sharing}
            testID="memory-share-full"
            onPress={() => {
              setSharing(true);
              setShareFailure(undefined);
              onShareFull(file.size ?? 0)
                .catch((error: unknown) =>
                  setShareFailure(error instanceof Error ? error.message : 'failed'),
                )
                .finally(() => setSharing(false));
            }}
          />
        )}
        {shareFailure === undefined ? null : (
          <Text variant="support" tone="danger" testID="memory-share-full-failed">
            {t.memoryShareFullFailed(shareFailure)}
          </Text>
        )}
      </View>
    ) : null;
  const markdown = preview === undefined ? undefined : file?.markdown;
  const rendered = markdown?.status === 'ready';
  const blocks = useMemo(
    () =>
      rendered
        ? Lexer.lex(markdown.body, { gfm: true }).filter(
            (token) => token.type !== 'space' && token.type !== 'def',
          )
        : [],
    [rendered, markdown?.body],
  );
  const content =
    state.status !== 'ready' ? (
      <Status state={state} onRetry={read} />
    ) : file === undefined ? (
      <Text variant="support" tone="muted">
        {t.memoryMissing}
      </Text>
    ) : file.image && preview ? (
      <MemoryPreviewImage
        key={`${file.path}:${file.image.source}:${file.image.revision}`}
        {...preview}
        version={file.image}
        onRefresh={read}
      />
    ) : rendered && preview && markdown ? null : markdown && markdown.status !== 'ready' ? (
      <Text variant="support" tone="muted">
        {t.memoryImageError(`memory-image-${markdown.status}`)}
      </Text>
    ) : file.binary === true ? (
      <Text variant="support" tone="muted">
        {t.memoryBinary}
      </Text>
    ) : file.body.trim() === '' ? (
      <Text variant="support" tone="muted">
        {t.memoryEmptyFile}
      </Text>
    ) : (
      <Text selectable>{file.body}</Text>
    );
  return (
    <View
      ref={attach}
      collapsable={false}
      onLayout={() => visibility.notify()}
      style={{ flex: 1, backgroundColor: theme.overlay.fill }}
    >
      <MemoryVisibility value={visibility}>
        <FlatList
          contentInsetAdjustmentBehavior="automatic"
          data={blocks}
          keyExtractor={(_token, index) => String(index)}
          onScroll={() => visibility.notify()}
          onContentSizeChange={() => visibility.notify()}
          scrollEventThrottle={16}
          refreshing={false}
          onRefresh={read}
          contentContainerStyle={{ padding: space.x5, gap: space.x4 }}
          ListHeaderComponent={
            role === undefined && notice === undefined && truncated === null ? undefined : (
              <View style={{ gap: space.x4 }}>
                {notice}
                {truncated}
                {role === undefined ? null : <MemoryAbout role={role} />}
              </View>
            )
          }
          ListEmptyComponent={
            content === null ? (
              <Text variant="support" tone="muted">
                {t.memoryEmptyFile}
              </Text>
            ) : (
              content
            )
          }
          renderItem={({ item, index }) =>
            preview && markdown ? (
              <View
                key={`${file?.path}:${markdown.revision}:${index}`}
                style={{
                  paddingHorizontal: space.x3,
                }}
              >
                <MemoryMarkdownBlock
                  tokens={[item]}
                  {...preview}
                  document={markdown}
                  onRefresh={read}
                />
              </View>
            ) : undefined
          }
        />
      </MemoryVisibility>
    </View>
  );
}

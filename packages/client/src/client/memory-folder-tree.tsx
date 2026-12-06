import { useState, type ReactElement } from 'react';
import type { MemoryFolderEntry, MemoryFolderPage, MemoryStandingUsage } from './bridge.js';
import { Button } from './ds/button.js';
import { Note } from './ds/note.js';
import type { BotHarnessTranslate } from './locale.js';
import type { MemoryFileCommands } from './memory-file-actions.js';
import { MemoryFileTree } from './memory-file-tree.js';
import type { MemoryFileNode } from './memory-file-tree-model.js';
import { useMountedResource } from './mounted-resource.js';

export type MemoryFolderLoad = (folder: string, cursor?: string) => Promise<MemoryFolderPage>;

type FolderPages =
  | { status: 'loading' }
  | { status: 'failed'; error: string }
  | {
      status: 'ready';
      entries: MemoryFolderEntry[];
      total: number;
      next?: string;
      more: 'idle' | 'loading' | { error: string };
    };

function message(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure);
}

function ready(page: MemoryFolderPage): FolderPages {
  return {
    status: 'ready',
    entries: page.entries,
    total: page.total,
    ...(page.nextCursor === undefined ? {} : { next: page.nextCursor }),
    more: 'idle',
  };
}

export function memoryFolderNodes(
  entries: readonly MemoryFolderEntry[],
  pinned: readonly string[] = [],
): MemoryFileNode[] {
  const rank = (entry: MemoryFolderEntry): number => {
    const index = entry.kind === 'file' ? pinned.indexOf(entry.path) : -1;
    return index < 0 ? pinned.length : index;
  };
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((left, right) => rank(left.entry) - rank(right.entry) || left.index - right.index)
    .map(({ entry }) => ({
      name: entry.name,
      path: entry.path,
      kind: entry.kind === 'folder' ? 'directory' : 'file',
      children: [],
    }));
}

function FolderFooter({
  state,
  onMore,
  t,
}: {
  state: FolderPages;
  onMore(): void;
  t: BotHarnessTranslate;
}): ReactElement | null {
  if (state.status === 'loading') return <Note inset>{t('memory.loading')}</Note>;
  if (state.status === 'failed')
    return (
      <Note inset>
        {t('memory.loadFailed')}: {state.error}
      </Note>
    );
  if (state.next === undefined) return null;
  return (
    <div className="bh-memory-folder-more">
      {typeof state.more === 'object' ? (
        <Note inset>
          {t('memory.loadFailed')}: {state.more.error}
        </Note>
      ) : null}
      <Button variant="ghost" size="sm" disabled={state.more === 'loading'} onClick={onMore}>
        {t('memory.folderMore', { count: Math.max(0, state.total - state.entries.length) })}
      </Button>
    </div>
  );
}

function LazyFolder({
  node,
  state,
  request,
  more,
  render,
  t,
}: {
  node: MemoryFileNode;
  state: FolderPages | undefined;
  request(path: string): void;
  more(path: string): void;
  render(nodes: readonly MemoryFileNode[]): ReactElement[];
  t: BotHarnessTranslate;
}): ReactElement {
  const mount = useMountedResource<HTMLDivElement>(() => {
    if (state === undefined) request(node.path);
  }, [node.path, state === undefined]);
  return (
    <div ref={mount} data-memory-folder={node.path}>
      {state?.status === 'ready' ? render(memoryFolderNodes(state.entries)) : null}
      <FolderFooter state={state ?? { status: 'loading' }} onMore={() => more(node.path)} t={t} />
    </div>
  );
}

export function MemoryFolderTree({
  root,
  load,
  standing = [],
  actions,
  botSlug,
  selectedPath,
  onSelect,
  t,
}: {
  root: MemoryFolderPage;
  load: MemoryFolderLoad;
  standing?: readonly MemoryStandingUsage[];
  actions?: MemoryFileCommands;
  botSlug?: string | undefined;
  selectedPath: string | undefined;
  onSelect: ((path: string) => void) | undefined;
  t: BotHarnessTranslate;
}): ReactElement {
  const [folders, setFolders] = useState<{
    root: MemoryFolderPage;
    pages: ReadonlyMap<string, FolderPages>;
  }>(() => ({ root, pages: new Map([['', ready(root)]]) }));
  let pages = folders.pages;
  if (folders.root !== root) {
    const shown = folders.pages.get('');
    const unchanged =
      shown?.status === 'ready' &&
      folders.root.head === root.head &&
      shown.total === root.total &&
      root.entries.every(
        (entry, index) =>
          shown.entries[index]?.path === entry.path && shown.entries[index]?.kind === entry.kind,
      );
    pages = unchanged ? folders.pages : new Map([['', ready(root)]]);
    setFolders({ root, pages });
  }

  const update = (path: string, change: (current: FolderPages | undefined) => FolderPages) =>
    setFolders((current) => {
      if (current.root !== root) return current;
      const next = new Map(current.pages);
      next.set(path, change(current.pages.get(path)));
      return { ...current, pages: next };
    });

  const request = (path: string): void => {
    update(path, () => ({ status: 'loading' }));
    void load(path).then(
      (page) => update(path, () => ready(page)),
      (failure: unknown) => update(path, () => ({ status: 'failed', error: message(failure) })),
    );
  };

  const more = (path: string): void => {
    const state = pages.get(path);
    if (state?.status !== 'ready' || state.next === undefined || state.more === 'loading') return;
    const cursor = state.next;
    update(path, (current) =>
      current?.status === 'ready' ? { ...current, more: 'loading' } : (current ?? state),
    );
    void load(path, cursor).then(
      (page) =>
        update(path, (current) =>
          current?.status === 'ready' && current.next === cursor
            ? ready({
                ...page,
                entries: [...current.entries, ...page.entries],
              })
            : (current ?? state),
        ),
      (failure: unknown) =>
        update(path, (current) =>
          current?.status === 'ready'
            ? { ...current, more: { error: message(failure) } }
            : (current ?? state),
        ),
    );
  };

  const top = pages.get('') ?? ready(root);
  return (
    <MemoryFileTree
      nodes={memoryFolderNodes(
        top.status === 'ready' ? top.entries : root.entries,
        standing.map((usage) => usage.path),
      )}
      footer={<FolderFooter state={top} onMore={() => more('')} t={t} />}
      folderChildren={(node, render) => (
        <LazyFolder
          key={node.path}
          node={node}
          state={pages.get(node.path)}
          request={request}
          more={more}
          render={render}
          t={t}
        />
      )}
      standing={standing}
      {...(actions === undefined ? {} : { actions })}
      botSlug={botSlug}
      selectedPath={selectedPath}
      onSelect={onSelect}
      t={t}
    />
  );
}

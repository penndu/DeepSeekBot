import { describe, expect, it } from 'vitest';
import type { ConversationMessage } from '@botharness/host-client/conversation';
import { createSourceDrafts, hostDraftKey } from '../src/host/source-drafts';
import {
  createComposerDrafts,
  keepFileReference,
  replyTargetLost,
  withoutReply,
  type ComposerExtras,
  type SavedFile,
} from '../src/host/composer-drafts';
import { quoteMention } from '../src/ui/chat/mention-draft';
import type { PickedFile } from '../src/host/pick-files';

const reply: ConversationMessage = {
  id: 'm-2',
  at: '2026-12-01T10:00:00.000Z',
  author: 'bot',
  bot: 'ada',
  body: 'Ship it?',
  attachments: [],
  delivery: 'committed',
};
const restoreFile = (file: SavedFile): PickedFile => ({
  id: 'restored',
  ...file,
  read: async () => new Blob(),
});

function disk() {
  let saved: Record<string, string> = {};
  return {
    read: async () => saved,
    write: (value: Record<string, string>) => {
      saved = { ...value };
    },
  };
}

async function open(storage: ReturnType<typeof disk>) {
  const texts = createSourceDrafts(storage);
  await texts.ready;
  return {
    texts,
    extras: createComposerDrafts(texts, {
      keep: keepFileReference,
      restore: restoreFile,
      sweep() {},
    }),
  };
}

const key = hostDraftKey('host', 'channel', 'group');

describe('composer drafts', () => {
  it('restores the reply target and its mention together after a restart', async () => {
    const storage = disk();
    const first = await open(storage);
    const quoted = quoteMention('', [], 'ada', 'Ada', reply.id);
    first.texts.set(key, quoted.value + 'yes');
    const pasted: PickedFile = {
      id: 'p',
      kind: 'image',
      uri: 'data:image/png;base64,AA',
      name: 'pasted.png',
      read: async () => new Blob(),
    };
    const photo: PickedFile = {
      id: 'f',
      kind: 'image',
      uri: 'file:///cache/photo.jpg',
      name: 'photo.jpg',
      read: async () => new Blob(),
    };
    const draft: ComposerExtras = {
      mentions: quoted.mentions,
      skills: [],
      files: [pasted, photo],
      reply,
    };
    first.extras.set(key, draft);
    expect(first.extras.get(key)).toBe(draft);

    const reopened = await open(storage);
    expect(reopened.texts.get(key)).toBe('@Ada yes');
    const restored = reopened.extras.get(key);
    expect(restored.reply).toMatchObject({ id: 'm-2', bot: 'ada', body: 'Ship it?' });
    expect(restored.mentions).toEqual([
      { botSlug: 'ada', label: 'Ada', start: 0, end: 4, quotedFrom: 'm-2' },
    ]);
    expect(restored.files.map((file) => [file.name, file.uri])).toEqual([
      ['photo.jpg', 'file:///cache/photo.jpg'],
    ]);
    expect(reopened.extras.get(hostDraftKey('host', 'channel', 'other')).reply).toBeUndefined();
  });

  it('drops a restored mention whose text no longer matches the draft', async () => {
    const storage = disk();
    const first = await open(storage);
    first.texts.set(key, '@Ada hi');
    first.extras.set(key, {
      mentions: [{ botSlug: 'ada', label: 'Ada', start: 0, end: 4 }],
      skills: [],
      files: [],
      reply: undefined,
    });
    first.texts.set(key, 'Ada hi');
    const reopened = await open(storage);
    expect(reopened.extras.get(key).mentions).toEqual([]);
  });

  it('drops the reply and only its inserted mention when the target is gone', () => {
    const typed = quoteMention(
      'ping @Bea',
      [{ botSlug: 'bea', label: 'Bea', start: 5, end: 9 }],
      'ada',
      'Ada',
      reply.id,
    );
    const next = withoutReply(typed.value, {
      mentions: typed.mentions,
      skills: [],
      files: [],
      reply,
    });
    expect(next.draft).toBe('ping @Bea');
    expect(next.extras.reply).toBeUndefined();
    expect(next.extras.mentions).toEqual([{ botSlug: 'bea', label: 'Bea', start: 5, end: 9 }]);
  });

  it('treats a reply target as lost only when the loaded history should contain it', () => {
    const live = { status: 'live' as const, fromCache: false, hasOlder: false, messages: [] };
    expect(replyTargetLost(reply, live)).toBe(true);
    expect(replyTargetLost(reply, { ...live, messages: [reply] })).toBe(false);
    expect(replyTargetLost(reply, { ...live, status: 'opening' })).toBe(false);
    expect(replyTargetLost(reply, { ...live, fromCache: true })).toBe(false);
    const newer = { ...reply, id: 'm-9', at: '2026-12-02T00:00:00.000Z' };
    expect(replyTargetLost(reply, { ...live, hasOlder: true, messages: [newer] })).toBe(false);
    const older = { ...reply, id: 'm-1', at: '2026-11-30T00:00:00.000Z' };
    expect(replyTargetLost(reply, { ...live, hasOlder: true, messages: [older, newer] })).toBe(
      true,
    );
  });
});

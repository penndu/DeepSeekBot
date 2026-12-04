import type {
  ConversationMessage,
  ConversationTimelineSnapshot,
} from '@botharness/host-client/conversation';
import {
  dropQuotedMentions,
  type SelectedMention,
} from '../../../../packages/client/src/client/mentions';
import type { SelectedSkill } from '../../../../packages/client/src/client/skill-refs';
import type { PickedFile } from './pick-files';

export interface ComposerExtras {
  readonly mentions: SelectedMention[];
  readonly skills: SelectedSkill[];
  readonly files: PickedFile[];
  readonly reply: ConversationMessage | undefined;
}

export interface SavedFile {
  kind: 'image' | 'file';
  uri: string;
  name: string;
  stored?: string;
}

export interface DraftFiles {
  keep(file: PickedFile): SavedFile | undefined;
  restore(file: SavedFile): PickedFile | undefined;
  sweep(stored: ReadonlySet<string>): void;
}

export interface ComposerDraftText {
  get(key: string): string;
  set(key: string, value: string): void;
  keys(): string[];
}

export const keepFileReference = (file: PickedFile): SavedFile | undefined =>
  file.uri.startsWith('data:') ? undefined : { kind: file.kind, uri: file.uri, name: file.name };

export const emptyComposerExtras: ComposerExtras = {
  mentions: [],
  skills: [],
  files: [],
  reply: undefined,
};

export const composerExtrasKey = (draftKey: string) =>
  JSON.stringify([...(JSON.parse(draftKey) as unknown[]), 'composer']);

const record = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
const text = (value: unknown): value is string => typeof value === 'string';
const offset = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

function savedReply(message: ConversationMessage): Partial<ConversationMessage> {
  return {
    id: message.id,
    at: message.at,
    author: message.author,
    ...(message.bot === undefined ? {} : { bot: message.bot }),
    ...(message.person === undefined ? {} : { person: message.person }),
    body: message.body,
    attachments: message.attachments,
    delivery: message.delivery,
  };
}

export function serializeComposerExtras(
  extras: ComposerExtras,
  keep: (file: PickedFile) => SavedFile | undefined = keepFileReference,
): string {
  const mentions = extras.mentions.flatMap((mention) =>
    mention.kind === 'all-bots' ? [] : [mention],
  );
  const files = extras.files.flatMap((file): SavedFile[] => {
    const saved = keep(file);
    return saved === undefined ? [] : [saved];
  });
  if (
    mentions.length === 0 &&
    extras.skills.length === 0 &&
    files.length === 0 &&
    extras.reply === undefined
  )
    return '';
  return JSON.stringify({
    version: 1,
    mentions,
    skills: extras.skills,
    files,
    reply: extras.reply === undefined ? null : savedReply(extras.reply),
  });
}

export function parseComposerExtras(
  raw: string,
  draft: string,
  restoreFile: (file: SavedFile) => PickedFile | undefined,
): ComposerExtras {
  if (raw === '') return emptyComposerExtras;
  let source: Record<string, unknown> | undefined;
  try {
    source = record(JSON.parse(raw));
  } catch {
    source = undefined;
  }
  if (source?.['version'] !== 1) return emptyComposerExtras;
  const fits = (token: Record<string, unknown>, marker: string, label: unknown) =>
    offset(token['start']) &&
    offset(token['end']) &&
    text(label) &&
    draft.slice(token['start'], token['end']) === marker + label;
  const mentions = list(source['mentions']).flatMap((entry): SelectedMention[] => {
    const token = record(entry);
    if (token === undefined || !text(token['botSlug']) || !fits(token, '@', token['label']))
      return [];
    const quotedFrom = token['quotedFrom'];
    return [
      {
        botSlug: token['botSlug'],
        label: token['label'] as string,
        start: token['start'] as number,
        end: token['end'] as number,
        ...(text(quotedFrom) ? { quotedFrom } : {}),
      },
    ];
  });
  const skills = list(source['skills']).flatMap((entry): SelectedSkill[] => {
    const token = record(entry);
    const owner = record(token?.['owner']);
    if (token === undefined || owner === undefined || !fits(token, '/', token['name'])) return [];
    const kind = owner['kind'];
    const parsed: SelectedSkill['owner'] | undefined =
      kind === 'host'
        ? { kind }
        : kind === 'bot' && text(owner['botSlug'])
          ? { kind, botSlug: owner['botSlug'] }
          : kind === 'workspace' && text(owner['workspaceId']) && text(owner['name'])
            ? { kind, workspaceId: owner['workspaceId'], name: owner['name'] }
            : undefined;
    return parsed === undefined
      ? []
      : [
          {
            name: token['name'] as string,
            owner: parsed,
            start: token['start'] as number,
            end: token['end'] as number,
          },
        ];
  });
  const files = list(source['files']).flatMap((entry): PickedFile[] => {
    const file = record(entry);
    if (
      file === undefined ||
      (file['kind'] !== 'image' && file['kind'] !== 'file') ||
      !text(file['uri']) ||
      !text(file['name'])
    )
      return [];
    const stored = file['stored'];
    const restored = restoreFile({
      kind: file['kind'],
      uri: file['uri'],
      name: file['name'],
      ...(text(stored) ? { stored } : {}),
    });
    return restored === undefined ? [] : [restored];
  });
  const saved = record(source['reply']);
  const reply =
    saved !== undefined &&
    text(saved['id']) &&
    text(saved['at']) &&
    text(saved['body']) &&
    (saved['author'] === 'human' ||
      saved['author'] === 'person' ||
      saved['author'] === 'bot' ||
      saved['author'] === 'system')
      ? ({
          ...saved,
          attachments: list(saved['attachments']),
          delivery: text(saved['delivery']) ? saved['delivery'] : 'committed',
        } as ConversationMessage)
      : undefined;
  return { mentions, skills, files, reply };
}

export function replyTargetLost(
  reply: ConversationMessage,
  snapshot: Pick<ConversationTimelineSnapshot, 'status' | 'fromCache' | 'messages' | 'hasOlder'>,
): boolean {
  if (snapshot.status !== 'live' || snapshot.fromCache) return false;
  if (snapshot.messages.some((message) => message.id === reply.id)) return false;
  if (!snapshot.hasOlder) return true;
  let oldest: string | undefined;
  for (const message of snapshot.messages)
    if (oldest === undefined || message.at < oldest) oldest = message.at;
  return oldest !== undefined && reply.at >= oldest;
}

export function withoutReply(
  draft: string,
  extras: ComposerExtras,
): { draft: string; extras: ComposerExtras } {
  const reply = extras.reply;
  if (reply === undefined) return { draft, extras };
  const kept = dropQuotedMentions(draft, extras.mentions, (id) => id !== reply.id);
  const removed = draft.length - kept.value.length;
  const cut = extras.mentions.find((mention) => mention.quotedFrom === reply.id)?.start;
  const skills =
    cut === undefined
      ? extras.skills
      : extras.skills.map((skill) =>
          skill.start > cut
            ? { ...skill, start: skill.start - removed, end: skill.end - removed }
            : skill,
        );
  return {
    draft: kept.value,
    extras: { ...extras, mentions: kept.mentions, skills, reply: undefined },
  };
}

function storedNames(raw: string): string[] {
  try {
    return list(record(JSON.parse(raw))?.['files']).flatMap((entry) => {
      const stored = record(entry)?.['stored'];
      return text(stored) ? [stored] : [];
    });
  } catch {
    return [];
  }
}

export function createComposerDrafts(texts: ComposerDraftText, files: DraftFiles) {
  const live = new Map<string, { raw: string; value: ComposerExtras }>();
  const restoreFile = (file: SavedFile) => files.restore(file);
  return {
    sweepFiles() {
      const kept = new Set<string>();
      for (const key of texts.keys())
        if (key.endsWith(',"composer"]'))
          for (const name of storedNames(texts.get(key))) kept.add(name);
      files.sweep(kept);
    },
    get(draftKey: string): ComposerExtras {
      const raw = texts.get(composerExtrasKey(draftKey));
      const known = live.get(draftKey);
      if (known?.raw === raw) return known.value;
      const value = parseComposerExtras(raw, texts.get(draftKey), restoreFile);
      live.set(draftKey, { raw, value });
      return value;
    },
    set(draftKey: string, value: ComposerExtras) {
      const raw = serializeComposerExtras(value, (file) => files.keep(file));
      live.set(draftKey, { raw, value });
      texts.set(composerExtrasKey(draftKey), raw);
    },
  };
}

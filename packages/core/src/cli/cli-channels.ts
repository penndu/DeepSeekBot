export { CHANNEL_OPTIONS } from '../kernel/cli-option-spec.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import type { BotCreateCliIo } from './bot-create-cli.js';
import { CliLiveError } from './cli-live-error.js';
import type { connectLiveHost } from './cli-live.js';

export const CHANNEL_COMMANDS = [
  {
    command: 'channel',
    description: 'read a group Channel and its current fingerprint',
  },
  {
    command: 'channel-media-target',
    description: 'acquire authorized source media and resolve its Host file target',
  },
  {
    command: 'channel-media-download',
    description: 'download authorized source media to a new local --out file',
  },
  {
    command: 'channel-rename',
    description: 'rename a Channel; renaming a Bot DM renames the Bot',
  },
  {
    command: 'group-avatar-set',
    description: 'set a group avatar from a PNG, JPEG or WebP file, or clear it',
  },
  { command: 'group-invite', description: 'invite a Bot into a group Channel' },
  {
    command: 'group-member-picker',
    description: 'list eligible Humans and Bots for a new or existing Group',
  },
  {
    command: 'group-members-add',
    description: 'add Humans and invite Bots from a JSON target array on stdin',
  },
  {
    command: 'group-invite-cancel',
    description: 'cancel a pending group invitation',
  },
  {
    command: 'group-join-decide',
    description: "accept or decline a Bot's request to join a group",
  },
  {
    command: 'group-member-remove',
    description: 'remove a Bot from a group Channel',
  },
  {
    command: 'group-send-review',
    description: 'read Group send review; --accept enables and --off disables it',
  },
  {
    command: 'group-wake-policies',
    description: "read each group member's wake policy",
  },
  {
    command: 'group-wake-set',
    description: "set or reset one group member's wake policy",
  },
  {
    command: 'group-delete',
    description: 'disband a group and delete its messages; needs --confirm',
  },
  {
    command: 'channel-history',
    description: 'list deleted groups whose history can still be purged',
  },
  {
    command: 'channel-history-sources',
    description: "page a Channel's purgeable Source Events",
  },
  {
    command: 'channel-journal',
    description: "page a Channel's message journal through a revision",
  },
  {
    command: 'channel-files',
    description: "page a Channel's messages with files, newest first",
  },
  {
    command: 'channel-changes',
    description: 'list what changed in a Channel since a change cursor, or the current cursor',
  },
  {
    command: 'channel-list-changes',
    description:
      'list the Channels whose summary changed since a change cursor, or the current cursor',
  },
  {
    command: 'channel-timeline',
    description: "page a Channel's Human timeline by cursor or anchor",
  },
  {
    command: 'channel-mark-read',
    description: 'mark a Channel read through one message',
  },
  {
    command: 'channel-mark-all-read',
    description: "mark every Channel read, or only one Channel or one Bot's Channels",
  },
  {
    command: 'channel-react',
    description: 'add or remove your emoji reaction on one Channel message',
  },
  {
    command: 'channel-search',
    description: "search a Channel's messages, newest first",
  },
  {
    command: 'message-search',
    description: 'search messages across every Channel you can see, newest first',
  },
  {
    command: 'channel-unread',
    description: 'list unread message counts per Channel',
  },
  {
    command: 'channel-mute',
    description: 'mute a Channel so it stays out of unread badges, or unmute it with --off',
  },
  {
    command: 'channel-retry',
    description: 'retry or continue a failed Bot reply to a Human DM message',
  },
  {
    command: 'channel-bot-stop',
    description: 'deprecated alias of bot-stop: stop every running Session of a Bot in a Channel',
  },
  {
    command: 'channel-purge-preview',
    description: 'preview what purging Source Events removes and get its confirmation token',
  },
  {
    command: 'channel-purge-confirm',
    description: 'purge previewed Source Events with the stdin token; needs --confirm',
  },
] as const;

type ChannelCommand = (typeof CHANNEL_COMMANDS)[number]['command'];

interface ChannelValues {
  'operation-key'?: string;
  preview?: boolean;
  channel?: string;
  'expected-channel'?: string;
  timeout?: string;
  name?: string;
  clear?: boolean;
  bot?: string;
  mode?: string;
  cursor?: string;
  before?: string;
  limit?: string;
  'message-id'?: string;
  'failure-message-id'?: string;
  'auto-continue-for'?: string;
  recovery?: string;
  'confirmation-stdin'?: boolean;
  'avatar-file'?: string;
  invitation?: string;
  request?: string;
  accept?: boolean;
  decline?: boolean;
  inherit?: boolean;
  count?: string;
  interval?: string;
  direction?: string;
  around?: string;
  'older-limit'?: string;
  'newer-limit'?: string;
  through?: string;
  since?: string;
  epoch?: string;
  'source-event'?: string[];
  confirm?: boolean;
  emoji?: string;
  remove?: boolean;
  query?: string;
  'body-stdin'?: boolean;
  off?: boolean;
  attachment?: string;
  representation?: string;
  out?: string;
}

const WAKE_MODES = new Set(['all', 'mentions', 'digest', 'silent']);
const DIRECTIONS = new Set(['older', 'newer', 'around']);
const MAX_AVATAR_BYTES = 98_304;

function usage(message: string): never {
  throw new CliLiveError('usage', message);
}

export function channelOperationKey(value: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/u.test(value))
    usage(
      '--operation-key must be 8–128 letters, digits, dots, underscores, colons or hyphens, starting with a letter or digit.',
    );
  return value;
}

export function isChannelCommand(command: string): command is ChannelCommand {
  return CHANNEL_COMMANDS.some((entry) => entry.command === command);
}

function integer(value: string | undefined, flag: string, min: number, max: number) {
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (!/^\d+$/u.test(value.trim()) || !Number.isSafeInteger(parsed) || parsed < min || parsed > max)
    usage(`${flag} must be an integer from ${String(min)} to ${String(max)}.`);
  return parsed;
}

function required(value: string | undefined, flag: string): string {
  const trimmed = value?.trim();
  if (!trimmed) usage(`${flag} is required.`);
  return trimmed;
}

export function channelAvatarDataUrl(path: string): string {
  let bytes: Buffer;
  try {
    bytes = readFileSync(path);
  } catch {
    usage('Cannot read --avatar-file.');
  }
  if (bytes.length === 0 || bytes.length > MAX_AVATAR_BYTES)
    usage(`--avatar-file must be 1 to ${String(MAX_AVATAR_BYTES)} bytes.`);
  const type = bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    ? 'png'
    : bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
      ? 'jpeg'
      : bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
        ? 'webp'
        : usage('--avatar-file must be a PNG, JPEG or WebP image.');
  return `data:image/${type};base64,${bytes.toString('base64')}`;
}

async function purgeToken(io: BotCreateCliIo): Promise<string> {
  let input: unknown;
  try {
    input = JSON.parse(await (io.readStdin?.() ?? Promise.resolve('')));
  } catch {
    usage('Confirmation stdin must be JSON with the token from channel-purge-preview.');
  }
  if (
    typeof input !== 'object' ||
    input === null ||
    !('token' in input) ||
    typeof input.token !== 'string' ||
    !input.token.trim() ||
    input.token.length > 512
  )
    usage('Confirmation stdin must contain the token string from channel-purge-preview.');
  return input.token;
}

export async function runChannelCommand(
  command: ChannelCommand,
  rest: string[],
  input: object,
  io: BotCreateCliIo,
  connect: typeof connectLiveHost,
): Promise<unknown> {
  const values = input as ChannelValues;
  const optionalTarget = command === 'group-member-picker';
  const noTarget =
    command === 'channel-history' ||
    command === 'channel-mark-all-read' ||
    command === 'channel-unread' ||
    command === 'channel-list-changes' ||
    command === 'message-search';
  if (optionalTarget ? rest.length > 1 : rest.length !== (noTarget ? 0 : 1))
    usage(
      `${command} ${noTarget ? 'takes no positional arguments' : 'needs exactly one Channel ID'}.`,
    );
  const channelId = rest[0]?.trim() ?? '';
  if (!noTarget && (!optionalTarget || rest.length > 0) && !channelId)
    usage(`${command} requires a nonempty Channel ID.`);
  const seconds = values.timeout === undefined ? 120 : Number(values.timeout);
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 600)
    usage('--timeout must be between 0 and 600 seconds.');

  let args: Record<string, unknown> = { channelId };
  let method: string;
  switch (command) {
    case 'group-member-picker':
      method = 'channelGroupMemberPicker';
      args = {
        ...(channelId ? { channelId } : {}),
        ...(values.query === undefined ? {} : { query: values.query }),
      };
      break;
    case 'group-members-add':
      method = 'channelGroupMembersAdd';
      if (!values['body-stdin'])
        usage('group-members-add needs a JSON target array on --body-stdin.');
      try {
        args.targets = JSON.parse(await (io.readStdin?.() ?? Promise.resolve('')));
      } catch {
        usage('group-members-add needs a JSON target array on --body-stdin.');
      }
      break;
    case 'channel':
      method = 'channelGet';
      break;
    case 'channel-media-target':
    case 'channel-media-download':
      method = 'channelMediaTarget';
      if (values['source-event']?.length !== 1)
        usage('--source-event must identify exactly one Source Event.');
      args.sourceEventId = required(values['source-event'][0], '--source-event');
      args.attachmentId = required(values.attachment, '--attachment');
      if (command === 'channel-media-download') required(values.out, '--out');
      if (
        values.representation !== undefined &&
        (command !== 'channel-media-download' || values.representation !== 'playback')
      )
        usage('--representation playback is only supported by channel-media-download.');
      break;
    case 'channel-rename':
      method = 'channelRename';
      args.name = required(values.name, '--name');
      break;
    case 'group-avatar-set':
      method = 'channelGroupAvatarSet';
      if ((values['avatar-file'] === undefined) === (values.clear !== true))
        usage('group-avatar-set needs exactly one of --avatar-file <path> or --clear.');
      args.avatar = values.clear === true ? null : channelAvatarDataUrl(values['avatar-file']!);
      break;
    case 'group-invite':
      method = 'channelGroupInvite';
      args.botSlug = required(values.bot, '--bot');
      if (values['operation-key'] !== undefined)
        args.operationKey = channelOperationKey(values['operation-key']);
      if (values['expected-channel'] !== undefined)
        args.expectedChannel = required(values['expected-channel'], '--expected-channel');
      break;
    case 'group-invite-cancel':
      method = 'channelGroupInviteCancel';
      args.invitationId = required(values.invitation, '--invitation');
      break;
    case 'group-join-decide':
      method = 'channelGroupJoinDecide';
      if (values.accept === values.decline)
        usage('group-join-decide needs exactly one of --accept or --decline.');
      args.requestId = required(values.request, '--request');
      args.accept = values.accept === true;
      break;
    case 'group-member-remove':
      method = 'channelGroupMemberRemove';
      args.botSlug = required(values.bot, '--bot');
      break;
    case 'group-send-review':
      method = 'channelGroupSendReview';
      if (values.accept && values.off) usage('Choose --accept or --off');
      if (values.accept || values.off) args.enabled = values.accept === true;
      break;
    case 'group-wake-policies':
      method = 'channelGroupWakePolicies';
      break;
    case 'group-wake-set': {
      method = 'channelGroupWakeSet';
      const mode = values.mode ?? (values.inherit === true ? 'digest' : undefined);
      if (mode === undefined || !WAKE_MODES.has(mode))
        usage('--mode must be all, mentions, digest or silent, unless --inherit resets it.');
      args = {
        channelId,
        botSlug: required(values.bot, '--bot'),
        mode,
        count: integer(values.count, '--count', 1, 100) ?? 5,
        intervalSeconds: integer(values.interval, '--interval', 1, 3600) ?? 30,
        ...(values.inherit === true ? { inherit: true } : {}),
      };
      break;
    }
    case 'group-delete':
      method = 'channelGroupDelete';
      if (values.confirm !== true)
        usage('Disbanding a group deletes its messages and files. Pass --confirm to disband it.');
      break;
    case 'channel-history':
      method = 'channelHistory';
      args = {};
      break;
    case 'channel-history-sources':
      method = 'channelHistorySources';
      if (values.before !== undefined && !/^\d+$/u.test(values.before))
        usage('--before must be the numeric cursor from the previous page.');
      if (values.before !== undefined) args.before = values.before;
      break;
    case 'channel-journal': {
      method = 'channelJournalPage';
      const through = integer(required(values.through, '--through'), '--through', 0, 2 ** 53 - 1);
      const before = integer(values.before, '--before', 1, 2 ** 53 - 1);
      const limit = integer(values.limit, '--limit', 1, 200);
      args = {
        channelId,
        through,
        ...(before === undefined ? {} : { before }),
        ...(limit === undefined ? {} : { limit }),
      };
      break;
    }
    case 'channel-files': {
      method = 'channelFilesPage';
      const before = integer(values.before, '--before', 1, 2 ** 53 - 1);
      const limit = integer(values.limit, '--limit', 1, 100);
      args = {
        channelId,
        ...(before === undefined ? {} : { before }),
        ...(limit === undefined ? {} : { limit }),
      };
      break;
    }
    case 'channel-changes': {
      if (values.since === undefined) {
        method = 'channelChangeCursor';
        args = {};
        break;
      }
      method = 'channelChanges';
      const sinceSeq = integer(values.since, '--since', 0, 2 ** 53 - 1)!;
      const limit = integer(values.limit, '--limit', 1, 1000);
      args = {
        channelId,
        sinceSeq,
        ...(values.epoch === undefined ? {} : { epoch: values.epoch }),
        ...(limit === undefined ? {} : { limit }),
      };
      break;
    }
    case 'channel-list-changes': {
      if (values.since === undefined) {
        method = 'channelChangeCursor';
        args = {};
        break;
      }
      method = 'channelListChanges';
      args = {
        sinceSeq: integer(values.since, '--since', 0, 2 ** 53 - 1)!,
        ...(values.epoch === undefined ? {} : { epoch: values.epoch }),
        ...(values.preview ? { preview: true } : {}),
      };
      break;
    }
    case 'channel-timeline': {
      method = 'channelTimeline';
      if (values.direction !== undefined && !DIRECTIONS.has(values.direction))
        usage('--direction must be older, newer or around.');
      if (values.direction === 'around' && !values.around?.trim())
        usage('--direction around needs --around <message-id>.');
      const limit = integer(values.limit, '--limit', 1, 200);
      const olderLimit = integer(values['older-limit'], '--older-limit', 0, 200);
      const newerLimit = integer(values['newer-limit'], '--newer-limit', 0, 200);
      args = {
        channelId,
        ...(values.direction === undefined ? {} : { direction: values.direction }),
        ...(values.cursor === undefined ? {} : { cursor: values.cursor }),
        ...(values.around === undefined ? {} : { around: values.around.trim() }),
        ...(limit === undefined ? {} : { limit }),
        ...(olderLimit === undefined ? {} : { olderLimit }),
        ...(newerLimit === undefined ? {} : { newerLimit }),
      };
      break;
    }
    case 'channel-mark-read':
      method = 'channelMarkRead';
      args.messageId = required(values['message-id'], '--message-id');
      break;
    case 'channel-react':
      method = 'channelReact';
      args.messageId = required(values['message-id'], '--message-id');
      args.emoji = required(values.emoji, '--emoji');
      args.active = values.remove !== true;
      break;
    case 'channel-search': {
      method = 'channelSearch';
      const limit = integer(values.limit, '--limit', 1, 50);
      args.text = required(values.query, '--query');
      if (values.cursor !== undefined) args.cursor = values.cursor;
      if (limit !== undefined) args.limit = limit;
      break;
    }
    case 'message-search': {
      method = 'messageSearch';
      const limit = integer(values.limit, '--limit', 1, 50);
      args = { text: required(values.query, '--query') };
      if (values.cursor !== undefined) args.cursor = values.cursor;
      if (limit !== undefined) args.limit = limit;
      break;
    }
    case 'channel-mark-all-read':
      method = 'channelMarkAllRead';
      args = {};
      if (values.channel !== undefined) args.channelId = required(values.channel, '--channel');
      if (values.bot !== undefined) args.botSlug = required(values.bot, '--bot');
      break;
    case 'channel-unread':
      method = 'channelUnreadCounts';
      args = {};
      break;
    case 'channel-mute':
      method = 'channelMuteSet';
      args.muted = values.off !== true;
      break;
    case 'channel-retry':
      method = 'channelRetry';
      args.messageId = required(values['message-id'], '--message-id');
      if (values.recovery !== undefined) {
        if (
          values.recovery !== 'continue' &&
          values.recovery !== 'compact' &&
          values.recovery !== 'new-session'
        )
          usage('--recovery must be continue, compact or new-session');
        args.recovery = values.recovery;
        args.failureMessageId = required(values['failure-message-id'], '--failure-message-id');
      }
      break;
    case 'channel-bot-stop':
      io.stderr(
        'tobs: channel-bot-stop is deprecated and will be removed; use `bot-stop <bot> --channel <channel-id>`.',
      );
      method = 'channelBotStop';
      args.botSlug = required(values.bot, '--bot');
      if (values['auto-continue-for'] !== undefined)
        args.autoContinueFor = required(values['auto-continue-for'], '--auto-continue-for');
      break;
    case 'channel-purge-preview':
    case 'channel-purge-confirm': {
      method = command === 'channel-purge-preview' ? 'channelPurgePreview' : 'channelPurgeConfirm';
      const sourceEventIds = (values['source-event'] ?? []).map((id) => id.trim()).filter(Boolean);
      if (sourceEventIds.length === 0 || sourceEventIds.length > 100)
        usage(`${command} needs 1 to 100 --source-event <id> flags.`);
      args.sourceEventIds = [...new Set(sourceEventIds)];
      if (command === 'channel-purge-confirm') {
        if (values.confirm !== true)
          usage(
            'Purging permanently removes these Source Events and their content. Pass --confirm.',
          );
        if (values['confirmation-stdin'] !== true)
          usage('channel-purge-confirm reads the preview token with --confirmation-stdin.');
        args.token = await purgeToken(io);
      }
      break;
    }
  }
  if (values['expected-channel'] !== undefined && command !== 'group-invite') {
    const fingerprint = required(values['expected-channel'], '--expected-channel');
    if (!/^[a-f0-9]{64}$/u.test(fingerprint))
      usage('--expected-channel must be the observed Channel fingerprint.');
    args.expectedChannel = fingerprint;
  }

  const host = await connect(values, io, AbortSignal.timeout(Math.ceil(seconds * 1000)));
  if (command === 'channel-media-download') {
    const { bytes, response } = await host.http(
      '/api/botharness/attachment?' +
        new URLSearchParams({
          channelId,
          sourceEventId: String(args.sourceEventId),
          attachmentId: String(args.attachmentId),
          ...(values.representation === 'playback' ? { representation: 'playback' } : {}),
        }),
    );
    if (bytes.byteLength > 25 * 1024 * 1024)
      throw new CliLiveError('too-large', 'Attachment exceeds the 25 MiB limit.');
    try {
      writeFileSync(values.out!, bytes, { flag: 'wx', mode: 0o600 });
    } catch (error) {
      const exists = error instanceof Error && 'code' in error && error.code === 'EEXIST';
      throw new CliLiveError(
        exists ? 'output-exists' : 'output-unavailable',
        exists
          ? 'The output already exists; choose a new --out path.'
          : 'Could not write the output file.',
      );
    }
    return {
      download: {
        path: values.out,
        bytes: bytes.byteLength,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        mime: response.headers.get('content-type'),
      },
    };
  }
  return host.rpc(method, args);
}

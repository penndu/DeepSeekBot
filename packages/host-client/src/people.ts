import type {
  HumanAttentionCategory,
  WireAttentionDismissal,
  WireHumanAssignmentContext,
  WireHumanAttentionItem,
  WireHumanAttentionPage,
  WireMemberEnginePolicy,
  WireTeamMode,
} from '@botharness/host-protocol/wire';
import { NATIVE_SESSION_ATTENTION_KIND } from '@botharness/host-protocol/wire';
import {
  TEAM_INVITATION_LIFETIME,
  type TeamMemberSettings,
  type TeamMemberSettingsPatch,
} from '@botharness/host-protocol/team-member-settings';
import { isApprovalCard } from './approval-readers';
import { projectOf } from './host-sessions';
import { MethodRefused } from './client-errors';
import {
  answer,
  count,
  HostAnswerInvalid,
  optional,
  record,
  strings,
  text,
  type HostCall,
} from './host-answer';

const categories: ReadonlySet<unknown> = new Set<HumanAttentionCategory>([
  'action',
  'info',
  'unread',
  'replies',
  'handled',
]);
const kinds: ReadonlySet<unknown> = new Set<WireHumanAttentionItem['kind']>([
  'group-join-request',
  'pairing-request',
  'user-question',
  'private-input',
  'takeover-request',
  'tool-approval',
  'auto-rejection',
  'workspace-grant-request',
  'bot-dm-message',
  'assignment-waiting-human',
  'assignment-blocked',
  'assignment-report',
  'bot-message-needs-repair',
  'channel-unread',
  'channel-reply',
  'channel-mention',
  NATIVE_SESSION_ATTENTION_KIND,
]);
const handledKinds: ReadonlySet<unknown> = new Set([
  'user-question',
  'tool-approval',
  'workspace-grant-request',
  'assignment-waiting-human',
  'assignment-blocked',
]);
const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean';
const hasText = (row: Record<string, unknown>, keys: string[]) =>
  keys.every((key) => text(row[key]));

const isString = (value: unknown): value is string => typeof value === 'string';
const filled = (value: unknown): boolean => isString(value) && value !== '';

function isNativeApproval(request: Record<string, unknown>): boolean {
  return (
    filled(request['toolName']) &&
    optional(request['callId'], filled) &&
    optional(request['reason'], isString) &&
    optional(request['preview'], isString)
  );
}

function isQuestionOption(value: unknown): boolean {
  const option = record(value);
  return (
    option !== undefined && isString(option['label']) && optional(option['description'], isString)
  );
}

function isQuestionItem(value: unknown): boolean {
  const item = record(value);
  return (
    item !== undefined &&
    filled(item['id']) &&
    isString(item['question']) &&
    optional(item['detail'], isString) &&
    optional(item['header'], isString) &&
    optional(item['multiSelect'], isBoolean) &&
    optional(
      item['options'],
      (options) => Array.isArray(options) && options.every(isQuestionOption),
    )
  );
}

function isNativeQuestion(request: Record<string, unknown>): boolean {
  const questions = request['questions'];
  return (
    Array.isArray(questions) &&
    questions.length > 0 &&
    questions.every(isQuestionItem) &&
    optional(request['continued'], isBoolean)
  );
}

function isWorkspaceLookIcon(value: unknown): boolean {
  const icon = record(value);
  return (
    icon?.['kind'] === 'monogram' ||
    (icon?.['kind'] === 'symbol' && isString(icon['id'])) ||
    (icon?.['kind'] === 'emoji' && isString(icon['emoji']))
  );
}

function isFolderLook(value: unknown): boolean {
  const look = record(value);
  return (
    look !== undefined &&
    optional(look['color'], isString) &&
    optional(look['icon'], isWorkspaceLookIcon) &&
    optional(look['favicon'], (path) => isString(path) && path.startsWith('/api/'))
  );
}

function isNativeSessionItem(row: Record<string, unknown>): boolean {
  const native = record(row['nativeSession']);
  return (
    hasText(row, ['id', 'createdAt', 'summary', 'requestId']) &&
    row['category'] === 'action' &&
    row['botSlug'] === '' &&
    native !== undefined &&
    text(native['sessionId']) &&
    (native['input'] === 'approval' || native['input'] === 'question') &&
    optional(native['sessionTitle'], text) &&
    optional(native['folderName'], text) &&
    optional(native['folderLook'], isFolderLook) &&
    optional(native['cwd'], text) &&
    optional(native['project'], (value) => projectOf(record(value)).project !== undefined) &&
    optional(native['request'], (value) => {
      const request = record(value);
      return (
        request !== undefined &&
        request['requestId'] === row['requestId'] &&
        request['kind'] === native['input'] &&
        (request['kind'] === 'approval' ? isNativeApproval(request) : isNativeQuestion(request))
      );
    })
  );
}

function isAttentionAuthor(value: unknown): boolean {
  const author = record(value);
  if (author?.['kind'] === 'bot')
    return text(author['slug']) && optional(author['displayName'], text);
  return (
    author?.['kind'] === 'human' &&
    optional(author['humanId'], text) &&
    optional(author['displayName'], text)
  );
}

function hasValidOptionalFields(row: Record<string, unknown>): boolean {
  return (
    [
      'channelId',
      'channelName',
      'messageId',
      'requestId',
      'assignmentSessionId',
      'sourceEventId',
      'responseMessageId',
      'responseSourceEventId',
      'snoozedUntil',
    ].every((key) => optional(row[key], text)) &&
    optional(row['unreadCount'], count) &&
    optional(row['isUnread'], isBoolean) &&
    optional(row['approval'], isApprovalCard) &&
    optional(row['author'], isAttentionAuthor)
  );
}

function isAttentionItem(value: unknown, notifications: boolean): value is WireHumanAttentionItem {
  const row = record(value);
  if (row?.['kind'] === NATIVE_SESSION_ATTENTION_KIND)
    return isNativeSessionItem(row) && hasValidOptionalFields(row);
  if (row?.['nativeSession'] !== undefined) return false;
  if (
    !row ||
    !hasText(row, ['id', 'createdAt', 'botSlug', 'summary']) ||
    !categories.has(row['category']) ||
    !kinds.has(row['kind'])
  )
    return false;
  if (!hasValidOptionalFields(row)) return false;
  const category = row['category'];
  const kind = row['kind'];
  const assignment =
    kind === 'assignment-waiting-human' ||
    kind === 'assignment-blocked' ||
    kind === 'assignment-report';
  if (
    assignment
      ? !text(row['assignmentSessionId'])
      : !text(row['channelId']) || (!notifications && !text(row['channelName']))
  )
    return false;
  if (
    (kind === 'assignment-report' || kind === 'bot-message-needs-repair') &&
    !text(row['sourceEventId'])
  )
    return false;
  if (kind === 'pairing-request' && !text(row['requestId'])) return false;
  if (
    (kind === 'auto-rejection' || kind === 'private-input' || kind === 'takeover-request') &&
    (category !== 'action' || !hasText(row, ['messageId', 'sourceEventId']))
  )
    return false;
  if (row['autoRejection'] !== undefined) {
    const detail = record(row['autoRejection']);
    if (
      kind !== 'auto-rejection' ||
      !detail ||
      !hasText(detail, ['sessionId', 'toolName', 'input', 'template', 'reason'])
    )
      return false;
  }
  if (
    kind === 'channel-unread' &&
    (!count(row['unreadCount']) || row['unreadCount'] < 1 || !text(row['messageId']))
  )
    return false;
  const reply = kind === 'channel-reply' || kind === 'channel-mention';
  if (
    (reply || category === 'replies') &&
    (!reply ||
      category !== 'replies' ||
      !hasText(row, ['messageId', 'sourceEventId']) ||
      !isBoolean(row['isUnread']))
  )
    return false;
  return (
    category !== 'handled' ||
    (handledKinds.has(kind) &&
      hasText(row, ['channelId', 'sourceEventId', 'responseMessageId', 'responseSourceEventId']) &&
      (assignment || text(row['messageId'])))
  );
}

function isAttentionPage(value: unknown): value is WireHumanAttentionPage {
  const page = record(value);
  return (
    Array.isArray(page?.['items']) &&
    page['items'].every((item: unknown) =>
      isAttentionItem(item, page['notificationVersion'] === 1),
    ) &&
    optional(page['nextCursor'], text) &&
    optional(page['queryVersion'], (version) => version === 1) &&
    optional(page['notificationVersion'], (version) => version === 1) &&
    optional(page['dismissed'], isBoolean) &&
    optional(
      page['source'],
      (source) => source === 'all' || source === 'bot' || source === 'native',
    )
  );
}

export type BotAttentionItem = WireHumanAttentionItem & {
  kind: Exclude<WireHumanAttentionItem['kind'], typeof NATIVE_SESSION_ATTENTION_KIND>;
};

export function botAttentionItems(items: readonly WireHumanAttentionItem[]): BotAttentionItem[] {
  return items.filter(
    (item): item is BotAttentionItem => item.kind !== NATIVE_SESSION_ATTENTION_KIND,
  );
}

export function parseHumanAttentionPage(value: unknown): WireHumanAttentionPage {
  return answer(value, isAttentionPage, 'humanAttention');
}

export async function readHumanAttention(
  host: HostCall,
  args: Record<string, unknown>,
): Promise<WireHumanAttentionPage> {
  try {
    return parseHumanAttentionPage(await host.call('humanAttention', args));
  } catch (error) {
    if (args['source'] === undefined || !(error instanceof MethodRefused)) throw error;
    if (error.code !== 'gateway/arguments-invalid') throw error;
    const { source: _source, ...older } = args;
    return parseHumanAttentionPage(await host.call('humanAttention', older));
  }
}

function isDismissal(value: unknown): value is WireAttentionDismissal {
  const row = record(value);
  return (
    row?.['accepted'] === true &&
    count(row['dismissed']) &&
    count(row['read']) &&
    isBoolean(row['more'])
  );
}

export async function dismissHumanAttention(
  host: HostCall,
  args: Record<string, unknown>,
): Promise<WireAttentionDismissal> {
  return answer(
    await host.call('humanAttentionDismissAll', args),
    isDismissal,
    'humanAttentionDismissAll',
  );
}

function isAssignmentContext(value: unknown): value is WireHumanAssignmentContext {
  const context = record(value);
  return (
    context !== undefined &&
    hasText(context, [
      'botSlug',
      'sessionId',
      'sourceEventId',
      'title',
      'description',
      'purpose',
    ]) &&
    isBoolean(context['canReply']) &&
    optional(context['hasOlder'], isBoolean) &&
    optional(context['hasNewer'], isBoolean) &&
    Array.isArray(context['reports']) &&
    context['reports'].length <= 5 &&
    context['reports'].every((value: unknown) => {
      const report = record(value);
      const state = report?.['state'];
      return (
        report !== undefined &&
        hasText(report, ['sourceEventId', 'summary', 'at']) &&
        (state === 'progress' ||
          state === 'completed' ||
          state === 'blocked' ||
          state === 'waiting-human' ||
          state === 'failed')
      );
    }) &&
    optional(context['reply'], (value) => {
      const reply = record(value);
      return reply !== undefined && hasText(reply, ['id', 'at', 'body']);
    })
  );
}

export async function readHumanAssignmentContext(
  host: HostCall,
  args: {
    slug: string;
    sessionId: string;
    sourceEventId: string;
  },
): Promise<{ context: WireHumanAssignmentContext }> {
  const context = record(await host.call('humanAssignmentContext', args))?.['context'];
  if (
    !isAssignmentContext(context) ||
    context.botSlug !== args.slug ||
    context.sessionId !== args.sessionId ||
    context.sourceEventId !== args.sourceEventId ||
    !context.reports.some((report) => report.sourceEventId === args.sourceEventId)
  )
    throw new HostAnswerInvalid('humanAssignmentContext returned an invalid Assignment context.');
  return { context };
}

function isTeamMemberSettings(value: unknown): value is TeamMemberSettings {
  const settings = record(value);
  const lifetime = settings?.['inviteLifetimeMinutes'];
  return (
    typeof lifetime === 'number' &&
    Number.isInteger(lifetime) &&
    lifetime >= TEAM_INVITATION_LIFETIME.min &&
    lifetime <= TEAM_INVITATION_LIFETIME.max &&
    filled(settings?.['defaultRoleId'])
  );
}

export function isMemberEnginePolicy(value: unknown): value is WireMemberEnginePolicy {
  const policy = record(value);
  return (
    policy !== undefined && ['allowed', 'applies', 'blocked'].every((key) => isBoolean(policy[key]))
  );
}

function isTeamMode(value: unknown): value is WireTeamMode {
  const row = record(value);
  const viewer = record(row?.['viewer']);
  const models = record(viewer?.['models']);
  return (
    row !== undefined &&
    viewer !== undefined &&
    (row['isolation'] === 'trial' || row['isolation'] === 'enforced') &&
    ['enabled', 'ownerPasswordSet', 'insecureHttpAllowed'].every((key) => isBoolean(row[key])) &&
    count(row['activeMembers']) &&
    optional(row['suspendedMembers'], count) &&
    optional(row['privateAccessNotice'], (value) => value === true) &&
    strings(row['memberUrls']) &&
    optional(row['memberSettings'], isTeamMemberSettings) &&
    optional(row['memberEnginePolicy'], isMemberEnginePolicy) &&
    optional(row['confinement'], (value) => {
      const confinement = record(value);
      const enforcement = confinement?.['enforcement'];
      return (
        confinement !== undefined &&
        (enforcement === 'full' || enforcement === 'partial' || enforcement === 'unavailable') &&
        isBoolean(confinement['filesystem']) &&
        isBoolean(confinement['network']) &&
        strings(confinement['missing']) &&
        optional(confinement['probeFailed'], (failure) => failure === true)
      );
    }) &&
    (viewer['kind'] === 'owner' || viewer['kind'] === 'member') &&
    hasText(viewer, ['humanId', 'displayName']) &&
    isBoolean(viewer['mustChangePassword']) &&
    isBoolean(viewer['owner']) &&
    strings(viewer['permissions']) &&
    strings(viewer['roleIds']) &&
    (models?.['all'] === true ||
      (models?.['all'] === false && strings(models['providers']) && strings(models['routes'])))
  );
}

export async function readTeamMode(host: HostCall): Promise<WireTeamMode> {
  return answer(await host.call('teamMode', {}), isTeamMode, 'teamMode');
}

export async function setMemberEnginePolicy(
  host: HostCall,
  allowed: boolean,
): Promise<WireMemberEnginePolicy> {
  return answer(
    await host.call('teamMemberEnginePolicySet', { allowed }),
    isMemberEnginePolicy,
    'teamMemberEnginePolicySet',
  );
}

export async function setTeamMemberSettings(
  host: HostCall,
  patch: TeamMemberSettingsPatch,
): Promise<TeamMemberSettings> {
  return answer(
    await host.call('teamMemberSettingsSet', patch),
    isTeamMemberSettings,
    'teamMemberSettingsSet',
  );
}

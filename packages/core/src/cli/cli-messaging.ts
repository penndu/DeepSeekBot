import { isMessagingPlatform, messagingPlatform } from '../messaging/platforms/index.js';
import { externalContactStatuses } from '@botharness/host-protocol/external-contacts';
import { messagingPlatformIds } from '../messaging/platforms/types.js';
export { MESSAGING_OPTIONS } from '../kernel/cli-option-spec.js';
import { randomUUID } from 'node:crypto';
import type { BotCreateCliIo } from './bot-create-cli.js';
import { CliLiveError } from './cli-live-error.js';

export const MESSAGING_COMMANDS = [
  { command: 'pairing-requests', description: 'list pending conversation pairing requests' },
  { command: 'external-contacts', description: 'list external contacts and their Bot access' },
  {
    command: 'external-contact-block',
    description:
      'block a contact across one Bot’s Apps where the platform gives a cross-App identity',
  },
  { command: 'external-contact-unblock', description: 'remove a Bot-wide contact block' },
  { command: 'external-roles', description: 'list Host external roles and their Bot scopes' },
  {
    command: 'external-role-create',
    description: 'create a Host external role with JSON from stdin',
  },
  {
    command: 'external-role-update',
    description: 'update a Host external role with JSON from stdin',
  },
  {
    command: 'external-contact-access',
    description: 'read an external contact’s Bot access and effective pairing capabilities',
  },
  {
    command: 'messaging-defaults',
    description: 'read IM messaging defaults for one platform',
  },
  {
    command: 'messaging-defaults-set',
    description: 'set IM messaging defaults for one platform with JSON from stdin',
  },
  {
    command: 'messaging-grants',
    description: "list a Bot's authorized IM conversations (--read-mode saved|status)",
  },
  {
    command: 'messaging-targets',
    description: 'list the conversations an IM app can reach',
  },
  {
    command: 'messaging-authorize',
    description: 'authorize a Bot to message one IM target',
  },
  {
    command: 'messaging-revoke',
    description: "revoke a Bot's IM conversation authorization (--confirm)",
  },
  {
    command: 'messaging-receive',
    description: 'turn receiving from an authorized IM conversation on or off',
  },
  {
    command: 'messaging-channel-target',
    description: 'route an authorized IM conversation into a Channel, or back to the Bot DM',
  },
  {
    command: 'messaging-group-policy',
    description: 'set the collection and wake policy of an IM group with JSON from stdin',
  },
  {
    command: 'messaging-thread-policy',
    description: 'set the follow and wake policy of an IM thread with JSON from stdin',
  },
  {
    command: 'messaging-source',
    description: 'read one received IM Source Event',
  },
  {
    command: 'messaging-conversation',
    description: 'open, mute, allow or block an IM conversation with JSON from stdin',
  },
  {
    command: 'messaging-reachable',
    description: 'list the groups a Bot binding can post to proactively',
  },
  {
    command: 'messaging-post',
    description: 'post a proactive message into a reachable IM group',
  },
  {
    command: 'messaging-post-status',
    description: 'inspect the proactive post a request id created, without posting again',
  },
  {
    command: 'messaging-post-limit',
    description: "set or clear a Bot binding's daily proactive post limit",
  },
  {
    command: 'messaging-group-interactions',
    description:
      "place one Bot binding's questions and approvals in IM groups (both), neither, or follow its platform; with --disabled, one already in a group can't be decided there and stays pending until the setting changes, it is decided in Web, or it expires",
  },
  {
    command: 'messaging-send',
    description: 'send a message to an authorized IM conversation as the Bot',
  },
  {
    command: 'sender-access',
    description: 'change IM sender roles, groups, permissions or policy with JSON from stdin',
  },
  {
    command: 'channel-bridges',
    description: "list a Channel's IM bridges and sources (--read-mode saved|status)",
  },
  {
    command: 'channel-bridge',
    description: 'add, update or delete a Channel IM bridge with JSON from stdin',
  },
  {
    command: 'approval-routes',
    description: "read a Bot's IM approval route, destinations and deliveries",
  },
  {
    command: 'approval-route',
    description: 'route tool approvals to a paired IM user, or turn the route off',
  },
  {
    command: 'approval-test',
    description: 'send a test approval through the IM route',
  },
  {
    command: 'approval-retry',
    description: 'retry one failed IM approval delivery',
  },
  {
    command: 'question-retry',
    description: 'repair one IM question notification or unconfirmed answer',
  },
  {
    command: 'question-deliveries',
    description: "read a Bot's IM question notifications",
  },
  {
    command: 'failure-alerts',
    description: "read a Bot's IM failure-alert setting and deliveries",
  },
  {
    command: 'failure-alerts-set',
    description: 'turn IM failure alerts on or off for a Bot',
  },
  {
    command: 'failure-alerts-test',
    description: 'send a test failure alert through IM',
  },
  {
    command: 'failure-alerts-retry',
    description: 'retry one failed IM failure-alert delivery',
  },
] as const;

export type MessagingCommand = (typeof MESSAGING_COMMANDS)[number]['command'];

export interface MessagingValues {
  'bot-slugs'?: string;
  'contact-status'?: string;
  search?: string;
  contact?: string;
  'read-mode'?: string;
  'input-stdin'?: boolean;
  confirm?: boolean;
  binding?: string;
  source?: string;
  channel?: string;
  pairing?: string;
  actor?: string;
  delivery?: string;
  'request-id'?: string;
  conversation?: string;
  grant?: string;
  app?: string;
  target?: string;
  cursor?: string;
  limit?: string;
  body?: string;
  'body-stdin'?: boolean;
  enabled?: boolean;
  disabled?: boolean;
  inherit?: boolean;
}

type Rpc = <T>(method: string, args: Record<string, unknown>) => Promise<T>;

export function messagingReadMode(
  command: string,
  mode: string | undefined,
): 'saved' | 'status' | undefined {
  if (mode === undefined) return undefined;
  if (
    !['im-status', 'im-connections', 'messaging-grants', 'channel-bridges'].includes(command) ||
    !['saved', 'status'].includes(mode)
  )
    throw new CliLiveError('usage', '--read-mode saved|status is only for IM settings queries.');
  return mode === 'saved' ? 'saved' : 'status';
}

const PLATFORMS: readonly string[] = messagingPlatformIds;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const STDIN_COMMANDS = new Set<MessagingCommand>([
  'external-role-create',
  'external-role-update',
  'messaging-defaults-set',
  'messaging-group-policy',
  'messaging-thread-policy',
  'messaging-conversation',
  'sender-access',
  'channel-bridge',
]);
const BODY_COMMANDS = new Set<MessagingCommand>([
  'messaging-post',
  'messaging-post-status',
  'messaging-send',
]);

function usage(message: string): never {
  throw new CliLiveError('usage', message);
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function list(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map(record) : [];
}

function uuid(value: string | undefined, flag: string): string {
  const trimmed = value?.trim() ?? '';
  if (!UUID.test(trimmed)) usage(`${flag} must be a UUID.`);
  return trimmed;
}

function required(value: string | undefined, flag: string): string {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) usage(`${flag} is required.`);
  return trimmed;
}

function destructive(input: Record<string, unknown>, command: MessagingCommand): boolean {
  const kind = typeof input['kind'] === 'string' ? input['kind'] : '';
  if (command === 'channel-bridge') return kind === 'delete';
  if (command === 'messaging-conversation') return kind === 'block' || kind === 'block-held';
  if (command === 'sender-access') return kind.startsWith('delete-');
  return false;
}

export interface MessagingOperation {
  command: MessagingCommand;
  target: string;
  values: MessagingValues;
  input?: Record<string, unknown>;
  text?: string;
}

export async function prepareMessaging(
  command: MessagingCommand,
  rest: string[],
  values: MessagingValues,
  io: BotCreateCliIo,
): Promise<MessagingOperation> {
  messagingReadMode(command, values['read-mode']);
  const what =
    command === 'messaging-defaults' || command === 'messaging-defaults-set'
      ? 'a platform'
      : command === 'messaging-targets'
        ? 'an IM app ref'
        : command.startsWith('channel-')
          ? 'a Channel id'
          : 'a Bot id';
  const hostCommand =
    command === 'pairing-requests' ||
    command === 'external-contacts' ||
    command === 'external-roles' ||
    command === 'external-role-create' ||
    command === 'external-role-update';
  if (hostCommand ? rest.length !== 0 : rest.length !== 1 || !rest[0]?.trim())
    usage(
      hostCommand
        ? `${command} does not take a positional target.`
        : `${command} needs exactly one target: ${what}.`,
    );
  const target = rest[0]?.trim() ?? '';
  if (what === 'a platform' && !PLATFORMS.includes(target))
    usage(`Choose one of ${PLATFORMS.join(', ')}.`);
  const operation: MessagingOperation = { command, target, values };
  if (STDIN_COMMANDS.has(command)) {
    if (values['input-stdin'] !== true) usage(`${command} requires --input-stdin.`);
    const raw = await (io.readStdin?.() ?? Promise.resolve(''));
    let parsed: unknown;
    try {
      if (raw.length > 65536) throw new Error('too large');
      parsed = JSON.parse(raw);
    } catch {
      usage('--input-stdin must be one JSON object of at most 64 KiB.');
    }
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))
      usage('--input-stdin must be one JSON object of at most 64 KiB.');
    operation.input = parsed as Record<string, unknown>;
    if (destructive(operation.input, command) && values.confirm !== true)
      usage(`This ${String(operation.input['kind'])} change needs --confirm.`);
  } else if (values['input-stdin'] === true) usage(`--input-stdin is not valid for ${command}.`);
  if (BODY_COMMANDS.has(command)) {
    if ((values.body !== undefined) === (values['body-stdin'] === true))
      usage(`${command} requires exactly one of --body or --body-stdin.`);
    const text = values['body-stdin']
      ? await (io.readStdin?.() ?? Promise.resolve(''))
      : values.body;
    if (!text?.trim()) usage(`${command} requires a nonempty message.`);
    if (text.length > 4000) usage('Messages are limited to 4000 characters.');
    operation.text = text;
  }
  const requestId = values['request-id'];
  if (requestId !== undefined && !/^[A-Za-z0-9_:.-]{8,128}$/u.test(requestId))
    usage('--request-id must be 8–128 letters, digits, _ : . or -.');
  switch (command) {
    case 'external-contacts':
      if (
        values['contact-status'] !== undefined &&
        !externalContactStatuses.some((status) => status === values['contact-status'])
      )
        usage('--contact-status must be all, paired, blocked or requested.');
      if (values.limit !== undefined) {
        const limit = Number(values.limit);
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 200)
          usage('external-contacts --limit must be an integer from 1 to 200.');
      }
      if ((values.search?.length ?? 0) > 200)
        usage('external-contacts --search is limited to 200 characters.');
      break;
    case 'external-contact-block':
    case 'external-contact-unblock':
      if (!/^[a-f0-9]{64}$/u.test(required(values.contact, '--contact')))
        usage('--contact must be a contact ID from external-contacts.');
      break;
    case 'external-contact-access':
      uuid(values.binding, '--binding');
      required(values.actor, '--actor');
      break;
    case 'pairing-requests':
    case 'external-roles':
    case 'external-role-create':
    case 'external-role-update':
    case 'messaging-targets':
    case 'messaging-defaults':
    case 'messaging-defaults-set':
    case 'messaging-grants':
    case 'messaging-conversation':
    case 'sender-access':
    case 'channel-bridges':
    case 'channel-bridge':
    case 'approval-routes':
    case 'approval-test':
    case 'question-deliveries':
    case 'failure-alerts':
    case 'failure-alerts-test':
      break;
    case 'messaging-authorize':
      required(values.app, '--app');
      required(values.target, '--target');
      break;
    case 'messaging-revoke':
      uuid(values.grant, '--grant');
      if (values.confirm !== true)
        usage('Revoking stops the Bot from messaging this conversation. Pass --confirm.');
      break;
    case 'messaging-receive':
    case 'failure-alerts-set':
      if (command === 'messaging-receive') uuid(values.grant, '--grant');
      if (values.enabled === values.disabled)
        usage(`${command} needs exactly one of --enabled or --disabled.`);
      break;
    case 'messaging-channel-target':
      uuid(values.grant, '--grant');
      required(values.channel, '--channel');
      break;
    case 'messaging-group-policy':
    case 'messaging-send':
      uuid(values.grant, '--grant');
      break;
    case 'messaging-thread-policy':
    case 'messaging-source':
      required(values.source, '--source');
      break;
    case 'messaging-reachable':
      uuid(values.binding, '--binding');
      break;
    case 'messaging-post':
    case 'messaging-post-status':
      uuid(values.binding, '--binding');
      required(values.conversation, '--conversation');
      if (command === 'messaging-post-status' && requestId === undefined)
        usage('messaging-post-status requires the --request-id of the post.');
      break;
    case 'messaging-post-limit': {
      uuid(values.binding, '--binding');
      const limit = values.limit?.trim();
      if (
        limit !== 'none' &&
        !(Number.isSafeInteger(Number(limit)) && Number(limit) >= 1 && Number(limit) <= 10000)
      )
        usage('--limit must be 1–10000, or none to clear it.');
      break;
    }
    case 'messaging-group-interactions':
      uuid(values.binding, '--binding');
      if ([values.enabled, values.disabled, values.inherit].filter(Boolean).length !== 1)
        usage(
          'messaging-group-interactions needs exactly one of --enabled, --disabled or --inherit.',
        );
      break;
    case 'approval-route':
      if (values.pairing !== 'none') uuid(values.pairing, '--pairing');
      break;
    case 'approval-retry':
    case 'question-retry':
    case 'failure-alerts-retry':
      uuid(values.delivery, '--delivery');
      break;
  }
  return operation;
}

function groupPlacement(
  value: Record<string, unknown>,
  level: 'binding' | 'platform',
): Record<string, unknown> {
  const platform = value['platform'];
  if (
    typeof platform !== 'string' ||
    !isMessagingPlatform(platform) ||
    !messagingPlatform(platform).features.interactions
  )
    return {};
  const setting = value['groupInteractions'];
  return {
    groupPlacement: {
      questions: setting === false ? 'management-dm' : 'group',
      approvals: setting === true ? 'group' : 'management-dm',
      source: typeof setting === 'boolean' ? level : 'default',
    },
  };
}

const bindingSource = (identity: Record<string, unknown>) =>
  identity['groupInteractionsInheritance'] === 'custom' ? 'binding' : 'platform';

const withGroupPlacement = (value: unknown, level: 'binding' | 'platform') => ({
  ...record(value),
  ...groupPlacement(record(value), level),
});

export async function runMessaging(operation: MessagingOperation, rpc: Rpc): Promise<unknown> {
  const { command, target, values } = operation;
  const input = operation.input ?? {};
  const mode = messagingReadMode(command, values['read-mode']);
  const snapshot = async () =>
    record(await rpc('messagingSnapshot', { slug: target, ...(mode ? { mode } : {}) }));
  const app = async (ref: string) => {
    const found = list(record(await rpc('messagingApps', {}))['apps']).find(
      (entry) => entry['ref'] === ref,
    );
    if (found === undefined)
      throw new CliLiveError('unknown-app', `The Host has no connected IM app ${ref}.`);
    return found;
  };
  const requestId = values['request-id'] ?? `cli-${randomUUID()}`;
  switch (command) {
    case 'pairing-requests':
      return rpc('pairingRequests', {
        botSlugs:
          values['bot-slugs']
            ?.split(',')
            .map((slug) => slug.trim())
            .filter(Boolean) ?? [],
      });
    case 'external-contacts':
      return rpc('externalContacts', {
        query: {
          botSlugs:
            values['bot-slugs']
              ?.split(',')
              .map((slug) => slug.trim())
              .filter(Boolean) ?? [],
          status: values['contact-status'] ?? 'all',
          ...(values.search?.trim() ? { search: values.search.trim() } : {}),
          ...(values.limit === undefined ? {} : { limit: Number(values.limit) }),
          ...(values.cursor === undefined ? {} : { cursor: values.cursor }),
        },
      });
    case 'external-contact-block':
    case 'external-contact-unblock':
      return rpc('externalContactBlock', {
        input: {
          slug: target,
          contactId: required(values.contact, '--contact'),
          blocked: command === 'external-contact-block',
        },
      });
    case 'external-roles':
      return rpc('externalRoles', {});
    case 'external-role-create':
    case 'external-role-update':
      return rpc('externalRoleChange', {
        input: {
          ...input,
          kind: command === 'external-role-create' ? 'create' : 'update',
        },
      });
    case 'external-contact-access':
      return rpc('externalContactAccess', {
        slug: target,
        bindingId: uuid(values.binding, '--binding'),
        actorId: required(values.actor, '--actor'),
      });
    case 'messaging-defaults':
      return withGroupPlacement(await rpc('messagingDefaults', { platform: target }), 'platform');
    case 'messaging-defaults-set':
      return withGroupPlacement(
        await rpc('messagingDefaultsSet', { input: { ...input, platform: target } }),
        'platform',
      );
    case 'messaging-grants': {
      const value = await snapshot();
      return {
        ...(value['checks'] === undefined ? {} : { checks: value['checks'] }),
        grants: list(value['grants']).map((grant) => ({
          id: grant['id'],
          bindingId: grant['bindingId'],
          platform: grant['platform'],
          app: grant['accountRef'],
          target: grant['targetRef'],
          name: grant['targetName'],
          revision: grant['revision'],
          availability: grant['availability'],
          reception: grant['reception'],
          ...(grant['recovery'] === undefined ? {} : { recovery: grant['recovery'] }),
          canReceive: grant['canReceive'],
          canPost: grant['canPost'],
          muted: grant['muted'] === true,
          openGroup: grant['openGroup'] === true,
          channelId: grant['receiveTargetChannelId'] ?? null,
          groupPolicy: grant['groupPolicy'] ?? null,
          threadPolicies: grant['threadPolicies'] ?? [],
        })),
        bindings: list(value['identities']).map((identity) => ({
          id: identity['id'],
          app: identity['accountRef'],
          platform: identity['platform'],
          postLimit: identity['postLimit'] ?? null,
          postLimitRevision: identity['postLimitRevision'],
          groupInteractions: identity['groupInteractions'] ?? null,
          groupInteractionsInheritance: identity['groupInteractionsInheritance'] ?? null,
          groupInteractionsRevision: identity['groupInteractionsRevision'],
          ...groupPlacement(identity, bindingSource(identity)),
        })),
        held: value['heldConversations'] ?? [],
        blocked: value['blockedConversations'] ?? [],
        senderPolicy: value['senderPolicy'] ?? null,
        roles: value['roles'] ?? [],
        permissionGroups: value['permissionGroups'] ?? [],
        behaviorPermissions: value['behaviorPermissions'] ?? [],
      };
    }
    case 'messaging-targets': {
      const found = await app(target);
      return rpc('messagingTargets', {
        providerId: found['providerId'],
        accountRef: target,
      });
    }
    case 'messaging-authorize': {
      const ref = values.app!.trim();
      const found = await app(ref);
      const targets = list(
        record(
          await rpc('messagingTargets', {
            providerId: found['providerId'],
            accountRef: ref,
          }),
        )['targets'],
      );
      const chosen = targets.find((entry) => entry['ref'] === values.target!.trim());
      if (chosen === undefined)
        throw new CliLiveError(
          'unknown-target',
          `IM app ${ref} cannot reach ${values.target!.trim()}; list messaging-targets first.`,
        );
      return rpc('messagingAuthorize', {
        botSlug: target,
        providerId: found['providerId'],
        accountRef: ref,
        targetRef: chosen['ref'],
        fingerprint: found['fingerprint'],
        targetDigest: chosen['digest'],
      });
    }
    case 'messaging-revoke':
      return rpc('messagingRevoke', {
        slug: target,
        grantId: values.grant!.trim(),
      });
    case 'messaging-receive':
      return rpc('messagingReceive', {
        slug: target,
        grantId: values.grant!.trim(),
        enabled: values.enabled === true,
      });
    case 'messaging-channel-target': {
      const channel = values.channel!.trim();
      return rpc('messagingChannelTarget', {
        slug: target,
        grantId: values.grant!.trim(),
        channelId: channel === 'none' ? null : channel,
      });
    }
    case 'messaging-group-policy':
      return rpc('messagingGroupPolicy', {
        slug: target,
        grantId: values.grant!.trim(),
        policy: input,
      });
    case 'messaging-thread-policy':
      return rpc('messagingThreadPolicy', {
        slug: target,
        sourceEventId: values.source!.trim(),
        policy: input,
      });
    case 'messaging-source':
      return rpc('messagingSource', {
        slug: target,
        sourceEventId: values.source!.trim(),
      });
    case 'messaging-conversation':
      return rpc('messagingConversation', { slug: target, input });
    case 'messaging-reachable':
      return rpc('messagingReachable', {
        slug: target,
        bindingId: values.binding!.trim(),
        ...(values.cursor === undefined ? {} : { cursor: values.cursor }),
      });
    case 'messaging-post':
    case 'messaging-post-status': {
      const value = record(
        await rpc(
          command === 'messaging-post' ? 'messagingPostConversation' : 'messagingPostRequest',
          {
            slug: target,
            bindingId: values.binding!.trim(),
            conversationId: values.conversation!.trim(),
            requestId,
            text: operation.text,
          },
        ),
      );
      return { requestId, ...value };
    }
    case 'messaging-post-limit': {
      const bindingId = values.binding!.trim();
      const identity = list((await snapshot())['identities']).find(
        (entry) => entry['id'] === bindingId,
      );
      if (identity === undefined)
        throw new CliLiveError('unknown-binding', `Bot ${target} has no binding ${bindingId}.`);
      const limit = values.limit!.trim();
      return rpc('messagingPostLimit', {
        slug: target,
        bindingId,
        expectedRevision: identity['postLimitRevision'] ?? identity['revision'],
        limit: limit === 'none' ? null : Number(limit),
      });
    }
    case 'messaging-group-interactions': {
      const bindingId = values.binding!.trim();
      const identity = list((await snapshot())['identities']).find(
        (entry) => entry['id'] === bindingId,
      );
      if (identity === undefined)
        throw new CliLiveError('unknown-binding', `Bot ${target} has no binding ${bindingId}.`);
      const result = record(
        await rpc('messagingGroupInteractions', {
          slug: target,
          bindingId,
          expectedRevision: identity['groupInteractionsRevision'] ?? 1,
          enabled: values.inherit === true ? null : values.enabled === true,
        }),
      );
      const changed = record(result['identity']);
      return { ...result, identity: withGroupPlacement(changed, bindingSource(changed)) };
    }
    case 'messaging-send': {
      const value = record(
        await rpc('messagingSend', {
          slug: target,
          grantId: values.grant!.trim(),
          requestId,
          text: operation.text,
        }),
      );
      return { requestId, ...value };
    }
    case 'sender-access':
      await rpc('senderAccess', { slug: target, input });
      return { updated: true };
    case 'channel-bridges':
      return rpc('channelBridges', { channelId: target, ...(mode ? { mode } : {}) });
    case 'channel-bridge':
      return rpc('channelBridge', { channelId: target, input });
    case 'approval-routes':
      return record((await snapshot())['approvals']);
    case 'approval-route': {
      const approvals = record((await snapshot())['approvals']);
      return rpc('approvalRoute', {
        slug: target,
        pairingId: values.pairing === 'none' ? null : values.pairing!.trim(),
        expectedRevision: approvals['routeRevision'] ?? 0,
      });
    }
    case 'approval-test':
      return rpc('approvalTest', { slug: target });
    case 'approval-retry':
      return rpc('approvalRetry', {
        slug: target,
        id: values.delivery!.trim(),
      });
    case 'question-retry':
      return rpc('questionRetry', {
        slug: target,
        id: values.delivery!.trim(),
      });
    case 'question-deliveries':
      return { deliveries: (await snapshot())['questions'] ?? [] };
    case 'failure-alerts':
      return record((await snapshot())['failureAlerts']);
    case 'failure-alerts-set': {
      const alerts = record((await snapshot())['failureAlerts']);
      return rpc('failureAlertsSet', {
        slug: target,
        enabled: values.enabled === true,
        expectedRevision: alerts['revision'] ?? 0,
      });
    }
    case 'failure-alerts-test':
      return rpc('failureAlertsTest', { slug: target });
    case 'failure-alerts-retry':
      return rpc('failureAlertsRetry', {
        slug: target,
        id: values.delivery!.trim(),
      });
  }
}

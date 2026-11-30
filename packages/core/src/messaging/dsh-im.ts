import { createHash } from 'node:crypto';
import { z } from 'zod';
import { dshImInbound } from './dsh-im-inbound.js';
import type { DshImOutboundService, DshImTarget } from './dsh-im-types.js';
import { identifier, providerFailure } from './dsh-im-validation.js';
import { MessagingError, MessagingProviderError, type MessagingProvider } from './provider.js';
import { messagingPlatform, type MessagingPlatformId } from './platforms/index.js';

export type { DshImOutboundService } from './dsh-im-types.js';

function targetDigest(target: DshImTarget): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        kind: target.kind,
        route: Object.fromEntries(
          Object.entries(target.route).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
        ),
      }),
    )
    .digest('hex');
}

export function createDshImProvider(
  value: unknown,
  platform: MessagingPlatformId = 'feishu',
): MessagingProvider | undefined {
  if (value === null || typeof value !== 'object') return undefined;
  const service = value as Partial<DshImOutboundService>;
  if (
    service.contractVersion !== 1 ||
    typeof service.describeBot !== 'function' ||
    typeof service.sendChecked !== 'function' ||
    typeof service.listBots !== 'function' ||
    typeof service.listTargets !== 'function'
  )
    return undefined;
  const host = service as DshImOutboundService;
  const profile = messagingPlatform(platform);
  const { features, files } = profile;
  const client = profile.receiptIdentity === 'client-acknowledgement';
  const allOpaqueAccounts = new Map<string, string>();
  const rememberRuleCapability = (
    ref: string,
    info: Awaited<ReturnType<DshImOutboundService['describeBot']>>,
  ) => {
    if (
      features.cards &&
      info.version === 1 &&
      info.botId === ref &&
      info.channel === platform &&
      host.approvalRuleCardVersion === 2 &&
      info.connected &&
      info.capabilities.includes('approval-rule-card-checked') &&
      info.capabilities.includes('approval-rule-all-opaque-card-checked')
    )
      allOpaqueAccounts.set(ref, info.account.fingerprint);
    else allOpaqueAccounts.delete(ref);
  };
  const describe = async (ref: string, onDisconnected?: () => void) => {
    let info;
    try {
      info = await host.describeBot(ref);
    } catch (error) {
      const code =
        error !== null && typeof error === 'object' && 'code' in error ? error.code : undefined;
      if (code === 'bot-not-connected' || code === 'account-unverified') onDisconnected?.();
      throw new MessagingError(
        code === 'account-changed' ? 'rebind-required' : 'provider-unavailable',
      );
    }
    if (
      info.version !== 1 ||
      info.botId !== ref ||
      info.channel !== platform ||
      !/^[a-f0-9]{64}$/.test(info.account?.fingerprint ?? '')
    )
      throw new MessagingError('provider-incompatible');
    rememberRuleCapability(ref, info);
    const has = (capability: string) => info.capabilities.includes(capability);
    return {
      ref,
      platform: info.channel,
      name: info.account.name ?? ref,
      fingerprint: info.account.fingerprint,
      ...(info.channel === 'slack' &&
      typeof info.account.teamId === 'string' &&
      /^T[A-Z0-9]{4,30}$/u.test(info.account.teamId)
        ? { contactWorkspaceId: info.account.teamId }
        : {}),
      connected: info.connected,
      ...(typeof host.consumeInbound !== 'function' ||
      typeof host.replyChecked !== 'function' ||
      !has('exclusive-text-consumer') ||
      !has('reply-text-checked')
        ? { reuseUnsupported: true as const }
        : {}),
      ...(features.postSupportFlag
        ? {
            postSupported:
              host.receiptVersion === 1 &&
              [
                'proactive-text-checked',
                'proactive-receipt-checked',
                'proactive-fence-checked',
              ].every(has),
          }
        : {}),
      ...(features.reactions
        ? {
            reactionSupported:
              host.reactionVersion === 1 &&
              typeof host.reactionChecked === 'function' &&
              has('reaction-write-checked'),
          }
        : {}),
      ...(features.typing &&
      host.typingVersion === 1 &&
      typeof host.beginTypingChecked === 'function' &&
      has('typing-lifecycle-checked')
        ? { typingSupported: true }
        : {}),
      ...(has('proactive-text-checked') || profile.checkedSendFallback?.(host, has)
        ? {}
        : { unsupported: 'checked-send' as const }),
    };
  };
  const account = async (ref: string) => {
    const value = await describe(ref);
    if (value.unsupported) throw new MessagingError('provider-incompatible');
    return value;
  };
  const targets = async (ref: string) =>
    (await host.listTargets(ref)).map((target) => {
      const receiveScope = profile.receiveScope(target);
      return {
        ref: target.targetId,
        name: target.name ?? target.targetId,
        digest: targetDigest(target),
        ...(receiveScope === undefined ? {} : { receiveScope }),
      };
    });
  const inventory = async () => {
    const bots = (await host.listBots()).filter((bot) => bot.channel === platform);
    const reconnectOnly: string[] = [];
    const result = await Promise.allSettled(
      bots.map(({ botId }) =>
        describe(botId, () => {
          if (typeof host.consumeInbound === 'function' && typeof host.replyChecked === 'function')
            reconnectOnly.push(botId);
        }),
      ),
    );
    return {
      accounts: result.flatMap((item) => (item.status === 'fulfilled' ? [item.value] : [])),
      reconnectOnly,
    };
  };
  return {
    id: `dsh-im/${platform}`,
    ...(host.setupVersion === 1 && typeof host.describeSetup === 'function' && profile.setup
      ? {
          async setup() {
            const raw = await host.describeSetup!(platform);
            if (!raw || typeof raw !== 'object') return undefined;
            const descriptor = raw as Record<string, unknown>;
            if (
              descriptor['version'] !== 1 ||
              descriptor['channel'] !== platform ||
              descriptor['endpoint'] !== 'dsh-im/app-setup' ||
              descriptor['kind'] !== profile.setup!.kind
            )
              return undefined;
            return {
              version: 1 as const,
              endpoint: 'dsh-im/app-setup' as const,
              ...profile.setup!,
            };
          },
        }
      : {}),
    async accounts() {
      return (await inventory()).accounts;
    },
    accountInventory: inventory,
    targets,
    ...(features.reactions &&
    host.reactionVersion === 1 &&
    typeof host.reactionChecked === 'function'
      ? {
          async react(input: Parameters<NonNullable<MessagingProvider['react']>>[0]) {
            input.signal.throwIfAborted();
            const info = await host.describeBot(input.accountRef);
            if (info.account.fingerprint !== input.fingerprint)
              throw new MessagingProviderError('account-changed', 'not-started');
            if (!info.connected || !info.capabilities.includes('reaction-write-checked'))
              throw new MessagingProviderError('capability-unavailable', 'not-started');
            try {
              const result = await host.reactionChecked!(
                input.accountRef,
                input.route,
                input.reaction,
                {
                  expectedFingerprint: input.fingerprint,
                  signal: input.signal,
                  beforeSend: input.beforeSend,
                },
              );
              if (result?.accepted !== true)
                throw new MessagingProviderError('provider-result-unknown', 'unknown');
              return { accepted: true as const };
            } catch (error) {
              throw providerFailure(error);
            }
          },
        }
      : {}),
    ...(features.typing && host.typingVersion === 1 && typeof host.beginTypingChecked === 'function'
      ? {
          async beginTyping(input: Parameters<NonNullable<MessagingProvider['beginTyping']>>[0]) {
            input.signal.throwIfAborted();
            const info = await host.describeBot(input.accountRef);
            if (info.account.fingerprint !== input.fingerprint)
              throw new MessagingError('rebind-required');
            if (!info.connected || !info.capabilities.includes('typing-lifecycle-checked'))
              throw new MessagingError('capability-unavailable');
            try {
              const result = await host.beginTypingChecked!(input.accountRef, input.route, {
                expectedFingerprint: input.fingerprint,
                signal: input.signal,
                beforeSend: input.beforeSend,
                onState(state) {
                  const parsed = z
                    .object({
                      phase: z.enum(['idle', 'requesting', 'accepted', 'cleanup-unconfirmed']),
                      reason: z
                        .enum([
                          'completed',
                          'cancelled',
                          'disposed',
                          'maximum-duration',
                          'renewal-refused',
                          'typing-unavailable',
                        ])
                        .optional(),
                    })
                    .safeParse(state);
                  if (parsed.success)
                    input.onState({
                      phase: parsed.data.phase,
                      ...(parsed.data.reason ? { reason: parsed.data.reason } : {}),
                    });
                },
              });
              if (result?.accepted !== true || typeof result.stop !== 'function')
                throw new MessagingError('provider-incompatible');
              return result;
            } catch (error) {
              throw new MessagingError(
                error instanceof MessagingError
                  ? error.code
                  : input.signal.aborted
                    ? 'cancelled'
                    : 'typing-unavailable',
              );
            }
          },
        }
      : {}),
    inspectAccount: account,
    async inspect(accountRef, targetRef, checkedAccount) {
      const current = checkedAccount ?? (await account(accountRef));
      const target = (await targets(accountRef)).find((item) => item.ref === targetRef);
      if (target === undefined) throw new MessagingError('provider-unavailable');
      return { account: current, target };
    },
    ...(features.cards &&
    host.approvalCardVersion === 1 &&
    typeof host.approvalCardChecked === 'function'
      ? {
          async approvalCard(input: Parameters<NonNullable<MessagingProvider['approvalCard']>>[0]) {
            input.signal.throwIfAborted();
            const info = await host.describeBot(input.accountRef);
            rememberRuleCapability(input.accountRef, info);
            if (info.account.fingerprint !== input.fingerprint)
              throw new MessagingError('rebind-required');
            if (
              !info.connected ||
              (input.card.kind !== 'pairing' &&
                (input.card.rules || input.card.ruleConfirmation) &&
                (![1, 2].includes(host.approvalRuleCardVersion ?? 0) ||
                  !info.capabilities.includes('approval-rule-card-checked'))) ||
              (input.card.kind !== 'pairing' &&
                (input.card.rules?.some((kind) => kind === 'all-opaque') ||
                  input.card.ruleConfirmation?.kind === 'all-opaque') &&
                (host.approvalRuleCardVersion !== 2 ||
                  !info.capabilities.includes('approval-rule-all-opaque-card-checked'))) ||
              (input.card.kind === 'pairing' &&
                (host.pairingCardVersion !== 1 ||
                  !info.capabilities.includes('pairing-card-checked'))) ||
              ![
                'approval-card-checked',
                'approval-card-update-checked',
                'approval-action-consumer',
              ].every((cap) => info.capabilities.includes(cap))
            )
              throw new MessagingProviderError('capability-unavailable', 'not-started');
            try {
              const result = await host.approvalCardChecked!(
                input.accountRef,
                input.route,
                input.card,
                {
                  expectedFingerprint: input.fingerprint,
                  signal: input.signal,
                  beforeSend: input.beforeSend,
                  ...(input.update ? { update: true } : {}),
                },
              );
              if (input.update) {
                if (result.updated !== true)
                  throw new MessagingProviderError('provider-result-unknown', 'unknown');
                return { updated: true as const };
              }
              if (
                result.sent !== true ||
                result.receipt?.version !== 1 ||
                !result.receipt.messageId ||
                result.receipt.conversationId !== input.route.conversationId
              )
                throw new MessagingProviderError('provider-result-unknown', 'unknown');
              return { sent: true as const, receipt: result.receipt };
            } catch (error) {
              throw providerFailure(error);
            }
          },
          approvalRuleCardSupported: [1, 2].includes(host.approvalRuleCardVersion ?? 0),
          approvalRuleAllOpaqueCardSupported: (ref: string, fingerprint: string) =>
            host.approvalRuleCardVersion === 2 && allOpaqueAccounts.get(ref) === fingerprint,
        }
      : {}),
    ...(features.cards &&
    host.questionCardVersion === 1 &&
    typeof host.questionCardChecked === 'function'
      ? {
          async questionCard(input: Parameters<NonNullable<MessagingProvider['questionCard']>>[0]) {
            input.signal.throwIfAborted();
            const info = await host.describeBot(input.accountRef);
            if (info.account.fingerprint !== input.fingerprint)
              throw new MessagingError('rebind-required');
            if (
              !info.connected ||
              ![
                'question-card-checked',
                'question-card-update-checked',
                'question-action-consumer',
              ].every((cap) => info.capabilities.includes(cap))
            )
              throw new MessagingProviderError('capability-unavailable', 'not-started');
            try {
              const result = await host.questionCardChecked!(
                input.accountRef,
                input.route,
                input.card,
                {
                  expectedFingerprint: input.fingerprint,
                  signal: input.signal,
                  beforeSend: input.beforeSend,
                  ...(input.update ? { update: true } : {}),
                },
              );
              if (input.update) {
                if (result.updated !== true)
                  throw new MessagingProviderError('provider-result-unknown', 'unknown');
                return { updated: true as const };
              }
              if (
                result.sent !== true ||
                result.receipt?.version !== 1 ||
                !result.receipt.messageId ||
                result.receipt.conversationId !== input.route.conversationId
              )
                throw new MessagingProviderError('provider-result-unknown', 'unknown');
              return { sent: true as const, receipt: result.receipt };
            } catch (error) {
              throw providerFailure(error);
            }
          },
        }
      : {}),
    ...(host.replyContextVersion === 1 &&
    host.replyReceiptVersion === 1 &&
    host.replyFenceVersion === 1 &&
    typeof host.qualifyReplyChecked === 'function'
      ? {
          async qualifyReply(input: Parameters<NonNullable<MessagingProvider['qualifyReply']>>[0]) {
            input.signal.throwIfAborted();
            const info = await host.describeBot(input.accountRef);
            if (info.account.fingerprint !== input.fingerprint)
              throw new MessagingError('rebind-required');
            if (
              !info.connected ||
              !['reply-context-checked', 'reply-receipt-checked', 'reply-fence-checked'].every(
                (capability) => info.capabilities.includes(capability),
              )
            )
              throw new MessagingError('capability-unavailable');
            let raw;
            try {
              raw = await host.qualifyReplyChecked!(input.accountRef, input.route, {
                expectedFingerprint: input.fingerprint,
                signal: input.signal,
              });
            } catch (error) {
              const code =
                error !== null && typeof error === 'object' && 'code' in error
                  ? error.code
                  : undefined;
              throw new MessagingError(
                typeof code === 'string' &&
                  [
                    'reply-permission-denied',
                    'reply-window-expired',
                    'reply-limit-exceeded',
                    'reply-rate-limited',
                    'source-not-found',
                    'source-unavailable',
                    'stale-route',
                    'account-changed',
                    'capability-unavailable',
                    'cancelled',
                  ].includes(code)
                  ? code
                  : 'source-unavailable',
              );
            }
            input.signal.throwIfAborted();
            const route = z
              .object({
                messageId: identifier,
                conversationId: identifier,
                actorId: identifier,
                threadId: identifier.optional(),
                rootId: identifier.optional(),
                parentId: identifier.optional(),
              })
              .strict()
              .parse(raw);
            if (
              route.messageId !== input.route.messageId ||
              route.conversationId !== input.route.conversationId ||
              route.threadId !== input.route.threadId ||
              route.rootId !== input.route.rootId ||
              route.parentId !== input.route.parentId
            )
              throw new MessagingError('stale-route');
            return {
              messageId: route.messageId,
              conversationId: route.conversationId,
              actorId: route.actorId,
              ...(route.threadId === undefined ? {} : { threadId: route.threadId }),
              ...(route.rootId === undefined ? {} : { rootId: route.rootId }),
              ...(route.parentId === undefined ? {} : { parentId: route.parentId }),
            };
          },
        }
      : {}),
    ...dshImInbound(host, profile, rememberRuleCapability),
    ...(host.fileVersion === 1 &&
    typeof host.readSourceFile === 'function' &&
    typeof host.replyFileChecked === 'function'
      ? {
          async readFile(input: Parameters<NonNullable<MessagingProvider['readFile']>>[0]) {
            const info = await host.describeBot(input.accountRef);
            if (
              info.account.fingerprint !== input.fingerprint ||
              !info.capabilities.includes('source-file-checked') ||
              !files.readAllowed(
                (capability) => info.capabilities.includes(capability),
                input.attachment,
              )
            )
              throw new MessagingError('provider-incompatible');
            return host.readSourceFile!(input.accountRef, input.route, input.attachment, {
              expectedFingerprint: input.fingerprint,
              signal: input.signal,
            });
          },
          async replyFile(input: Parameters<NonNullable<MessagingProvider['replyFile']>>[0]) {
            try {
              const info = await host.describeBot(input.accountRef);
              if (
                info.account.fingerprint !== input.fingerprint ||
                !info.capabilities.includes('reply-file-checked') ||
                !files.replyAllowed(
                  (capability) => info.capabilities.includes(capability),
                  input.file,
                )
              )
                throw new MessagingProviderError('capability-unavailable', 'not-started');
              const receiptChecked = info.capabilities.includes('reply-file-receipt-checked');
              if (files.requireReceipt && !receiptChecked)
                throw new MessagingProviderError('capability-unavailable', 'not-started');
              const result = await host.replyFileChecked!(
                input.accountRef,
                input.route,
                files.replyPayload === 'full'
                  ? input.file
                  : { id: input.file.id, name: input.file.name, bytes: input.file.bytes },
                {
                  expectedFingerprint: input.fingerprint,
                  signal: input.signal,
                  ...(input.beforeSend === undefined ? {} : { beforeSend: input.beforeSend }),
                },
              );
              if (result.sent !== true)
                throw new MessagingProviderError('provider-result-unknown', 'unknown');
              if (receiptChecked) {
                const receipt = z
                  .object({
                    version: z.literal(1),
                    messageId: identifier,
                    conversationId: identifier,
                    identityKind: z.literal('client-acknowledgement').optional(),
                  })
                  .strict()
                  .safeParse(result.receipt);
                if (
                  !receipt.success ||
                  receipt.data.conversationId !== input.route.conversationId ||
                  (client
                    ? receipt.data.identityKind !== 'client-acknowledgement'
                    : receipt.data.identityKind !== undefined)
                )
                  throw new MessagingProviderError('provider-result-unknown', 'unknown');
                return {
                  accepted: true as const,
                  receipt: {
                    version: 1 as const,
                    messageId: receipt.data.messageId,
                    conversationId: receipt.data.conversationId,
                    ...(receipt.data.identityKind === undefined
                      ? {}
                      : { identityKind: receipt.data.identityKind }),
                  },
                };
              }
              return { accepted: true as const };
            } catch (error) {
              throw providerFailure(error);
            }
          },
        }
      : {}),
    ...(features.reachableConversations &&
    host.reachableConversationVersion === 1 &&
    typeof host.listReachableConversations === 'function' &&
    typeof host.postConversationChecked === 'function'
      ? {
          async reachable(input: Parameters<NonNullable<MessagingProvider['reachable']>>[0]) {
            input.signal.throwIfAborted();
            const info = await host.describeBot(input.accountRef);
            if (info.account.fingerprint !== input.fingerprint)
              throw new MessagingError('rebind-required');
            if (!info.capabilities.includes('reachable-conversations-checked'))
              throw new MessagingError('capability-unavailable');
            const page = await host.listReachableConversations!(input.accountRef, {
              expectedFingerprint: input.fingerprint,
              signal: input.signal,
              ...(input.cursor ? { cursor: input.cursor } : {}),
            });
            if (
              page?.version !== 1 ||
              !Array.isArray(page.conversations) ||
              page.conversations.length > 100 ||
              typeof page.hasMore !== 'boolean' ||
              (page.hasMore &&
                (typeof page.cursor !== 'string' || !page.cursor || page.cursor.length > 2048))
            )
              throw new MessagingError('provider-incompatible');
            return {
              version: 1 as const,
              conversations: page.conversations.map((value) => {
                if (
                  typeof value?.id !== 'string' ||
                  !value.id ||
                  value.id.length > 512 ||
                  value.kind !== 'group' ||
                  typeof value.name !== 'string' ||
                  value.name.length > 512
                )
                  throw new MessagingError('provider-incompatible');
                return { id: value.id, kind: value.kind, name: value.name };
              }),
              hasMore: page.hasMore,
              ...(page.hasMore ? { cursor: page.cursor! } : {}),
            };
          },
          async postConversation(
            input: Parameters<NonNullable<MessagingProvider['postConversation']>>[0],
          ) {
            try {
              input.signal.throwIfAborted();
              const info = await host.describeBot(input.accountRef);
              input.signal.throwIfAborted();
              if (info.account.fingerprint !== input.fingerprint)
                throw new MessagingProviderError('account-changed', 'not-started');
              if (!info.capabilities.includes('reachable-conversations-checked'))
                throw new MessagingProviderError('capability-unavailable', 'not-started');
            } catch (error) {
              if (error instanceof MessagingProviderError) throw error;
              throw new MessagingProviderError(
                input.signal.aborted ? 'cancelled' : 'provider-unavailable',
                'not-started',
              );
            }
            try {
              const result = await host.postConversationChecked!(
                input.accountRef,
                input.conversationId,
                input.text,
                {
                  expectedFingerprint: input.fingerprint,
                  signal: input.signal,
                  beforeSend: input.beforeSend,
                },
              );
              if (
                result?.sent !== true ||
                result.receipt?.version !== 1 ||
                result.receipt.conversationId !== input.conversationId ||
                typeof result.receipt.messageId !== 'string' ||
                !result.receipt.messageId ||
                result.receipt.messageId.length > 512
              )
                throw new MessagingProviderError('provider-result-unknown', 'unknown');
              return {
                accepted: true as const,
                receipt: {
                  version: 1 as const,
                  messageId: result.receipt.messageId,
                  conversationId: input.conversationId,
                },
              };
            } catch (error) {
              throw providerFailure(error);
            }
          },
        }
      : {}),
    ...(features.targetPost && host.receiptVersion === 1
      ? {
          async post(input: Parameters<NonNullable<MessagingProvider['post']>>[0]) {
            input.signal.throwIfAborted();
            const info = await host.describeBot(input.accountRef);
            if (info.account.fingerprint !== input.fingerprint)
              throw new MessagingProviderError('account-changed', 'not-started');
            if (
              !['proactive-receipt-checked', ...features.targetPost!.required].every((capability) =>
                info.capabilities.includes(capability),
              )
            )
              throw new MessagingProviderError('capability-unavailable', 'not-started');
            try {
              const result = await host.sendChecked(input.accountRef, input.targetRef, input.text, {
                expectedFingerprint: input.fingerprint,
                expectedTargetDigest: input.targetDigest,
                signal: input.signal,
                format: 'plain',
                receipt: true,
                ...(host.postFenceVersion === 1 ||
                info.capabilities.includes('proactive-fence-checked')
                  ? { beforeSend: input.beforeSend }
                  : {}),
              });
              const receipt = result.receipt;
              if (
                result.sent !== true ||
                receipt?.version !== 1 ||
                typeof receipt.messageId !== 'string' ||
                !receipt.messageId ||
                receipt.messageId.length > 512 ||
                receipt.conversationId !== input.conversationId ||
                (client
                  ? receipt.identityKind !== 'client-acknowledgement' ||
                    (receipt.serverMessageId !== undefined &&
                      (typeof receipt.serverMessageId !== 'string' ||
                        !/^\d{1,512}$/.test(receipt.serverMessageId)))
                  : receipt.identityKind !== undefined)
              )
                throw new MessagingProviderError('provider-result-unknown', 'unknown');
              return {
                accepted: true as const,
                receipt: {
                  version: 1 as const,
                  messageId: receipt.messageId,
                  conversationId: receipt.conversationId,
                  ...(receipt.identityKind ? { identityKind: receipt.identityKind } : {}),
                  ...(client && receipt.serverMessageId
                    ? { serverMessageId: receipt.serverMessageId }
                    : {}),
                },
              };
            } catch (error) {
              throw providerFailure(error);
            }
          },
        }
      : {}),
    async send(input) {
      try {
        if (profile.sendRequires) {
          const info = await host.describeBot(input.accountRef);
          if (info.account.fingerprint !== input.fingerprint)
            throw new MessagingProviderError('account-changed', 'not-started');
          if (!profile.sendRequires.every((capability) => info.capabilities.includes(capability)))
            throw new MessagingProviderError('capability-unavailable', 'not-started');
        }
        const result = await host.sendChecked(input.accountRef, input.targetRef, input.text, {
          expectedFingerprint: input.fingerprint,
          expectedTargetDigest: input.targetDigest,
          signal: input.signal,
          format: 'plain',
        });
        if (result.sent !== true)
          throw new MessagingProviderError('provider-result-unknown', 'unknown');
        return { accepted: true };
      } catch (error) {
        throw providerFailure(error);
      }
    },
  };
}

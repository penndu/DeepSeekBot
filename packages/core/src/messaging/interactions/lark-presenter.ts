import type { DshImOutboundService } from '../dsh-im.js';
import { MessagingError, MessagingProviderError, type MessagingProvider } from '../provider.js';

export function createLarkPresenter({
  host,
  cards,
  rememberRuleCapability,
  supportsAllOpaqueRule,
  providerFailure,
}: {
  host: DshImOutboundService;
  cards: boolean | undefined;
  rememberRuleCapability(
    ref: string,
    info: Awaited<ReturnType<DshImOutboundService['describeBot']>>,
  ): void;
  supportsAllOpaqueRule(ref: string, fingerprint: string): boolean;
  providerFailure(error: unknown): MessagingProviderError;
}): Pick<
  MessagingProvider,
  | 'approvalCard'
  | 'approvalRuleCardSupported'
  | 'approvalRuleAllOpaqueCardSupported'
  | 'questionCard'
> {
  return {
    ...(cards && host.approvalCardVersion === 1 && typeof host.approvalCardChecked === 'function'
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
            host.approvalRuleCardVersion === 2 && supportsAllOpaqueRule(ref, fingerprint),
        }
      : {}),
    ...(cards && host.questionCardVersion === 1 && typeof host.questionCardChecked === 'function'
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
  };
}

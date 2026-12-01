import { createHmac, randomBytes } from 'node:crypto';
import type {
  WireImConnectAccount,
  WireImConnectAccountResult,
} from '@botharness/host-protocol/wire';
import { z } from 'zod';
import { OWNER_HUMAN_CONTEXT, type HumanContext } from '../../humans/context.js';
import { invalidInput, type BridgeResult } from '../../kernel/method-utils.js';
import type { MessagingApp, OutboundMessaging } from '../../messaging/outbound-types.js';
import { isMessagingPlatform } from '../../messaging/platforms/index.js';
import { MessagingError } from '../../messaging/provider.js';
import type { ApprovalsBridgeDeps } from './methods.js';

const input = z
  .object({
    channelId: z.string().min(1),
    messageId: z.string().min(1),
    selection: z
      .object({
        id: z.string().regex(/^[a-f0-9]{64}$/u),
        confirmMove: z.literal(true).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

const platformInput = z.object({ platform: z.string() }).strict();
const signingKey = randomBytes(32);

export async function imConnectAccount(
  human: HumanContext,
  deps: ApprovalsBridgeDeps,
  payload: unknown,
  messagingCall: <T>(
    operation: (service: OutboundMessaging) => Promise<T>,
  ) => Promise<BridgeResult<T>>,
): Promise<BridgeResult<WireImConnectAccountResult>> {
  const parsed = input.safeParse(payload);
  if (!parsed.success) return invalidInput('Invalid IM setup account request');
  const { channelId, messageId, selection } = parsed.data;
  const ownerId = (deps.team?.ownerContext() ?? OWNER_HUMAN_CONTEXT).humanId;
  const channel = deps.channels.get(channelId);
  const bot = channel?.botSlug ? deps.registry.get(channel.botSlug) : undefined;
  const approval = deps.toolApproval;
  const request = deps.channels.message(channelId, messageId)?.toolApprovalRequest;
  if (
    human.caller === 'bot' ||
    human.humanId !== ownerId ||
    channel?.type !== 'dm' ||
    channel.humanParticipants !== undefined ||
    (channel.dmHumanId ?? bot?.ownerHumanId ?? ownerId) !== ownerId ||
    !bot ||
    (bot.ownerHumanId ?? ownerId) !== ownerId ||
    request?.toolName !== 'im_connect' ||
    !approval ||
    approval.status(bot.slug, messageId) !== 'pending'
  )
    return invalidInput('A pending IM setup request in the Owner’s private chat is required');
  deps.team?.approvals.requireRequest(human, channelId, messageId);

  let raw: unknown;
  try {
    raw = JSON.parse(request.input);
  } catch {
    return invalidInput('Invalid IM setup platform');
  }
  const args = platformInput.safeParse(raw);
  if (!args.success || !isMessagingPlatform(args.data.platform))
    return invalidInput('Invalid IM setup platform');
  const { platform } = args.data;

  return messagingCall<WireImConnectAccountResult>(async (service) => {
    const provider = `dsh-im/${platform}`;
    const read = async () => {
      const inventory = await service.appInventory(provider);
      return { ...inventory, apps: inventory.apps.filter((app) => app.platform === platform) };
    };
    const sign = (value: readonly unknown[]) =>
      createHmac('sha256', signingKey)
        .update(JSON.stringify([channelId, messageId, ...value]))
        .digest('hex');
    const describe = (app: MessagingApp): WireImConnectAccount | undefined => {
      if (
        app.unsupported ||
        app.bindingMismatch ||
        (app.reuseUnsupported && app.boundBotSlug !== bot.slug)
      )
        return undefined;
      const binding = app.bindingId;
      const revision = app.bindingRevision;
      if (app.boundBotSlug !== undefined && (binding === undefined || revision === undefined))
        return undefined;
      const identity = sign([
        provider,
        app.ref,
        app.fingerprint,
        app.boundBotSlug,
        binding,
        revision,
      ]);
      const id = sign([identity, app.connected]);
      const botName =
        app.boundBotSlug === undefined || app.boundBotSlug === bot.slug
          ? undefined
          : (deps.registry.get(app.boundBotSlug)?.displayName ?? app.boundBotSlug);
      const common = { id, identity, name: app.name };
      if (!app.connected)
        return {
          ...common,
          state: 'disconnected',
          accountRef: app.ref,
          ...(botName ? { botName } : {}),
        };
      if (app.boundBotSlug === bot.slug) return { ...common, state: 'bound-here' };
      if (botName) return { ...common, state: 'bound-elsewhere', botName };
      return { ...common, state: 'available' };
    };
    if (!selection) {
      const { apps, reconnectOnly } = await read();
      if (approval.status(bot.slug, messageId) !== 'pending')
        throw new MessagingError('identity-stale');
      const choices = apps.flatMap((app) => describe(app) ?? []);
      const reconnect = reconnectOnly.map(({ accountRef }): WireImConnectAccount => {
        const id = sign([provider, accountRef, 'reconnect-only']);
        return { id, identity: id, name: accountRef, accountRef, state: 'reconnect-only' };
      });
      return {
        kind: 'accounts',
        platform,
        choices: [...choices, ...reconnect],
        reuseUnavailable: apps.length > choices.length,
      };
    }

    const accepted = await approval.decide(
      human,
      bot.slug,
      messageId,
      'allowed-once',
      undefined,
      async (stillPending) => {
        const { apps } = await read();
        const app = apps.find((candidate) => describe(candidate)?.id === selection.id);
        if (!app?.connected) throw new MessagingError('identity-stale');
        const moving = app.boundBotSlug !== undefined && app.boundBotSlug !== bot.slug;
        if (moving && selection.confirmMove !== true) throw new MessagingError('confirm-required');
        const validate = () => {
          if (!stillPending()) throw new MessagingError('identity-stale');
        };
        validate();
        let bindingId = app.bindingId;
        if (app.boundBotSlug !== bot.slug) {
          const { bindingId: id, bindingRevision: revision } = app;
          if (moving && (id === undefined || revision === undefined))
            throw new MessagingError('identity-stale');
          const bound = await service.identity(
            bot.slug,
            {
              kind: 'bind',
              providerId: app.providerId,
              accountRef: app.ref,
              fingerprint: app.fingerprint,
            },
            {
              expected:
                moving && id !== undefined && revision !== undefined ? { id, revision } : null,
              validate,
            },
          );
          bindingId = bound.id;
        }
        const current = (await read()).apps.find(
          (candidate) =>
            candidate.ref === app.ref &&
            candidate.fingerprint === app.fingerprint &&
            candidate.bindingId === bindingId &&
            candidate.boundBotSlug === bot.slug &&
            candidate.connected &&
            !candidate.bindingMismatch &&
            !candidate.unsupported,
        );
        if (!current) throw new MessagingError('identity-stale');
      },
    );
    if (!accepted) throw new MessagingError('identity-stale');
    return { kind: 'accepted' };
  });
}

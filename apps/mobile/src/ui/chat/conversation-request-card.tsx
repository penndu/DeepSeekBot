import { memo, useMemo } from 'react';
import type { HostClient } from '@botharness/host-client/client';
import {
  type CardResolution,
  type ConversationMessage,
  type MessageCard,
} from '@botharness/host-client/conversation';
import type { Inbox } from '@botharness/host-client/inbox';
import {
  answerQuestion,
  decideApproval,
  decideConnectorRequest,
  handledHere,
  grantRequestPort,
  loadApproval,
  loadQuestion,
  type RequestRef,
} from '@botharness/host-client/requests';
import { useCreateFolder } from '../../host/member-permissions';
import { ApprovalCard } from './approval-card';
import { approvalPresetPort } from './approval-preset-port';
import { GrantRequestCard } from './grant-request-card';
import { requestAsker } from './request-bot-avatar';
import { PrivateInputCard } from './private-input-card';
import { TakeoverCard } from './takeover-card';
import { type BubbleGroup } from './bubble-shape';
import { QuestionCard } from './question-card';

export const REQUEST_CARDS: ReadonlySet<string> = new Set([
  'tool-approval',
  'user-question',
  'grant',
  'takeover',
  'private-input',
]);

export const RequestCard = memo(function RequestCard({
  client,
  inbox,
  message,
  card,
  botSlug,
  botName,
  resolution,
  focused,
  replyInChat,
  answeredHere,
  group,
}: {
  client: HostClient;
  inbox: Inbox | undefined;
  message: ConversationMessage;
  card: MessageCard;
  botSlug: string;
  botName: string;
  resolution: CardResolution | undefined;
  focused: boolean;
  replyInChat: boolean;
  answeredHere: boolean;
  group: BubbleGroup;
}) {
  const ref = useMemo<RequestRef>(
    () => ({ channelId: card.channelId, messageId: message.id, botSlug }),
    [card.channelId, message.id, botSlug],
  );
  const approval = useMemo(
    () => ({
      load: () => loadApproval(client, ref),
      decide: async (
        outcome: Parameters<typeof decideApproval>[2],
        rule?: Parameters<typeof decideApproval>[4],
      ) => {
        const result = await decideApproval(client, ref, outcome, 'app', rule);
        void inbox?.refresh();
        return result;
      },
      decideConnector: async (choice: Parameters<typeof decideConnectorRequest>[2]) => {
        const result = await decideConnectorRequest(client, ref, choice);
        void inbox?.refresh();
        return result;
      },
    }),
    [client, inbox, ref],
  );
  const question = useMemo(
    () => ({
      load: () => loadQuestion(client, ref),
      answer: async (answer: Parameters<typeof answerQuestion>[2]) => {
        const result = await answerQuestion(client, ref, answer);
        void inbox?.refresh();
        return result;
      },
    }),
    [client, inbox, ref],
  );
  const createFolder = useCreateFolder(client);
  const preset = useMemo(() => approvalPresetPort(client, botSlug, true), [client, botSlug]);
  const grant = useMemo(
    () => ({ ...grantRequestPort(client, ref, () => void inbox?.refresh()), createFolder }),
    [client, inbox, ref, createFolder],
  );

  const asker = useMemo(() => requestAsker(client, botSlug, botName), [client, botName, botSlug]);
  const subject = card.subject === undefined ? {} : { subject: card.subject };
  if (card.kind === 'takeover' && card.takeover !== undefined)
    return (
      <TakeoverCard
        client={client}
        target={ref}
        takeover={card.takeover}
        sentence={card.subject ?? message.body}
        outcome={resolution?.kind === 'takeover' ? resolution.outcome : undefined}
        focused={focused}
        group={group}
      />
    );
  if (card.kind === 'private-input')
    return (
      <PrivateInputCard
        target={ref}
        botName={botName}
        purpose={card.subject}
        resolved={resolution?.kind === 'private-input'}
        focused={focused}
        group={group}
      />
    );
  if (card.kind === 'grant')
    return (
      <GrantRequestCard
        port={grant}
        botName={botName}
        resolved={card.resolved === true || resolution?.kind === 'grant'}
        decidedHere={handledHere(ref)}
        focused={focused}
        group={group}
      />
    );
  if (card.kind === 'tool-approval')
    return (
      <ApprovalCard
        port={approval}
        asker={asker}
        contentCleared={message.source?.message.contentPurge !== undefined}
        {...(card.approvalContent === undefined ? {} : { content: card.approvalContent })}
        {...subject}
        {...(card.command === undefined ? {} : { command: card.command })}
        {...(resolution?.kind === 'tool-approval' ? { resolution } : {})}
        decidedHere={handledHere(ref)}
        focused={focused}
        group={group}
        preset={preset}
      />
    );
  return (
    <QuestionCard
      port={question}
      botName={botName}
      {...subject}
      {...(resolution?.kind === 'user-question' ? { resolution } : {})}
      focused={focused}
      group={group}
      replyInChat={replyInChat}
      expandInput
      answeredHere={answeredHere || handledHere(ref)}
    />
  );
});

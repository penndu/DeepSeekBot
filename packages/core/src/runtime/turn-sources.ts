import type { HumanContext } from '../humans/context.js';
import type { ToolApprovalActor } from '../workspaces/tool-approval-actor.js';

export interface TurnAnswer {
  human: HumanContext;
  actor?: ToolApprovalActor | undefined;
}

export interface TurnShown {
  readonly eventIds: Set<string>;
  readonly messages: Set<string>;
  readonly answers: TurnAnswer[];
}

export interface TurnSource {
  sessionId: string;
  eventIds: Set<string>;
  acceptedEventIds: Set<string>;
  readAdmissions: Set<string>;
  shown: TurnShown;
  revisited: boolean;
  inboundChannelId: string | undefined;
  steeredChannelIds: Set<string>;
  memoryObservation: 'source-event' | 'recovered-question';
}

export function turnShown(eventIds: Iterable<string> = []): TurnShown {
  return { eventIds: new Set(eventIds), messages: new Set(), answers: [] };
}

export function noteShown(
  turn: TurnSource | undefined,
  readAdmissions: ReadonlySet<string>,
  shown: {
    eventIds?: readonly string[];
    messages?: ReadonlyArray<{ channelId: string; message: { id: string } }>;
  },
): void {
  if (turn?.readAdmissions !== readAdmissions) return;
  for (const id of shown.eventIds ?? []) turn.shown.eventIds.add(id);
  for (const { channelId, message } of shown.messages ?? [])
    turn.shown.messages.add(JSON.stringify([channelId, message.id]));
}

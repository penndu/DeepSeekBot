export interface TurnSource {
  sessionId: string;
  eventIds: Set<string>;
  acceptedEventIds: Set<string>;
  readAdmissions: Set<string>;
  revisited: boolean;
  inboundChannelId: string | undefined;
  steeredChannelIds: Set<string>;
  memoryObservation: 'source-event' | 'recovered-question';
}

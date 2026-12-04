import type { FeedbackFailure } from '@botharness/host-protocol/feedback-failure';
import type { BackupFailureDetails } from '@botharness/host-protocol/profile-backup-error';
import type { BotCreateStep } from './bot-create-cli.js';

export class CliLiveError extends Error {
  details?:
    | FeedbackFailure
    | BackupFailureDetails
    | {
        permission?: string;
        path?: string;
        spaceId?: string;
        route?: string;
        sessionId?: string;
        botSlug?: string;
      };
  operation?: string;
  status?: number;
  constructor(
    readonly code: string,
    message: string,
    readonly receipt?: { channelId: string; messageId: string },
    readonly authorization?: { attemptId: string },
    readonly creation?: {
      bot?: { id: string; name: string };
      steps: BotCreateStep[];
      outcome: 'created' | 'not-created' | 'unknown';
      operation?: {
        operationKey: string;
        status: 'created' | 'not-created' | 'unknown';
        botSlug?: string;
      };
    },
  ) {
    super(message);
  }
}

import type { HostClient } from '@botharness/host-client/client';
import {
  feedbackRatingSchema,
  feedbackSelectionSchema,
  feedbackPreviewSchema,
  feedbackReceiptSchema,
  feedbackErrorSchema,
  type FeedbackPreview,
  type FeedbackReceipt,
  type FeedbackSelectionInput,
  type FeedbackRatingInput,
} from '../../../../packages/core/src/diagnostics/feedback-contract';

export const FEEDBACK_DOWNLOAD_CHUNK = 256 * 1024;

export function createMessageFeedback(client: Pick<HostClient, 'api'>) {
  async function request(action: 'preview' | 'submit', body: Record<string, unknown>) {
    const answer = await client.api('/api/botharness/message-feedback/' + action, {
      body,
      timeoutMs: 75_000,
    });
    if (answer.status >= 400) {
      const error = feedbackErrorSchema.safeParse(answer.body);
      throw new Error(error.success ? error.data.error.code : 'feedback-unavailable');
    }
    return answer.body;
  }
  async function read(body: Record<string, unknown>): Promise<Uint8Array> {
    const answer = await client.api('/api/botharness/message-feedback/download', {
      body,
      response: 'bytes',
      timeoutMs: 75_000,
    });
    if (!(answer.body instanceof Uint8Array)) {
      const error = feedbackErrorSchema.safeParse(answer.body);
      throw new Error(error.success ? error.data.error.code : 'download-failed');
    }
    return answer.body;
  }
  return {
    async download(token: string, bytes?: number): Promise<Uint8Array> {
      if (bytes === undefined || bytes <= FEEDBACK_DOWNLOAD_CHUNK) return read({ token });
      const archive = new Uint8Array(bytes);
      for (let offset = 0; offset < bytes;) {
        let chunk: Uint8Array;
        try {
          chunk = await read({ token, offset, length: FEEDBACK_DOWNLOAD_CHUNK });
        } catch (error) {
          if (offset === 0 && error instanceof Error && error.message === 'invalid-input')
            return read({ token });
          throw error;
        }
        if (chunk.length === 0 || offset + chunk.length > bytes) throw new Error('download-failed');
        archive.set(chunk, offset);
        offset += chunk.length;
      }
      return archive;
    },
    async preview(selection: FeedbackSelectionInput): Promise<FeedbackPreview> {
      return feedbackPreviewSchema.parse(
        await request('preview', feedbackSelectionSchema.parse(selection)),
      );
    },
    async submit(report: {
      token: string;
      feedback: FeedbackRatingInput;
    }): Promise<FeedbackReceipt> {
      return feedbackReceiptSchema.parse(
        await request('submit', {
          token: report.token,
          feedback: feedbackRatingSchema.parse(report.feedback),
        }),
      );
    },
  };
}

export type {
  FeedbackPreview,
  FeedbackReceipt,
} from '../../../../packages/core/src/diagnostics/feedback-contract';

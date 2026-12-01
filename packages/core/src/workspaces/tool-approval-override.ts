import { randomUUID } from 'node:crypto';

import type { ChannelMessage } from '../channels/channel.js';
import type { ChannelStore } from '../channels/store.js';
import type { HumanContext } from '../humans/context.js';
import { approvalOverrideKey } from './tool-approval-review.js';
import type { AutoRejectionOverrideResult } from './tool-approval-types.js';

function bounded(set: Set<string>, limit: number): void {
  while (set.size > limit) set.delete(set.values().next().value!);
}

export async function overrideAutoRejection(
  human: HumanContext,
  channelId: string,
  recordMessageId: string,
  state: {
    channels: Pick<ChannelStore, 'message' | 'appendMessage'>;
    overrides: Set<string>;
    overridden: Set<string>;
  },
): Promise<AutoRejectionOverrideResult> {
  const record = state.channels.message(channelId, recordMessageId)?.toolAutoApproval;
  if (record === undefined || record.outcome !== 'rejected')
    return { ok: false, code: 'not-rejected' };
  const recordKey = channelId + ':' + recordMessageId;
  if (state.overridden.has(recordKey)) return { ok: false, code: 'already-overridden' };
  state.overridden.add(recordKey);
  const message: ChannelMessage = {
    id: randomUUID(),
    at: new Date().toISOString(),
    author: { kind: 'human' },
    body: '已允许这一次被自动拒绝的 ' + record.toolName + ' 调用',
    replyTo: recordMessageId,
    toolAutoApprovalOverride: {
      recordMessageId,
      botSlug: record.botSlug,
      sessionId: record.sessionId,
      toolName: record.toolName,
    },
  };
  let appended: ChannelMessage | undefined;
  try {
    appended = await state.channels.appendMessage(human, channelId, message);
  } catch {
    appended = undefined;
  }
  if (appended === undefined) {
    state.overridden.delete(recordKey);
    return { ok: false, code: 'unavailable' };
  }
  bounded(state.overridden, 1024);
  state.overrides.add(approvalOverrideKey(record));
  bounded(state.overrides, 256);
  return { ok: true, message: appended };
}

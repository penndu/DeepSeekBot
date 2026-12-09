import type { ChannelMessage } from './store.js';

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '🎉', '👀', '✅'] as const;

export function reactableMessage(message: ChannelMessage): boolean {
  return (
    message.author.kind !== 'system' &&
    message.botDmAction === undefined &&
    message.botCreateAction === undefined &&
    message.botChannelPost === undefined &&
    message.memoryCommit === undefined &&
    message.channelRevision !== undefined &&
    message.pending !== true &&
    message.streaming !== true &&
    message.failed === undefined &&
    message.contentPurged !== true
  );
}

import type { ChannelStore } from '../../channels/store.js';
import type { ChannelUserQuestions } from '../../channels/user-questions.js';
import type { ChannelToolApproval } from '../../workspaces/tool-approval.js';

export type ApprovalSettlement = Pick<
  ChannelToolApproval,
  'decide' | 'pending' | 'rule' | 'ruleScope' | 'subscribe'
>;
export type QuestionSettlement = Pick<
  ChannelUserQuestions,
  'answer' | 'observe' | 'pending' | 'reconcile'
>;
export type RequestMessages = Pick<ChannelStore, 'message' | 'readMessages'>;

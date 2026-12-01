export interface WireApprovalReviewerRoute {
  provider: string;
  model: string;
  reasoningEffort?: string;
}

export interface WireApprovalReviewerModelView {
  follows: 'bot' | 'model' | 'invalid';
  model: WireApprovalReviewerRoute | null;
  available?: boolean;
  unavailableReason?: string;
}

export type WireBotApprovalReviewerOverride = WireApprovalReviewerRoute | 'bot' | null;

export interface WireBotApprovalReviewerModelView {
  override: WireBotApprovalReviewerOverride;
  effective: WireApprovalReviewerModelView & { source: 'host' | 'bot' };
}

export type AssignmentExecutionWait = 'waiting-human' | 'waiting-capacity';

export interface AssignmentApprovalWaitLease {
  resume(): Promise<void>;
  release(): void;
}

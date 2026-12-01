export interface TobManagementProposal {
  readonly command: string;
  readonly target: string;
  readonly previousValue: unknown;
  readonly patch: unknown;
  readonly expectedRevision?: number;
  readonly via?: 'cli';
  readonly explicitApproval?: true;
}

export type TobCliExecutionGuard = (() => void) & { readonly reviewed?: true };

export type PreparedTobOperation = (
  | { readonly proposal: TobManagementProposal; readonly completed?: never }
  | { readonly proposal?: undefined; readonly completed?: true }
) & {
  run(guard: TobCliExecutionGuard, beforeEffect?: () => void): unknown | Promise<unknown>;
};

export interface TobCliCapability {
  command: string;
  description: string;
  write: boolean;
}

export type PrepareTobOperation = (
  command: string,
  args: Record<string, unknown>,
  signal?: AbortSignal,
) => PreparedTobOperation | undefined | Promise<PreparedTobOperation | undefined>;

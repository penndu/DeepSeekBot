import { HarnessError } from '@deepseek-ai/dsh-llm';
import type { BridgeResult } from '../kernel/method-utils.js';

export class TeamError extends HarnessError {
  constructor(
    code: string,
    readonly retryAfterSeconds?: number,
    readonly details?: Record<string, unknown>,
  ) {
    super(code, code);
  }
}

export function teamFailure(error: TeamError): BridgeResult<never> {
  return {
    ok: false,
    error: {
      code: error.code,
      message: error.code,
      ...(error.details ? { details: error.details } : {}),
    },
  };
}

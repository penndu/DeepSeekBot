import { HarnessError } from '@deepseek-ai/dsh-llm';

export class DirectBotToolError extends HarnessError {
  constructor(code: string, message: string) {
    super(message, code);
    this.name = 'DirectBotToolError';
  }
}

export interface DirectBotToolCall {
  callId: string;
  tool: string;
  args: Record<string, unknown>;
  at: string;
  durationMs: number;
  outcome: 'ok' | 'error';
  result: string;
}

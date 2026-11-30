import type { ToolExecution } from '@deepseek-ai/dsh-tools';

import type { TrackedCall } from './tool-approval-types.js';

export function connectorActionOf(
  input: string,
  summarize: ((args: unknown) => TrackedCall['connectorAction']) | undefined,
): TrackedCall['connectorAction'] {
  try {
    return summarize?.(JSON.parse(input));
  } catch {
    return undefined;
  }
}

export function inputOf(execution: ToolExecution): string | undefined {
  try {
    const input = JSON.stringify(execution.arguments, null, 2);
    return typeof input === 'string' && input.length > 0 ? input : undefined;
  } catch {
    return undefined;
  }
}

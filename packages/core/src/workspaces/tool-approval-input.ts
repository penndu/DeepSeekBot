import type { ToolExecution } from '@deepseek-ai/dsh-tools';

import { UNAVAILABLE_CONNECTOR_ACTION } from '@botharness/host-protocol/connector-action';

import type { TrackedCall } from './tool-approval-types.js';

export function connectorActionOf(
  input: string,
  summarize: ((args: unknown) => TrackedCall['connectorAction']) | undefined,
): TrackedCall['connectorAction'] {
  if (summarize === undefined) return undefined;
  try {
    return summarize(JSON.parse(input)) ?? UNAVAILABLE_CONNECTOR_ACTION;
  } catch {
    return UNAVAILABLE_CONNECTOR_ACTION;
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

import type { Agent } from '@deepseek-ai/dsh-agent';
import type { ToolExecution } from '@deepseek-ai/dsh-tools';

export function engineToolExecution(request: {
  session: Pick<Agent['session'], 'id' | 'header' | 'snapshotEvents'>;
  callId: string;
  toolName: string;
  input: Record<string, unknown>;
  signal: AbortSignal;
}): ToolExecution {
  const agent = {
    id: `engine:${request.session.id}`,
    session: request.session,
  } as unknown as Agent;
  return {
    name: request.toolName,
    callId: request.callId,
    arguments: Object.freeze(structuredClone(request.input)),
    agent,
    signal: request.signal,
  } as unknown as ToolExecution;
}

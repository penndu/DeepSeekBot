import type { Session } from '@deepseek-ai/dsh-session';
import type { EngineCliEnvironment, EngineEvent, EngineSubagentStep } from './engine-session.js';

const SHELL_TOOLS = new Set(['shell', 'Bash', 'PowerShell']);
const CLI_COMMAND = /\bdeepseekbot\b/iu;

export interface EngineCliCall {
  session: Session;
  callId: string;
  signal: AbortSignal;
}

export class EngineCliScope {
  readonly #shells = new Map<string, AbortController>();
  readonly #subagents = new Set<string>();

  constructor(
    private readonly session: Session,
    private readonly signal: AbortSignal,
  ) {}

  capture(): EngineCliCall | undefined {
    if (this.signal.aborted || this.#subagents.size !== 0 || this.#shells.size !== 1) return;
    for (const [callId, controller] of this.#shells) {
      return {
        session: this.session,
        callId,
        signal: AbortSignal.any([this.signal, controller.signal]),
      };
    }
  }

  observe(event: EngineEvent): void {
    switch (event.kind) {
      case 'tool-call':
        if (
          SHELL_TOOLS.has(event.name) &&
          CLI_COMMAND.test(event.arguments) &&
          this.#subagents.size === 0 &&
          !this.#shells.has(event.callId)
        ) {
          for (const controller of this.#shells.values()) controller.abort();
          this.#shells.set(event.callId, new AbortController());
        }
        break;
      case 'tool-result':
        this.#shells.get(event.callId)?.abort();
        this.#shells.delete(event.callId);
        break;
      case 'subagent-start':
      case 'subagent-step':
        this.#subagents.add(event.subagentId);
        for (const controller of this.#shells.values()) controller.abort();
        this.#shells.clear();
        break;
      case 'subagent-end':
        this.#subagents.delete(event.subagentId);
        break;
      case 'approval':
      case 'rate-limit':
      case 'reasoning':
      case 'text':
        break;
    }
  }

  close(): void {
    for (const controller of this.#shells.values()) controller.abort();
    this.#shells.clear();
  }
}

export function redactEngineCliOutput(
  event: EngineEvent,
  broker: NonNullable<EngineCliEnvironment['broker']>,
): EngineEvent {
  const scrub = (text: string) =>
    text.replaceAll(broker.token, '[redacted]').replaceAll(broker.endpoint, '[scoped-cli]');
  const step = (value: EngineSubagentStep): EngineSubagentStep => {
    if (value.kind === 'tool-call') return { ...value, arguments: scrub(value.arguments) };
    return { ...value, text: scrub(value.text) };
  };
  switch (event.kind) {
    case 'tool-call':
    case 'tool-result':
    case 'text':
    case 'reasoning':
      return step(event);
    case 'subagent-step':
      return { ...event, step: step(event.step) };
    case 'subagent-end':
      return event.result === undefined ? event : { ...event, result: scrub(event.result) };
    case 'approval':
    case 'rate-limit':
    case 'subagent-start':
      return event;
  }
}

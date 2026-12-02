import type { Session } from '@deepseek-ai/dsh-session';
import { redactTobCliOutput } from '../kernel/tob-cli-output.js';
import type { EngineCliEnvironment, EngineEvent, EngineSubagentStep } from './engine-session.js';

const SHELL_TOOLS = new Set(['shell', 'Bash', 'PowerShell']);
const CLI_COMMAND = /\bdeepseekbot\b/iu;

function mentionsCli(argumentsText: string, codexFileTransport: boolean): boolean {
  if (!codexFileTransport) return CLI_COMMAND.test(argumentsText);
  try {
    const input: unknown = JSON.parse(argumentsText);
    return (
      typeof input === 'object' &&
      input !== null &&
      'command' in input &&
      typeof input.command === 'string' &&
      CLI_COMMAND.test(input.command)
    );
  } catch {
    return false;
  }
}

export interface EngineCliCall {
  session: Session;
  callId: string;
  signal: AbortSignal;
}

export class EngineCliScope {
  readonly #shells = new Map<string, AbortController>();
  #closed = false;

  constructor(
    private readonly session: Session,
    private readonly signal: AbortSignal,
    private readonly codexFileTransport = false,
  ) {}

  capture(callId: string): EngineCliCall | undefined {
    const shell = this.#shells.get(callId);
    if (shell === undefined || this.signal.aborted || this.#closed) return;
    return {
      session: this.session,
      callId,
      signal: AbortSignal.any([this.signal, shell.signal]),
    };
  }

  observe(event: EngineEvent): void {
    if (this.#closed) return;
    switch (event.kind) {
      case 'tool-call':
        if (
          SHELL_TOOLS.has(event.name) &&
          event.callId !== '' &&
          mentionsCli(event.arguments, this.codexFileTransport) &&
          !this.#shells.has(event.callId)
        ) {
          this.#shells.set(event.callId, new AbortController());
        }
        break;
      case 'tool-result':
        this.#shells.get(event.callId)?.abort();
        this.#shells.delete(event.callId);
        break;
      case 'subagent-start':
      case 'subagent-step':
      case 'subagent-end':
      case 'approval':
      case 'rate-limit':
      case 'reasoning':
      case 'text':
        break;
    }
  }

  close(): void {
    this.#closed = true;
    for (const controller of this.#shells.values()) controller.abort();
    this.#shells.clear();
  }
}

export function redactEngineCliOutput(
  event: EngineEvent,
  broker: NonNullable<EngineCliEnvironment['broker']>,
): EngineEvent {
  const scrub = (text: string) => redactTobCliOutput(text, broker);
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
      return { ...event, summary: scrub(event.summary) };
    case 'subagent-start':
      return {
        ...event,
        title: scrub(event.title),
        ...(event.prompt === undefined ? {} : { prompt: scrub(event.prompt) }),
      };
    case 'rate-limit':
      return event;
  }
}

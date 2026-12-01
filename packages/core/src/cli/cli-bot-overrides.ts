import { BOT_OVERRIDE_SECTIONS, type BotOverrideSection } from '../kernel/bot-override-sections.js';
import { CliLiveError } from './cli-live-error.js';

type Rpc = (method: string, payload: Record<string, unknown>) => Promise<unknown>;

export const BOT_OVERRIDE_COMMANDS = [
  {
    command: 'bot-overrides',
    description: `list your Bots that set their own value instead of the Host default (<${BOT_OVERRIDE_SECTIONS.join('|')}>)`,
  },
] as const;

export function isBotOverrideCommand(command: string): boolean {
  return command === 'bot-overrides';
}

export async function runBotOverrideCommand(
  rest: string[],
  connect: () => Promise<Rpc>,
): Promise<unknown> {
  const section = rest[0] as BotOverrideSection | undefined;
  if (rest.length !== 1 || section === undefined || !BOT_OVERRIDE_SECTIONS.includes(section))
    throw new CliLiveError(
      'usage',
      `bot-overrides needs one section: ${BOT_OVERRIDE_SECTIONS.join(', ')}.`,
    );
  return (await connect())('botOverrides', { section });
}

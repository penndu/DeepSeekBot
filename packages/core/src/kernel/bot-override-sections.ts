export const BOT_OVERRIDE_SECTIONS = [
  'approvals',
  'prompts',
  'voice',
  'connectors',
  'loadouts',
] as const;

export type BotOverrideSection = (typeof BOT_OVERRIDE_SECTIONS)[number];

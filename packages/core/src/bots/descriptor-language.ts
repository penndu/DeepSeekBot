export const MARKETPLACE_LANGUAGES = ['zh', 'en'] as const;

export type MarketplaceLanguage = (typeof MARKETPLACE_LANGUAGES)[number];

const LANGUAGE_TAG = /^([a-z]{2,3})(?:[-_][a-z0-9]{1,8})*$/iu;

export function parseMarketplaceLanguage(
  value: string | null | undefined,
): MarketplaceLanguage | undefined {
  const base = LANGUAGE_TAG.exec(value?.trim() ?? '')?.[1]?.toLowerCase();
  return base === 'zh' || base === 'en' ? base : undefined;
}

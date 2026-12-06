import { CliLiveError } from './cli-live-error.js';

const TRANSCRIPT_PAGE_FLAGS = [
  ['before', 'before'],
  ['limit', 'limit'],
  ['maxBytes', 'max-bytes'],
] as const;

export function transcriptPageArgs(values: {
  before?: string | undefined;
  limit?: string | undefined;
  'max-bytes'?: string | undefined;
}): Record<string, number> {
  const page: Record<string, number> = {};
  for (const [key, flag] of TRANSCRIPT_PAGE_FLAGS) {
    const value = values[flag];
    if (value === undefined) continue;
    const number = Number(value);
    if (!Number.isSafeInteger(number))
      throw new CliLiveError('usage', `session-transcript --${flag} needs an integer.`);
    page[key] = number;
  }
  return page;
}

export function channelListArgs(values: {
  preview?: boolean | undefined;
  limit?: string | undefined;
  cursor?: string | undefined;
}): Record<string, unknown> {
  const limit = values.limit === undefined ? undefined : Number(values.limit);
  if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1 || limit > 200))
    throw new CliLiveError('usage', 'channels --limit must be an integer from 1 to 200.');
  return {
    ...(values.preview ? { preview: true } : {}),
    ...(limit === undefined ? {} : { limit }),
    ...(values.cursor === undefined ? {} : { cursor: values.cursor }),
  };
}

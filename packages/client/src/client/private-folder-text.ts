import {
  privateFolderRefused,
  type PrivateFolderClash,
  type PrivateFolderClashCode,
} from '@botharness/host-client/private-folders';

import { errorMessage } from './bridge.js';
import type { BotHarnessTranslate } from './locale.js';

const CLASH_KEYS = {
  'private-folder-overlap': 'privateFolders.clash.overlap',
  'private-folder-granted': 'privateFolders.clash.granted',
  'private-folder-session-root': 'privateFolders.clash.session',
  'private-folder-tool': 'privateFolders.clash.tool',
  'private-folder-host-data': 'privateFolders.clash.hostData',
  'private-folder-system': 'privateFolders.clash.system',
  'private-folder-node': 'privateFolders.clash.node',
} as const satisfies Record<PrivateFolderClashCode, string>;

export function privateFolderClashText(
  t: BotHarnessTranslate,
  { code, path, botSlug }: PrivateFolderClash,
  botName?: string,
): string {
  const bot = botName ?? botSlug;
  if (path === undefined || (code === 'private-folder-granted' && bot === undefined))
    return t('privateFolders.clash.other');
  return t(CLASH_KEYS[code], { path, bot: bot ?? '' });
}

export function grantErrorText(t: BotHarnessTranslate, cause: unknown): string {
  return privateFolderRefused(cause) ? t('privateFolders.refused') : errorMessage(cause);
}

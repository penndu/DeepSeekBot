import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import type { HostClient } from '@botharness/host-client/client';
import { readMemoryFile } from '@botharness/host-client/memory';

function fileName(path: string): string {
  const name = (path.split('/').at(-1) ?? '').replace(/[\\\u0000-\u001f\u007f]/gu, '_').trim();
  return name === '' ? 'memory-file' : name;
}

export async function shareMemoryFile(
  client: Pick<HostClient, 'api'>,
  slug: string,
  path: string,
  size: number,
): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('sharing-unavailable');
  const bytes = await readMemoryFile(client, slug, path, size);
  const file = new File(Paths.cache, fileName(path));
  try {
    if (file.exists) file.delete();
    await file.write(bytes);
    await Sharing.shareAsync(file.uri, { dialogTitle: fileName(path) });
  } finally {
    if (file.exists) file.delete();
  }
}

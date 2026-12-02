import { File, Paths } from 'expo-file-system';

import { alertBanners } from './alert-banners';

const file = () => new File(Paths.document, 'deepseekbot-seen-banners.json');

export function rememberSeenBanners(): void {
  alertBanners.remember({
    read() {
      const stored = file();
      return stored.exists ? (JSON.parse(stored.textSync()) as unknown) : undefined;
    },
    write(keys) {
      const stored = file();
      if (!stored.exists) stored.create();
      stored.writeSync(JSON.stringify(keys));
    },
  });
}

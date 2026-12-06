import { Platform } from 'react-native';

export function readFailureReport(
  title: string,
  detail: string,
  device: {
    platform: string;
    osVersion: string | null;
    version: string | null;
    build: string | null;
  },
  at: Date = new Date(),
): string {
  return [
    `Failure: ${title.replace(/[:：]\s*$/u, '')}`,
    `Detail: ${detail}`,
    `App: ${device.version ?? 'unknown'} (${device.build ?? 'unknown'})`,
    `Device: ${device.platform} ${device.osVersion ?? ''}`.trimEnd(),
    `Time: ${at.toISOString()}`,
  ].join('\n');
}

export async function copyFailureReport(title: string, detail: string): Promise<void> {
  const [application, clipboard] = await Promise.all([
    import('expo-application'),
    import('expo-clipboard'),
  ]);
  await clipboard.setStringAsync(
    readFailureReport(title, detail, {
      platform: Platform.OS,
      osVersion: String(Platform.Version),
      version: application.nativeApplicationVersion,
      build: application.nativeBuildVersion,
    }),
  );
}

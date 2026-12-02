export function desktopZoomVersionCommand(
  desktopApp: string,
  platform: 'darwin' | 'win32',
): { command: string; args: string[]; executable?: string };

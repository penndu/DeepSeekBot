import { execFileSync } from 'node:child_process';
import { lstatSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';

function refuse(code) {
  throw Object.assign(Error(code), { code });
}

function powerShellArgs(script) {
  return [
    '-NoProfile',
    '-NonInteractive',
    '-EncodedCommand',
    Buffer.from(
      "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; " +
        script,
      'utf16le',
    ).toString('base64'),
  ];
}

export function desktopZoomPowerShell(script, run = execFileSync, options = {}) {
  return run('powershell.exe', powerShellArgs(script), {
    encoding: 'utf8',
    timeout: 15000,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  });
}

export function desktopZoomWindowsProcesses(run = execFileSync) {
  const output = desktopZoomPowerShell(
    'ConvertTo-Json -Compress -InputObject @(Get-CimInstance Win32_Process | ' +
      'Select-Object ProcessId,ParentProcessId,ExecutablePath,CommandLine)',
    run,
  );
  const rows = JSON.parse(String(output).replace(/^\uFEFF/, ''));
  if (!Array.isArray(rows)) refuse('desktop-zoom-setup-process-query-invalid');
  return rows;
}

export function desktopZoomWindowsListener(port, run = execFileSync) {
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535)
    throw Error('zoom-windows-debug-port-invalid');
  return JSON.parse(
    String(
      desktopZoomPowerShell(
        `ConvertTo-Json -Compress -InputObject @(Get-NetTCPConnection -LocalPort ${port} -State Listen | Select-Object LocalAddress,OwningProcess)`,
        run,
      ),
    ).replace(/^\uFEFF/, ''),
  );
}

export function desktopZoomVersionCommand(desktopApp, platform) {
  if (platform === 'darwin')
    return {
      command: '/usr/libexec/PlistBuddy',
      args: ['-c', 'Print :CFBundleShortVersionString', join(desktopApp, 'Contents/Info.plist')],
    };
  const app = realpathSync(desktopApp);
  const executable = lstatSync(app).isDirectory()
    ? realpathSync(join(app, 'DeepSeek Harness.exe'))
    : app;
  const literal = executable.replaceAll("'", "''");
  return {
    command: 'powershell.exe',
    args: powerShellArgs(`(Get-Item -LiteralPath '${literal}').VersionInfo.FileVersion`),
    executable,
  };
}

export function inspectDesktopZoomApp({
  desktopApp,
  platform = process.platform,
  run = execFileSync,
  options = {},
}) {
  const app = realpathSync(desktopApp);
  if (platform !== 'darwin' && platform !== 'win32')
    refuse('desktop-zoom-setup-platform-unsupported');
  const { command, args, executable } = desktopZoomVersionCommand(app, platform);
  const resources = executable
    ? join(dirname(executable), 'resources')
    : join(app, 'Contents/Resources');
  const pnpm = join(resources, 'runtime/primary-runtime/dependencies/pnpm/bin/pnpm.mjs');
  const version = String(run(command, args, options)).trim();
  if (!lstatSync(pnpm).isFile()) refuse('desktop-zoom-setup-package-manager-unavailable');
  return { app, executable, pnpm, version };
}

export function desktopZoomPath(value) {
  return String(value)
    .replaceAll('\\', '/')
    .replace(/^\/\/\?\//, '')
    .toLowerCase();
}

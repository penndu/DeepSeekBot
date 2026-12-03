export function assertDebugApkWorktreePath(platform, root) {
  if (platform === 'win32' && root.length > 30)
    throw new Error(
      'Use a short physical batch worktree path (at most 30 characters, e.g. D:/bhqa/1). AGP launches prefab_command.bat inside pnpm dependencies; short CMake staging and modern Ninja alone cannot fix that Windows path limit.',
    );
}

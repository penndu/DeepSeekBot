import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';

export interface ReleaseRuntime {
  version: string;
  evaluate(
    manifest: object,
    exemptions: Record<string, readonly string[]>,
    version: string,
  ): { requirements: Record<string, string> } | undefined;
}

export async function nativeReleaseRuntime(): Promise<ReleaseRuntime | undefined> {
  const entry = process.argv[1];
  if (entry === undefined || !isAbsolute(entry)) return undefined;
  try {
    const require = createRequire(realpathSync(entry));
    const boot = await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-app-boot')).href);
    if (
      typeof boot.getDshRuntimeVersion !== 'function' ||
      typeof boot.evaluatePluginCompatibility !== 'function'
    )
      return undefined;
    return { version: boot.getDshRuntimeVersion(), evaluate: boot.evaluatePluginCompatibility };
  } catch {
    return undefined;
  }
}

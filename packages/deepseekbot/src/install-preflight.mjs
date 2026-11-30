import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

export function installPreflight(args, env) {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      options: { profile: { type: 'string' }, home: { type: 'string' } },
    }));
  } catch {
    return {
      error: {
        code: 'usage',
        message: 'Usage: deepseekbot install-preflight --profile <name> [--home <DSH home>]',
      },
    };
  }
  const { profile } = values;
  if (typeof profile !== 'string' || !/^[A-Za-z0-9_-]+$/u.test(profile))
    return { error: { code: 'usage', message: 'Pass a valid DSH Profile name with --profile.' } };

  const configuredHome = values.home ?? (env.DSH_HOME?.trim() ? env.DSH_HOME : '~/.dsh');
  const home = resolve(
    /^~(?:[/\\]|$)/u.test(configuredHome)
      ? join(homedir(), configuredHome.slice(2))
      : configuredHome,
  );
  const path = join(home, 'profiles', profile, 'package.json');
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(path, 'utf8'));
    if (typeof manifest !== 'object' || manifest === null || Array.isArray(manifest))
      throw new TypeError('Expected a Profile manifest object');
  } catch (error) {
    if (error.code === 'ENOENT') return { ok: true, profile };
    return {
      error: {
        code: 'profile-unreadable',
        message: 'Check the selected Profile manifest before installing Tobs.',
      },
    };
  }
  const standalone = ['@xmanrui/dsh-im', '@botharness/im-provider'].find(
    (name) =>
      Object.hasOwn(manifest?.dependencies ?? {}, name) ||
      (Array.isArray(manifest?.dsh?.profile?.bundles) &&
        manifest.dsh.profile.bundles.includes(name)),
  );
  if (standalone === undefined) return { ok: true, profile };
  return {
    error: {
      code: 'standalone-im-provider-conflict',
      message: `Profile ${profile} already contains ${standalone}. Stop its Host and remove only that standalone Bundle before installing Tobs. Keep the IM settings, credentials and history.`,
      profile,
      package: standalone,
      diagnostics:
        'Run deepseekbot doctor for logs, a diagnostics ZIP, an analysis prompt and the issue report link.',
    },
  };
}

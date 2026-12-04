import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type UserConfig } from 'tsdown';

import { preparePackagedDesktopZoomTheme } from './scripts/desktop-zoom-compat.mjs';
import { dockviewCssPlugin } from './scripts/dockview-css-plugin.mjs';
import { stylexPlugin } from './scripts/stylex-plugin.mjs';
import { genuiRuntimeAssetsPlugin } from './scripts/genui-runtime-assets.mjs';
import { removeShared } from './scripts/tsgo-once.mjs';

const ROOT_DIR = fileURLToPath(new URL('.', import.meta.url));

function declarationOptions(): UserConfig['dts'] {
  const watch = process.argv.some((arg) => arg === '-w' || arg.startsWith('--watch'));
  if (process.platform === 'win32' || watch) return true;
  process.once('exit', () => removeShared(process.pid));
  return { tsgo: { path: join(ROOT_DIR, 'scripts', 'tsgo-once.mjs') } };
}

const DTS = declarationOptions();

const CLIENT_ID = '@botharness/ui';
const SHARED_HOST_PACKAGES = /^@botharness\/host-(?:client|protocol)(?:\/|$)/;

const PLATFORM_MODULES = [
  /^react$/,
  /^react\/jsx-runtime$/,
  /^react\/jsx-dev-runtime$/,
  /^react-dom$/,
  /^react-dom\/client$/,
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-client-ui-primitives',
  '@deepseek-ai/dsh-client-ui-dockkit',
  '@deepseek-ai/dsh-api-gateway/client',
];

function clientBundle(id: string, entry: string[], outDir: string) {
  return {
    entry,
    outDir,
    format: ['cjs'],
    platform: 'browser',
    inputOptions: { resolve: { conditionNames: ['browser', 'import', 'default'] } },
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    dts: false,
    clean: true,
    sourcemap: true,
    external: PLATFORM_MODULES,
    deps: { alwaysBundle: [SHARED_HOST_PACKAGES] },
    plugins: [
      {
        name: 'botharness:vfile-browser-imports',
        resolveId(id, importer) {
          if (
            /^#min(?:path|proc|url)$/u.test(id) &&
            importer?.replaceAll('\\', '/').includes('/node_modules/vfile/lib/')
          )
            return join(dirname(importer), `${id.slice(1)}.browser.js`);
          return null;
        },
      },
      stylexPlugin({ rootDir: ROOT_DIR }),
      dockviewCssPlugin({ rootDir: ROOT_DIR }),
      ...(id === CLIENT_ID ? [genuiRuntimeAssetsPlugin('client')] : []),
    ],
    outputOptions: {
      entryFileNames: 'client.js',
      banner: `window.__ModuleLoader__.load({
  id: '${id}',
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;`,
      footer: `    return module.exports;
  },
});`,
    },
  } satisfies UserConfig;
}

function viewerDependencyPath(path: string): string {
  return path
    .replaceAll('\\', '/')
    .replace(/node_modules\/\.pnpm\/[^/]+\/node_modules\//u, 'node_modules/');
}

function viewerClientBundle(id: string, entry: string[], outDir: string): UserConfig {
  const config = clientBundle(id, entry, outDir);
  return {
    ...config,
    plugins: [
      ...config.plugins,
      {
        name: 'botharness:viewer-region-paths',
        generateBundle(_options, bundle) {
          for (const chunk of Object.values(bundle)) {
            if (chunk.type !== 'chunk') continue;
            chunk.code = chunk.code.replace(
              /^([\t ]*\/\/#region )(node_modules\/\.pnpm\/[^\r\n]+)$/gmu,
              (_line, prefix: string, path: string) => prefix + viewerDependencyPath(path),
            );
          }
        },
      },
    ],
    outputOptions: {
      ...config.outputOptions,
      sourcemapPathTransform: viewerDependencyPath,
    },
  };
}

export const CLIENT_BUNDLE_OUT_DIR = 'packages/client/lib';

export function buildStamp(env: NodeJS.ProcessEnv = process.env): { sha: string; time: string } {
  let sha = env['BOTHARNESS_BUILD_SHA']?.trim();
  if (!sha) {
    try {
      sha = execFileSync('git', ['rev-parse', '--short=9', 'HEAD'], {
        cwd: ROOT_DIR,
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
      })
        .toString()
        .trim();
    } catch {
      sha = undefined;
    }
  }
  return {
    sha: sha || 'dev',
    time: env['BOTHARNESS_BUILD_TIME']?.trim() || new Date().toISOString(),
  };
}

const clientBase = clientBundle(
  CLIENT_ID,
  ['packages/client/src/client/index.ts'],
  CLIENT_BUNDLE_OUT_DIR,
);

export const clientBundleOptions: UserConfig = {
  ...clientBase,
  define: { ...clientBase.define, __BOTHARNESS_BUILD__: JSON.stringify(buildStamp()) },
};

export const computerClientBundleOptions = viewerClientBundle(
  '@botharness/computer',
  ['packages/computer/src/client/index.tsx'],
  'packages/computer/lib',
);

export const browserClientBundleOptions = viewerClientBundle(
  '@botharness/browser',
  ['packages/browser/src/client/index.tsx'],
  'packages/browser/lib',
);

export const coreCliBundleOptions: UserConfig = {
  entry: { index: 'packages/core/src/cli/bot-create-cli.ts' },
  outDir: 'packages/core/cli',
  format: ['esm'],
  platform: 'node',
  dts: false,
  clean: true,
  external: ['@resvg/resvg-js', 'silk-wasm', 'opus-decoder', 'css-tree', 'sharp'],
  deps: { alwaysBundle: [/^@deepseek-ai\//, SHARED_HOST_PACKAGES] },
};

function sourceBuildStamp(): { revision: string; dirty: boolean } | null {
  try {
    const git = (args: string[]): string =>
      execFileSync('git', args, {
        cwd: ROOT_DIR,
        encoding: 'utf8',
        timeout: 2_000,
        maxBuffer: 1024 * 1024,
        stdio: ['ignore', 'pipe', 'ignore'],
        shell: false,
        windowsHide: true,
      }).trim();
    return {
      revision: git(['rev-parse', 'HEAD']),
      dirty: git(['status', '--porcelain', '--untracked-files=normal']).length > 0,
    };
  } catch {
    return null;
  }
}

function roomAsset(name: string) {
  const directory = join(ROOT_DIR, 'packages/vrm-companion/assets/kaykit');
  const model = JSON.parse(readFileSync(join(directory, name + '.gltf'), 'utf8'));
  for (const buffer of model.buffers)
    buffer.uri =
      'data:application/octet-stream;base64,' +
      readFileSync(join(directory, buffer.uri)).toString('base64');
  for (const image of model.images)
    image.uri =
      'data:image/png;base64,' + readFileSync(join(directory, image.uri)).toString('base64');
  return 'data:model/gltf+json;base64,' + Buffer.from(JSON.stringify(model)).toString('base64');
}

const vrmCompanionClient = clientBundle(
  '@botharness/vrm-companion',
  ['packages/vrm-companion/src/client/index.tsx'],
  'packages/vrm-companion/lib',
);

export const vrmCompanionClientBundleOptions: UserConfig = {
  ...vrmCompanionClient,
  plugins: [
    ...(vrmCompanionClient.plugins as unknown[]),
    {
      name: 'botharness:vrm-default-model-chunk',
      generateBundle() {
        const url =
          'data:model/gltf-binary;base64,' +
          readFileSync(
            join(ROOT_DIR, 'packages/vrm-companion/assets/avatar-sample-a.vrm'),
          ).toString('base64');
        this.emitFile({
          type: 'asset',
          fileName: 'client.model.js',
          source: `window.__ModuleLoader__.load({ id: '@botharness/vrm-companion/client.model.js', factory: () => ({ url: ${JSON.stringify(url)} }) });\n`,
        });
      },
    },
  ] as UserConfig['plugins'],
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
    __VRM_POSTER__: JSON.stringify(
      'data:image/webp;base64,' +
        readFileSync(join(ROOT_DIR, 'packages/vrm-companion/assets/poster-default.webp')).toString(
          'base64',
        ),
    ),
    __ROOM_ASSETS__: JSON.stringify(
      Object.fromEntries(
        [
          'book_set',
          'shelf_B_small_decorated',
          'cactus_small_A',
          'cactus_medium_A',
          'pictureframe_small_A',
          'pillow_A',
          'book_single',
        ].map((name) => [name, roomAsset(name)]),
      ),
    ),
  },
};

export default defineConfig([
  {
    entry: {
      index: 'packages/core/src/index.ts',
      'folder-browse-worker': 'packages/core/src/workspaces/folder-browse-worker.ts',
      'tob-cli-file-worker': 'packages/core/src/features/tob/cli-file-worker.ts',
      'genui-diagram-worker': 'packages/core/src/runtime/genui-diagram-worker.ts',
    },
    outDir: 'packages/core/dist',
    define: { __BOTHARNESS_SOURCE__: JSON.stringify(sourceBuildStamp()) },
    plugins: [genuiRuntimeAssetsPlugin('core')],
    format: ['esm'],
    platform: 'node',
    dts: DTS,
    clean: true,
    deps: { alwaysBundle: [/^pele(?:\/|$)/, SHARED_HOST_PACKAGES] },
    external: [
      '@resvg/resvg-js',
      'silk-wasm',
      'opus-decoder',
      'css-tree',
      'sharp',
      '@deepseek-ai/dsh-agent',
      '@deepseek-ai/dsh-llm',
      '@deepseek-ai/dsh-session',
      '@deepseek-ai/dsh-tools',
      '@deepseek-ai/dsh-scope',
      '@deepseek-ai/dsh-subagent',
      '@deepseek-ai/dsh-tool-bash',
      '@deepseek-ai/dsh-tool-pwsh',
      '@deepseek-ai/dsh-tool-executor-native',
    ],
  },
  coreCliBundleOptions,
  {
    entry: ['packages/client/src/index.ts', 'packages/client/src/panel-api.ts'],
    outDir: 'packages/client/dist',
    format: ['esm'],
    platform: 'node',
    dts: DTS,
    clean: true,
  },
  {
    entry: ['packages/computer/src/index.ts'],
    outDir: 'packages/computer/dist',
    format: ['esm'],
    platform: 'node',
    dts: DTS,
    clean: true,
    external: ['sharp'],
  },
  {
    entry: {
      index: 'packages/browser/src/index.ts',
      'daily-worker': 'packages/browser/src/daily-worker.ts',
    },
    outDir: 'packages/browser/dist',
    format: ['esm'],
    platform: 'node',
    dts: DTS,
    clean: true,
  },
  {
    entry: ['packages/todo/src/index.ts'],
    outDir: 'packages/todo/dist',
    format: ['esm'],
    platform: 'node',
    dts: DTS,
    clean: true,
    external: ['@deepseek-ai/dsh-tools'],
  },
  {
    entry: { 'bh-links': 'packages/links-cli/src/main.ts' },
    outDir: 'packages/links-cli/dist',
    format: ['esm'],
    platform: 'node',
    target: 'node22',
    dts: false,
    clean: true,
    outputOptions: { banner: '#!/usr/bin/env node' },
  },
  clientBundleOptions,
  {
    entry: {
      'profile-cli': 'packages/deepseekbot/src/profile-cli.mjs',
      'subagent-control': 'packages/deepseekbot/src/subagent-control.mjs',
      'desktop-zoom-setup': 'packages/deepseekbot/src/desktop-zoom-setup.mjs',
      deepseekbot: 'packages/deepseekbot/src/deepseekbot.mjs',
      'theme-schema': 'packages/client/src/theme-schema.ts',
    },
    deps: { alwaysBundle: ['@deepseek-ai/schemastery'] },
    onSuccess: () => {
      preparePackagedDesktopZoomTheme({
        source: join(ROOT_DIR, 'packages/client/node_modules/dsh-ui-theme-022-rc5'),
        target: join(ROOT_DIR, 'packages/deepseekbot/desktop-theme-0.2.2-rc.5'),
      });
      preparePackagedDesktopZoomTheme({
        source: join(ROOT_DIR, 'packages/client/vendor/dsh-ui-theme-022-rc2'),
        target: join(ROOT_DIR, 'packages/deepseekbot/desktop-theme-0.2.2-rc.2'),
      });
      preparePackagedDesktopZoomTheme({
        source: join(ROOT_DIR, 'packages/client/node_modules/@deepseek-ai/dsh-client-ui-theme'),
        target: join(ROOT_DIR, 'packages/deepseekbot/desktop-theme'),
      });
      preparePackagedDesktopZoomTheme({
        source: join(ROOT_DIR, 'packages/client/node_modules/dsh-ui-theme-022'),
        target: join(ROOT_DIR, 'packages/deepseekbot/desktop-theme-0.2.2-rc.1'),
      });
    },
    outDir: 'packages/deepseekbot/dist',
    format: ['esm'],
    platform: 'node',
    dts: false,
    clean: true,
    external: ['@botharness/core', '@botharness/core/cli'],
    outputOptions: { banner: '#!/usr/bin/env node' },
  },
  computerClientBundleOptions,
  browserClientBundleOptions,
  {
    entry: ['packages/vrm-companion/src/index.ts'],
    outDir: 'packages/vrm-companion/dist',
    format: ['esm'],
    platform: 'node',
    dts: DTS,
    clean: true,
  },
  vrmCompanionClientBundleOptions,
]);

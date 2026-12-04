import { Script } from 'node:vm';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  prepareDesktopZoomCompatibility,
  preparePackagedDesktopZoomTheme,
  ZOOM_THEME_HASHES,
  ZOOM_THEME_BUILDS,
} from '../desktop-zoom-compat.mjs';
const dshRequire = createRequire(
  createRequire(import.meta.url).resolve('@deepseek-ai/dsh/package.json'),
);
const { composeEntries } = await import(
  pathToFileURL(dshRequire.resolve('@deepseek-ai/dsh-app-boot')).href
);
import { parseProductComposition } from '../packaged-profile.mjs';

const source = realpathSync(
  fileURLToPath(
    new URL('../../packages/client/node_modules/@deepseek-ai/dsh-client-ui-theme', import.meta.url),
  ),
);
const roots = [];
const temporary = () => {
  const root = mkdtempSync(join(tmpdir(), 'zoom-package-test-'));
  roots.push(root);
  return root;
};
const digest = (value) => createHash('sha256').update(value).digest('hex');
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe('product-owned desktop theme payload', () => {
  it('retains the exact licensed rc2 Desktop distribution inputs', () => {
    const source = fileURLToPath(
      new URL('../../packages/client/vendor/dsh-ui-theme-022-rc2/', import.meta.url),
    );
    const provenance = JSON.parse(readFileSync(join(source, 'PROVENANCE.json'), 'utf8'));
    for (const [file, expected] of Object.entries(provenance.files)) {
      expect(digest(readFileSync(join(source, file))), file).toBe(expected);
    }
    const files = readdirSync(source, { recursive: true }).filter(
      (file) =>
        statSync(join(source, file)).isFile() &&
        !['PROVENANCE.json', 'README.botharness.md'].includes(file),
    );
    expect(files.map((file) => file.split(sep).join('/')).sort()).toEqual(
      Object.keys(provenance.files).sort(),
    );
  });

  it.each([
    ['0.2.1-rc.2', '@deepseek-ai/dsh-client-ui-theme'],
    ['0.2.2-rc.1', 'dsh-ui-theme-022'],
    ['0.2.2-rc.2', '../vendor/dsh-ui-theme-022-rc2'],
    ['0.2.2-rc.5', 'dsh-ui-theme-022-rc5'],
  ])(
    'preserves every official %s resource while adapting only the two entry points',
    (version, packageName) => {
      const source = fileURLToPath(
        new URL(`../../packages/client/node_modules/${packageName}`, import.meta.url),
      );
      const target = join(temporary(), 'theme');
      const provenance = preparePackagedDesktopZoomTheme({ source, target });
      const client = readFileSync(join(target, 'lib/client.js'), 'utf8');
      expect(() => new Script(`(function () {\n${client}\n})`)).not.toThrow();
      expect(provenance.sourceVersion).toBe(version);
      expect(provenance.clientBefore).toBe(ZOOM_THEME_BUILDS[version].client);
      expect(provenance.hostBefore).toBe(ZOOM_THEME_BUILDS[version].host);
      for (const directory of ['lib/styles', 'lib/types', 'locale']) {
        if (directory === 'lib/types' && !existsSync(join(source, directory))) continue;
        for (const file of readdirSync(join(source, directory), { recursive: true })) {
          if (!statSync(join(source, directory, file)).isFile()) continue;
          expect(readFileSync(join(target, directory, file))).toEqual(
            readFileSync(join(source, directory, file)),
          );
        }
      }
      expect(readFileSync(join(target, 'LICENSE'))).toEqual(readFileSync(join(source, 'LICENSE')));
      expect(JSON.parse(readFileSync(join(target, 'package.json')))).toEqual(
        JSON.parse(readFileSync(join(source, 'package.json'))),
      );
      expect(readFileSync(join(target, 'lib/client.js'), 'utf8')).toContain(
        'await fontKeys.dispose()',
      );
    },
  );

  it.each([
    ['manifest', 'zoom-theme-version-unsupported', 'zoom-theme-version-unsupported'],
    ['host', 'zoom-theme-host-unsupported', 'zoom-theme-version-unsupported'],
    ['client', 'zoom-theme-build-unsupported', 'zoom-theme-build-unsupported'],
    ['both', 'zoom-theme-build-unsupported', 'zoom-theme-version-unsupported'],
  ])(
    'preserves entry-specific refusal precedence for %s mutations',
    (mutation, localError, packagedError) => {
      const root = temporary();
      const changed = join(root, 'changed');
      cpSync(source, changed, {
        recursive: true,
        filter: (path) => !relative(source, path).split(sep).includes('node_modules'),
      });
      if (mutation === 'manifest') {
        const manifest = JSON.parse(readFileSync(join(changed, 'package.json'), 'utf8'));
        manifest.name = 'unexpected-theme';
        writeFileSync(join(changed, 'package.json'), JSON.stringify(manifest));
      }
      if (mutation === 'host' || mutation === 'both')
        writeFileSync(join(changed, 'lib/index.js'), 'unqualified');
      if (mutation === 'client' || mutation === 'both')
        writeFileSync(join(changed, 'lib/client.js'), 'unqualified');
      for (const [prepare, error, name] of [
        [prepareDesktopZoomCompatibility, localError, 'local'],
        [preparePackagedDesktopZoomTheme, packagedError, 'packaged'],
      ]) {
        const target = join(root, name);
        expect(() => prepare({ source: changed, target })).toThrow(error);
        expect(existsSync(target)).toBe(false);
      }
    },
  );

  it('shares transformed client bytes while retaining local fresh-directory semantics', () => {
    const root = temporary();
    const local = join(root, 'local');
    const packaged = join(root, 'packaged');
    prepareDesktopZoomCompatibility({ source, target: local });
    preparePackagedDesktopZoomTheme({ source, target: packaged });
    expect(readFileSync(join(local, 'lib/client.js'))).toEqual(
      readFileSync(join(packaged, 'lib/client.js')),
    );
    expect(() => prepareDesktopZoomCompatibility({ source, target: local })).toThrow(
      'zoom-target-must-be-new',
    );
  });

  it('keeps a complete licensed package and resolves its Host schema relative to a relocated product', async () => {
    const root = temporary();
    const product = join(root, 'product');
    const target = join(product, 'desktop-theme');
    const provenance = preparePackagedDesktopZoomTheme({ source, target });
    expect(provenance.clientBefore).toBe(ZOOM_THEME_HASHES.client);
    expect(provenance.hostBefore).toBe(ZOOM_THEME_HASHES.host);
    expect(digest(readFileSync(join(source, 'lib/client.js')))).toBe(ZOOM_THEME_HASHES.client);
    expect(readFileSync(join(target, 'LICENSE'), 'utf8')).toBe(
      readFileSync(join(source, 'LICENSE'), 'utf8'),
    );
    const manifest = JSON.parse(readFileSync(join(target, 'package.json'), 'utf8'));
    expect(existsSync(join(target, manifest.types))).toBe(true);
    expect(
      existsSync(join(target, 'locale/en-US.json')) || existsSync(join(target, 'locale/en.json')),
    ).toBe(true);
    const host = readFileSync(join(target, 'lib/index.js'), 'utf8');
    expect(host).toContain('"../../dist/theme-schema.mjs"');
    expect(host).not.toContain('file:');
    const schema = createRequire(join(source, 'package.json')).resolve('@deepseek-ai/schemastery');
    mkdirSync(join(product, 'dist'));
    writeFileSync(
      join(product, 'dist/theme-schema.mjs'),
      `export {default} from ${JSON.stringify(pathToFileURL(join(dirname(schema), 'index.mjs')).href)};`,
    );
    const relocated = join(root, 'relocated');
    cpSync(product, relocated, { recursive: true });
    rmSync(product, { recursive: true });
    const loaded = await import(pathToFileURL(join(relocated, 'desktop-theme/lib/index.js')).href);
    expect(loaded.apply).toBeTypeOf('function');
    expect(loaded.Config).toBeTypeOf('function');
  });

  it('does not churn watched theme modules on an unrelated product rebuild', () => {
    const target = join(temporary(), 'theme');
    preparePackagedDesktopZoomTheme({ source, target });
    const files = ['lib/client.js', 'lib/index.js', 'package.json', 'botharness-zoom-compat.json'];
    const before = files.map((path) => statSync(join(target, path)).mtimeMs);
    preparePackagedDesktopZoomTheme({ source, target });
    expect(files.map((path) => statSync(join(target, path)).mtimeMs)).toEqual(before);
  });

  it('refuses an upstream source mutation and refuses writing into its source', () => {
    expect(() =>
      preparePackagedDesktopZoomTheme({ source, target: join(source, 'generated') }),
    ).toThrow('zoom-target-inside-source');
    const root = temporary();
    const changed = join(root, 'changed');
    cpSync(source, changed, {
      recursive: true,
      filter: (path) => !relative(source, path).split(sep).includes('node_modules'),
    });
    writeFileSync(join(changed, 'lib/client.js'), 'unqualified');
    const target = join(root, 'target');
    expect(() => preparePackagedDesktopZoomTheme({ source: changed, target })).toThrow(
      'zoom-theme-build-unsupported',
    );
    expect(existsSync(target)).toBe(false);
  });

  it('resolves source aliases before rejecting an output inside the source package', () => {
    const alias = join(temporary(), 'alias');
    symlinkSync(source, alias, process.platform === 'win32' ? 'junction' : 'dir');
    expect(() =>
      preparePackagedDesktopZoomTheme({ source: alias, target: join(alias, 'generated') }),
    ).toThrow('zoom-target-inside-source');
    expect(digest(readFileSync(join(source, 'lib/client.js')))).toBe(ZOOM_THEME_HASHES.client);
  });
});

for (const patch of ['cordis.patch.yml', 'cordis.im.patch.yml']) {
  it(`${patch} leaves the native ui-theme row as the only row Settings writes (#2788)`, () => {
    const text = readFileSync(
      new URL(`../../packages/deepseekbot/${patch}`, import.meta.url),
      'utf8',
    );
    const upstream = ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app'].map((name) =>
      parseProductComposition(
        readFileSync(
          join(dirname(dshRequire.resolve(`${name}/package.json`)), 'cordis.patch.yml'),
          'utf8',
        ),
      ),
    );
    const config = { preference: 'dark', fontSize: 17, codeFontSize: 13 };
    const rows = composeEntries([
      ...upstream,
      parseProductComposition(text),
      [{ id: 'ui-theme', config }],
    ]).flatMap(function flatten(row) {
      return [row, ...(row.group && Array.isArray(row.config) ? row.config.flatMap(flatten) : [])];
    });
    const ids = rows.map((row) => row.id).filter(Boolean);
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
    const settingsRow = rows.find((row) => row.id === 'ui-theme');
    expect(settingsRow).toMatchObject({
      name: '@deepseek-ai/dsh-client-ui-theme',
      config,
    });
    expect(text).not.toContain('desktop-theme');
  });
}

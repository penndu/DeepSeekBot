import { describe, expect, it } from 'vitest';
import { compare, parseSource } from '../check-ui-rules.mjs';
import { mobileHostTheme, mobileMaterialRole } from '../ui-rule-mobile-material.mjs';

const FILE = 'apps/mobile/src/features/example.android.tsx';
const hosts = (source, file = FILE) => mobileHostTheme(file, parseSource(source, file));
const roles = (source, file = FILE) => mobileMaterialRole(file, parseSource(source, file));

describe('mobile Compose host theme', () => {
  it('rejects a Host without the shared theme or with its own colours', () => {
    const found = hosts(`
      import { Host as ComposeHost } from '@expo/ui/jetpack-compose';
      import { Host } from '@expo/ui';
      import { hostTheme } from '../ui/design/material-tokens';
      const example = <>
        <ComposeHost matchContents />
        <Host colorScheme={theme.scheme} seedColor={theme.color.accent} />
        <ComposeHost {...hostTheme(theme)} seedColor="red" />
        <ComposeHost {...other(theme)} />
      </>;
    `);
    expect(found.map(({ line, text }) => [line, text])).toEqual([
      [6, 'Host without hostTheme'],
      [7, 'Host with its own colours'],
      [8, 'Host with its own colours'],
      [9, 'Host without hostTheme'],
    ]);
    expect(
      compare(found, { hostTheme: { [FILE]: found.map(({ text }) => text) } }).problems,
    ).toHaveLength(1);
  });

  it('accepts the shared theme, iOS hosts and unrelated components', () => {
    expect(
      hosts(`
        import { Host } from '@expo/ui/jetpack-compose';
        import { hostTheme } from '../ui/design/material-tokens';
        const example = <Host key="a" {...hostTheme(theme)} matchContents />;
      `),
    ).toEqual([]);
    expect(
      hosts(
        `import { Host } from '@expo/ui'; const example = <Host matchContents />;`,
        'apps/mobile/src/features/example.ios.tsx',
      ),
    ).toEqual([]);
    expect(hosts(`import { Host } from './host'; const example = <Host />;`)).toEqual([]);
  });
});

describe('mobile raw Material roles', () => {
  it('reports a role hook outside the token layer', () => {
    const found = roles(`
      import { useMaterialColors } from '@expo/ui/jetpack-compose';
      import { useMaterialRoles as useRoles } from '../ui/design/material-tokens';
      function Example() { useMaterialColors(); return useRoles(); }
    `);
    expect(found.map(({ text }) => text)).toEqual(['useMaterialColors', 'useMaterialRoles']);
    const baseline = { materialRole: { [FILE]: ['useMaterialColors'] } };
    expect(compare(found, baseline).problems).toHaveLength(1);
  });

  it('accepts the token layer and semantic tones', () => {
    expect(
      roles(
        `import { useMaterialRoles } from './material-tokens'; function Example() { return useMaterialRoles(); }`,
        'apps/mobile/src/ui/design/example.tsx',
      ),
    ).toEqual([]);
    expect(roles(`const fill = theme.tone.field.fill;`)).toEqual([]);
  });
});

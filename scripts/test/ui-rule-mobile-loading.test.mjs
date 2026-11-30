import { describe, expect, it } from 'vitest';
import { compare, parseSource } from '../check-ui-rules.mjs';
import { mobileLoadingIndicator } from '../ui-rule-mobile-loading.mjs';

const FILE = 'apps/mobile/src/features/example.android.tsx';
const check = (source, file = FILE) => mobileLoadingIndicator(file, parseSource(source, file));

describe('mobile loading indicator', () => {
  it('rejects an indeterminate circular indicator, including an aliased import', () => {
    const found = check(`
      import { CircularProgressIndicator as Spinner, CircularWavyProgressIndicator } from '@expo/ui/jetpack-compose';
      import { ActivityIndicator, RefreshControl } from 'react-native';
      const example = <>
        <Spinner color="red" />
        <CircularWavyProgressIndicator />
        <ActivityIndicator />
        <RefreshControl refreshing />
      </>;
    `);
    expect(found.map(({ rule, text, line }) => [rule, text, line])).toEqual([
      ['loadingIndicator', 'CircularProgressIndicator', 5],
      ['loadingIndicator', 'CircularWavyProgressIndicator', 6],
      ['loadingIndicator', 'ActivityIndicator', 7],
      ['loadingIndicator', 'RefreshControl', 8],
    ]);
  });

  it('never accepts a baselined circular indicator', () => {
    const found = check(`
      import { CircularProgressIndicator } from '@expo/ui/jetpack-compose';
      const example = <CircularProgressIndicator />;
    `);
    const baseline = { loadingIndicator: { [FILE]: ['CircularProgressIndicator'] } };
    expect(compare(found, baseline).problems).toHaveLength(1);
  });

  it('accepts the shared indicator and measured progress', () => {
    expect(
      check(`
        import { CircularProgressIndicator, LoadingIndicator } from '@expo/ui/jetpack-compose';
        const example = <><LoadingIndicator /><CircularProgressIndicator progress={value} /></>;
      `),
    ).toEqual([]);
  });

  it('accepts the platform controls only inside their own primitives', () => {
    expect(
      check(
        `import { ActivityIndicator } from 'react-native'; const example = <ActivityIndicator />;`,
        'apps/mobile/src/ui/primitives/loading-indicator.tsx',
      ),
    ).toEqual([]);
    expect(
      check(
        `import { RefreshControl } from 'react-native'; const example = <RefreshControl refreshing />;`,
        'apps/mobile/src/ui/primitives/pull-to-refresh.tsx',
      ),
    ).toEqual([]);
  });
});

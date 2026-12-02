import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

vi.mock('react-native-svg', () => ({ default: () => null, Path: () => null }));
vi.mock('react-native', async () => import('./react-native-shim'));
vi.mock('../src/ui/chat/model-brand-icon', () => ({
  ModelBrandIcon: ({ brand }: { brand?: string }) => <span data-brand={brand} />,
}));

const { TurnModelSwitchMarker } = await import('../src/ui/chat/turn-model-switch');

it('marks only the engine side of a switch as an external engine', () => {
  const html = renderToStaticMarkup(
    <TurnModelSwitchMarker
      change={{
        from: { kind: 'dsh', provider: 'opencode-go', model: 'deepseek-v4.1-flash' },
        to: { kind: 'engine', engine: 'codex', account: 'ChatGPT pro', model: 'gpt-6.2-sol' },
      }}
    />,
  );
  expect(html.match(/external-engine-badge/gu)).toHaveLength(1);
  expect(html.indexOf('external-engine-badge')).toBeGreaterThan(
    html.indexOf('data-brand="openai"'),
  );
  expect(html).not.toContain('ChatGPT');
});

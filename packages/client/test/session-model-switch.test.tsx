import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';

import { zhTranslate } from '../src/client/locale.js';
import { SessionModelSwitch } from '../src/client/session-model-switch.js';

const from = { kind: 'dsh', provider: 'opencode-go', model: 'deepseek-v4.1-flash' } as const;
const to = { kind: 'dsh', provider: 'deepseek', model: 'deepseek-v4-pro' } as const;
const catalog = {
  models: [
    { ...from, providerName: 'OpenCode Go', modelName: 'DeepSeek V4.1 Flash' },
    { ...to, providerName: 'DeepSeek', modelName: 'DeepSeek V4 Pro' },
  ],
};

it('renders the native Session model switch as one localized marker', () => {
  const html = renderToStaticMarkup(
    <SessionModelSwitch native item={{ from, to }} t={zhTranslate} catalog={catalog} />,
  );
  expect(html.match(/data-session-model-switch/gu)).toHaveLength(1);
  expect(html.replace(/<[^>]+>/gu, '')).toBe('从 V4.1 Flash 切换到 V4 Pro');
  expect(html).toContain('aria-label="从 V4.1 Flash 切换到 V4 Pro"');
  expect(html).not.toContain('data-external-engine-badge');
});

it('marks only the engine side of a switch as an external engine', () => {
  const html = renderToStaticMarkup(
    <SessionModelSwitch
      item={{ from, to: { kind: 'engine', engine: 'codex', model: 'gpt-6.2-sol' } }}
      t={zhTranslate}
      catalog={catalog}
    />,
  );
  expect(html.match(/data-external-engine-badge/gu)).toHaveLength(1);
  expect(html.indexOf('data-external-engine-badge')).toBeGreaterThan(
    html.indexOf('data-model-brand="openai"'),
  );
});

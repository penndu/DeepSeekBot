import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { STYLEX_CSS_PLACEHOLDER, stylexPlugin } from '../stylex-plugin.mjs';

it('keeps the fixed Bot shell inside the visual viewport below the Desktop caption', async () => {
  const compiler = stylexPlugin({ rootDir: process.cwd() });
  for (const source of ['ds/viewport-insets.stylex.ts', 'mobile-bot-panel.tsx']) {
    const file = resolve('packages/client/src/client', source);
    await compiler.transform(readFileSync(file, 'utf8'), file);
  }

  const { code: css } = compiler.renderChunk(STYLEX_CSS_PLACEHOLDER);
  expect(css).toContain('top:calc(var(--bh-mobile-top,0px) + var(--dsh-frame-chrome-top, 0px))');
  expect(css).toContain(
    'height:calc(var(--bh-mobile-height,100dvh) - var(--dsh-frame-chrome-top, 0px))',
  );
});

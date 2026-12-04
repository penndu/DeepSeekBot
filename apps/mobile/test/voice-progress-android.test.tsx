import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock('react-native', () => import('./react-native-shim'));
vi.mock('react-native-reanimated', async () => ({
  ...(await import('./reanimated-shim')),
  useReducedMotion: () => motion.reduced,
}));
vi.mock('@expo/ui/jetpack-compose', () => {
  const pass = ({ children }: { children?: ReactNode }) => children ?? null;
  return {
    Host: pass,
    Box: pass,
    LinearWavyProgressIndicator: (props: { progress: number; amplitude: number }) =>
      createElement('i', { 'data-progress': props.progress, 'data-wave': props.amplitude }),
  };
});
vi.mock('@expo/ui/jetpack-compose/modifiers', () => ({
  fillMaxSize: () => ({}),
  fillMaxWidth: () => ({}),
}));

import { VoiceProgress } from '../src/ui/chat/voice-progress.android';

const draw = (playing: boolean) =>
  renderToStaticMarkup(
    <VoiceProgress seed="a" progress={0.4} playing={playing} played="#000" unplayed="#fff" />,
  );

it('waves only while playing and never under Remove animations', () => {
  expect(draw(true)).toContain('data-progress="0.4" data-wave="1"');
  expect(draw(false)).toContain('data-wave="0"');
  motion.reduced = true;
  expect(draw(true)).toContain('data-wave="0"');
});

// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { VoiceMicTest } from '../src/client/voice-mic-test.js';
import { zhTranslate as t } from '../src/client/locale.js';

vi.mock('@deepseek-ai/dsh-client-ui-primitives', async () => ({
  ...(await import('./primitive-mocks.js')).shellPrimitives(),
}));

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const step = async (slider: HTMLInputElement, value: number) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
      slider,
      String(value),
    );
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    slider.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowLeft', bubbles: true }));
  });

it('keeps keyboard focus on the speech threshold slider while each step saves', async () => {
  const pending: { dbfs: number | null; resolve: () => void }[] = [];
  const save = vi.fn(
    (dbfs: number | null) =>
      new Promise<void>((resolve) => {
        pending.push({ dbfs, resolve });
      }),
  );
  const threshold = { dbfs: -50, custom: false, defaultDbfs: -50, min: -70, max: -20 };
  await act(async () => root.render(<VoiceMicTest threshold={threshold} save={save} t={t} />));
  const slider = host.querySelector<HTMLInputElement>('#voice-speech-threshold')!;
  slider.focus();
  await step(slider, -51);
  expect(save).toHaveBeenCalledWith(-51);
  expect(slider.disabled).toBe(false);
  expect(document.activeElement).toBe(slider);
  await step(slider, -52);
  await step(slider, -53);
  expect(save).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(slider);
  expect(slider.value).toBe('-53');
  await act(async () => pending.shift()!.resolve());
  expect(save).toHaveBeenCalledTimes(2);
  expect(save).toHaveBeenLastCalledWith(-53);
  expect(slider.value).toBe('-53');
  await act(async () => pending.shift()!.resolve());
  expect(document.activeElement).toBe(slider);
});

import { expect, it } from 'vitest';
import { MessagingError as KernelMessagingError } from '../src/kernel/messaging-error.js';
import { MessagingError as ProviderMessagingError } from '../src/messaging/provider.js';

it('keeps one MessagingError class across its Kernel and Messaging import paths', () => {
  expect(ProviderMessagingError).toBe(KernelMessagingError);
  const fromKernel = new KernelMessagingError('attachment-too-large');
  const fromProvider = new ProviderMessagingError('provider-unavailable');
  expect(fromKernel).toBeInstanceOf(ProviderMessagingError);
  expect(fromProvider).toBeInstanceOf(KernelMessagingError);
  expect(fromKernel).toMatchObject({ name: 'MessagingError', code: 'attachment-too-large' });
});

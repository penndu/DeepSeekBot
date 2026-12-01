import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType } from 'react';

export function expressiveView<Props>(name: string): ComponentType<Props> | undefined {
  return requireOptionalNativeModule('MaterialExpressive') === null
    ? undefined
    : requireNativeView<Props>('MaterialExpressive', name);
}

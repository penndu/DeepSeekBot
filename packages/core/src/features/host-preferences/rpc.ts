import { unwrapAsync } from '../../kernel/rpc-result.js';
import type {
  HostPreferencesInput,
  HostPreferencesMethods,
  HostPreferencesView,
} from './methods.js';

export const hostPreferencesRpc = {
  hostPreferences(): Promise<HostPreferencesView> {
    return unwrapAsync(this.methods.hostPreferences({}));
  },

  hostPreferencesSet(input: HostPreferencesInput): Promise<HostPreferencesView> {
    return unwrapAsync(this.methods.hostPreferencesSet(input));
  },
} satisfies ThisType<{ methods: HostPreferencesMethods }>;

import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import {
  BACKGROUND_INTERVAL_MINUTES,
  CATCH_UP_TASK,
  runBackgroundCatchUp,
} from './background-catch-up';
import { createHostClient, deviceRefusal } from '@botharness/host-client/client';
import { liveConversationKeys } from './host-session';
import { nativeCarrier } from './native-carrier';
import { catchUpInBackground } from './native-conversations';
import { powerConstrained } from './native-power';
import { loadSavedHosts } from './saved-host';
import { mobileTransportLog } from './mobile-transport-log';

TaskManager.defineTask(CATCH_UP_TASK, async () => {
  const lifetime = new AbortController();
  const expiry =
    Platform.OS === 'ios'
      ? BackgroundTask.addExpirationListener(() => lifetime.abort())
      : undefined;
  return mobileTransportLog('background-catch-up', async () => {
    try {
      const result = await runBackgroundCatchUp({
        signal: lifetime.signal,
        hosts: async () => (await loadSavedHosts()).hosts,
        open: (saved, route, signal) => {
          const client = createHostClient({
            ...saved,
            routes: [route],
            carrier: nativeCarrier(),
            timeoutMs: 5000,
          });
          return {
            call: (method, args) => client.call(method, args, { signal }),
            close: () => client.stop(),
          };
        },
        refused: (error) => deviceRefusal(error) !== undefined,
        liveKeys: liveConversationKeys,
        sync: catchUpInBackground,
        constrained: powerConstrained,
      });
      return result === 'failed'
        ? BackgroundTask.BackgroundTaskResult.Failed
        : BackgroundTask.BackgroundTaskResult.Success;
    } finally {
      expiry?.remove();
    }
  });
});

export function scheduleBackgroundCatchUp(): void {
  void BackgroundTask.registerTaskAsync(CATCH_UP_TASK, {
    minimumInterval: BACKGROUND_INTERVAL_MINUTES,
  }).catch(() => undefined);
}

export function runBackgroundCatchUpNow(): Promise<boolean> {
  return BackgroundTask.triggerTaskWorkerForTestingAsync();
}

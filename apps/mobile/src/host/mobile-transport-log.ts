type Owner = 'background-catch-up' | 'push' | 'live-activity' | 'notification-decision';

export async function mobileTransportLog<T>(owner: Owner, work: () => Promise<T>): Promise<T> {
  console.info(`[device-transport] owner=${owner} phase=start`);
  try {
    return await work();
  } finally {
    console.info(`[device-transport] owner=${owner} phase=end`);
  }
}

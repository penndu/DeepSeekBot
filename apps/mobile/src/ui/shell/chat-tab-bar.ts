export type NavState = {
  index?: number | undefined;
  routes: readonly { key?: string | undefined; name: string; state?: NavState | undefined }[];
};

const chatRoutes = new Set(['dm/[slug]', 'channel/[id]', 'session/[id]', 'activity/session/[id]']);

export function pushedOverRoot(state: NavState, key: string): boolean {
  return state.routes[0]?.key !== key;
}

function tabsState(state: NavState | undefined): NavState | undefined {
  for (const route of state?.routes ?? []) {
    if (route.name === '(tabs)') return route.state;
    const nested = tabsState(route.state);
    if (nested !== undefined) return nested;
  }
  return undefined;
}

export function chatHidesTabBar(root: NavState | undefined, shown: boolean): boolean {
  if (shown) return false;
  const tabs = tabsState(root);
  const stack = tabs?.routes[tabs.index ?? 0]?.state;
  if (stack === undefined) return false;
  const top = stack.index ?? stack.routes.length - 1;
  return top > 0 && chatRoutes.has(stack.routes[top]?.name ?? '');
}

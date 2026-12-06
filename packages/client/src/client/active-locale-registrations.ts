export interface ActiveLocaleSource {
  getSnapshot(): { readonly active: string };
  subscribe(listener: () => void): () => void;
}

export function registerForActiveLocale(
  locale: ActiveLocaleSource,
  register: () => readonly (() => void)[],
): () => void {
  let active = locale.getSnapshot().active;
  let disposers = register();
  const unsubscribe = locale.subscribe(() => {
    const next = locale.getSnapshot().active;
    if (next === active) return;
    active = next;
    for (const dispose of disposers) dispose();
    disposers = register();
  });
  return () => {
    unsubscribe();
    for (const dispose of disposers) dispose();
  };
}

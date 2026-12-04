export function distinctHostNames(
  hosts: readonly { hostId: string; name: string }[],
): ReadonlyMap<string, string> {
  const key = (name: string) => name.trim().toLocaleLowerCase();
  const unique = new Map(hosts.map((host) => [host.hostId, host.name]));
  const counts = new Map<string, number>();
  for (const name of unique.values()) counts.set(key(name), (counts.get(key(name)) ?? 0) + 1);
  return new Map(
    [...unique].map(([hostId, name]) => [
      hostId,
      (counts.get(key(name)) ?? 0) > 1 ? `${name} · ${hostId.slice(-4)}` : name,
    ]),
  );
}

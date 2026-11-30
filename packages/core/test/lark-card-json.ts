export function larkCardJson(card: object): string {
  const ids = new Map<string, string>();
  const json = JSON.stringify(card)
    .replace(/(Request \/ 申请: )[A-F\d]{10}\b/g, '$1<pairing-reference>')
    .replace(/(Expires \/ 到期: )\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z/g, '$1<expiry>');
  return json.replace(/\b(?:[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}|[A-F\d]{12})\b/gi, (id) => {
    const key = id.replaceAll('-', '').slice(0, 12).toLowerCase();
    if (!ids.has(key)) ids.set(key, '<id-' + (ids.size + 1) + '>');
    return ids.get(key)!;
  });
}

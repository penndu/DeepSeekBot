function unitBytes(text: string, index: number): [bytes: number, units: number] {
  const code = text.charCodeAt(index);
  if (code === 0x22 || code === 0x5c) return [2, 1];
  if (code < 0x20) return [[8, 9, 10, 12, 13].includes(code) ? 2 : 6, 1];
  if (code < 0x80) return [1, 1];
  if (code < 0x800) return [2, 1];
  if (code >= 0xd800 && code <= 0xdbff) {
    const next = text.charCodeAt(index + 1);
    return next >= 0xdc00 && next <= 0xdfff ? [4, 2] : [6, 1];
  }
  if (code >= 0xdc00 && code <= 0xdfff) return [6, 1];
  return [3, 1];
}

export function jsonTextBytes(text: string): number {
  let bytes = 2;
  for (let index = 0; index < text.length;) {
    const [size, units] = unitBytes(text, index);
    bytes += size;
    index += units;
  }
  return bytes;
}

export function clipJsonText(text: string, maxBytes: number): { text: string; truncated: boolean } {
  let bytes = 2;
  let index = 0;
  while (index < text.length) {
    const [size, units] = unitBytes(text, index);
    if (bytes + size > maxBytes) break;
    bytes += size;
    index += units;
  }
  if (index >= text.length) return { text, truncated: false };
  const prefix = text.slice(0, index);
  const line = prefix.lastIndexOf('\n');
  return { text: line < 0 ? prefix : prefix.slice(0, line + 1), truncated: true };
}

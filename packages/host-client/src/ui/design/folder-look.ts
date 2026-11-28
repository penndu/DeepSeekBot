import type {
  HostSessionFolderLook,
  HostSessionRow,
} from '@botharness/host-protocol/host-sessions';
import { HOST_COLOR_IDS, HOST_SYMBOL_IDS, type HostColorId, type HostSymbolId } from './host-look';

const LATIN = /^[\p{Script=Latin}\p{Nd}]/u;

export function folderMonogram(name: string | undefined): string {
  const text = (name ?? '').trim();
  if (text === '') return '·';
  const first = [...text][0]!;
  if (!LATIN.test(first)) return first;
  const words = text.split(/[\s._\-/]+|(?<=\p{Ll})(?=\p{Lu})/u).filter((word) => word !== '');
  const letters =
    words.length > 1 ? [...words[0]!][0]! + [...words[1]!][0]! : [...text].slice(0, 2).join('');
  return letters.toUpperCase();
}

export const FOLDER_COLOR_IDS = HOST_COLOR_IDS.filter((id) => id !== 'graphite');
const FOLDER_COLOR_STEP = 4;

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (const char of text) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

export function folderColor(name: string | undefined): HostColorId {
  return FOLDER_COLOR_IDS[fnv1a(name ?? '') % FOLDER_COLOR_IDS.length]!;
}

export function assignFolderColorNames(names: Iterable<string>): Map<string, HostColorId> {
  const count = FOLDER_COLOR_IDS.length;
  const colors = new Map<string, HostColorId>();
  const used = new Set<number>();
  for (const name of [...new Set(names)].filter((name) => name !== '').sort()) {
    let index = fnv1a(name) % count;
    if (used.size < count)
      for (let probe = 0; probe < count && used.has(index); probe += 1)
        index = (index + FOLDER_COLOR_STEP) % count;
    used.add(index);
    colors.set(name, FOLDER_COLOR_IDS[index]!);
  }
  return colors;
}

export function folderLookColor(look: HostSessionFolderLook | undefined): HostColorId | undefined {
  return (HOST_COLOR_IDS as readonly string[]).includes(look?.color ?? '')
    ? (look!.color as HostColorId)
    : undefined;
}

export function folderLookSymbol(
  look: HostSessionFolderLook | undefined,
): HostSymbolId | undefined {
  const icon = look?.icon;
  return icon?.kind === 'symbol' && (HOST_SYMBOL_IDS as readonly string[]).includes(icon.id)
    ? (icon.id as HostSymbolId)
    : undefined;
}

export function sessionPlaceName(
  row: Pick<HostSessionRow, 'folderName' | 'project'>,
): string | undefined {
  return row.project?.name ?? row.folderName;
}

export function sessionLookPath(row: Pick<HostSessionRow, 'cwd' | 'project'>): string | undefined {
  return row.project?.root ?? row.cwd;
}

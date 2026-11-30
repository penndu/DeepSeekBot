export interface StyleVerdict {
  hides: boolean;
  unsure: boolean;
  images: boolean;
  tiny?: boolean;
  ink?: number;
  paper?: number;
}

const STYLE_LENGTH = 2_000;

const FREE: ReadonlySet<string> = new Set([
  'font-family',
  'font-weight',
  'font-style',
  'text-align',
  'text-decoration',
  'vertical-align',
  'table-layout',
  'word-break',
  'word-wrap',
  'overflow-wrap',
  'border-collapse',
  'border-radius',
  'min-width',
  'min-height',
  'cursor',
]);
const BOXES = /^(?:(?:margin|padding)(?:-(?:top|right|bottom|left))?|letter-spacing|text-indent)$/u;
const BORDERS = /^border(?:-(?:top|right|bottom|left))?(?:-(?:width|style|color|spacing))?$/u;
const SIZES: ReadonlySet<string> = new Set(['width', 'max-width', 'height', 'max-height']);
const DISPLAYS =
  /^(?:block|inline|inline-block|list-item|table(?:-(?:row|cell|row-group|header-group|footer-group))?)$/u;
const COLOR_NAMES: ReadonlyMap<string, string> = new Map([
  ['black', '000000'],
  ['white', 'ffffff'],
  ['gray', '808080'],
  ['grey', '808080'],
  ['silver', 'c0c0c0'],
  ['red', 'ff0000'],
  ['green', '008000'],
  ['blue', '0000ff'],
  ['navy', '000080'],
]);

function channel(value: number): number {
  const share = value / 255;
  return share <= 0.03928 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
}

function luminance(color: string): number | undefined {
  const named = COLOR_NAMES.get(color) ?? /^#([0-9a-f]{3}|[0-9a-f]{6})$/u.exec(color)?.[1];
  const hex = named?.length === 3 ? named.replace(/./gu, '$&$&') : named;
  const parts =
    hex === undefined
      ? /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/u
          .exec(color)
          ?.slice(1)
          .map(Number)
      : [0, 2, 4].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  if (parts === undefined || parts.some((part) => part > 255)) return undefined;
  return 0.2126 * channel(parts[0]!) + 0.7152 * channel(parts[1]!) + 0.0722 * channel(parts[2]!);
}

export const PAPER = 1;
const READABLE = 2;

export function readable(ink: number, paper: number): boolean {
  const [low, high] = ink < paper ? [ink, paper] : [paper, ink];
  return (high + 0.05) / (low + 0.05) >= READABLE;
}

function length(value: string): { size: number; unit: string } | undefined {
  const parts = /^(\d*\.?\d+)(px|pt|em|rem|%|)$/u.exec(value);
  return parts === null ? undefined : { size: Number(parts[1]), unit: parts[2]! };
}

function fontSize(value: string): 'ok' | 'hides' | 'unsure' {
  const found = length(value);
  if (found === undefined) return 'unsure';
  const { size, unit } = found;
  if (unit === 'px') return size < 8 ? 'hides' : 'ok';
  if (unit === 'pt') return size < 6 ? 'hides' : 'ok';
  const scale = unit === '%' ? size / 100 : size;
  if (unit === '' && size !== 0) return 'unsure';
  return scale < 0.5 ? 'hides' : scale < 1 ? 'unsure' : 'ok';
}

function lineHeight(value: string): 'ok' | 'hides' | 'unsure' {
  const found = length(value);
  if (found === undefined) return value === 'normal' ? 'ok' : 'unsure';
  const { size, unit } = found;
  const small =
    unit === 'px' ? size < 8 : unit === 'pt' ? size < 6 : unit === '%' ? size < 80 : size < 0.8;
  return small ? 'hides' : 'ok';
}

function declare(verdict: StyleVerdict, name: string, value: string): void {
  const settle = (state: 'ok' | 'hides' | 'unsure') => {
    if (state === 'hides') verdict.hides = true;
    if (state === 'unsure') verdict.unsure = true;
  };
  if (value.includes('url(')) verdict.images = true;
  if (name === 'display')
    settle(value === 'none' ? 'hides' : DISPLAYS.test(value) ? 'ok' : 'unsure');
  else if (name === 'visibility')
    settle(value === 'visible' ? 'ok' : /^(?:hidden|collapse)$/u.test(value) ? 'hides' : 'unsure');
  else if (name === 'opacity') {
    const share = Number(value);
    settle(share >= 0.5 ? 'ok' : share < 0.5 ? 'hides' : 'unsure');
  } else if (name === 'font-size') {
    const state = fontSize(value);
    if (state === 'unsure') verdict.unsure = true;
    else verdict.tiny = state === 'hides';
  } else if (name === 'line-height') settle(lineHeight(value));
  else if (name === 'mso-hide') settle(value === 'all' ? 'hides' : 'unsure');
  else if (name === 'color') {
    const ink = luminance(value);
    if (ink !== undefined) verdict.ink = ink;
    else if (value === 'transparent') verdict.hides = true;
    else if (value !== 'inherit') verdict.unsure = true;
  } else if (name === 'background' || name === 'background-color') {
    const paper = luminance(value);
    if (paper !== undefined) verdict.paper = paper;
    else if (value !== 'transparent' && value !== 'none') verdict.unsure = true;
  } else if (SIZES.has(name)) {
    const found = length(value);
    if (found !== undefined && found.unit !== '%' && found.size <= 2) verdict.hides = true;
    else if (found?.unit === '%' && found.size < 10) verdict.hides = true;
    else if (found === undefined && value !== 'auto' && value !== 'none') verdict.unsure = true;
  } else if (BOXES.test(name) || BORDERS.test(name) || FREE.has(name)) {
    if (/-\s*[\d.]|\d{4}|[()\\]/u.test(value)) verdict.unsure = true;
  } else verdict.unsure = true;
}

export function styleVerdict(css: string): StyleVerdict {
  const verdict: StyleVerdict = { hides: false, unsure: false, images: false };
  if (css.length > STYLE_LENGTH) return { ...verdict, hides: true, unsure: true, images: true };
  if (/[\\{}]|\/\*/u.test(css)) verdict.unsure = true;
  for (const declaration of css.replace(/\/\*.*?\*\//gsu, ' ').split(';')) {
    const colon = declaration.indexOf(':');
    if (colon < 0) {
      if (declaration.trim() !== '') verdict.unsure = true;
      continue;
    }
    declare(
      verdict,
      declaration.slice(0, colon).trim().toLowerCase(),
      declaration
        .slice(colon + 1)
        .toLowerCase()
        .replace(/!\s*important/u, '')
        .trim(),
    );
  }
  return verdict;
}

export function colorVerdict(value: string): { ink?: number; unsure: boolean } {
  const ink = luminance(value.trim().toLowerCase());
  return ink === undefined ? { unsure: true } : { ink, unsure: false };
}

import { parse, type CssNode, type Declaration } from 'css-tree';

export interface StyleVerdict {
  hides: boolean;
  loose: boolean;
  images: boolean;
  marks: boolean;
  boxed: boolean;
  size?: boolean;
  ink?: number;
  paper?: number;
}

type Judge = (nodes: readonly CssNode[], verdict: StyleVerdict) => boolean;

const STYLE_LENGTH = 2_000;
const FAR = 120;
const WIDE = 1_200;
const READABLE = 2;
export const PAPER = 1;

const COLOR_NAMES: ReadonlyMap<string, string> = new Map([
  ['black', '000000'],
  ['white', 'ffffff'],
  ['gray', '808080'],
  ['grey', '808080'],
  ['darkgray', 'a9a9a9'],
  ['darkgrey', 'a9a9a9'],
  ['dimgray', '696969'],
  ['dimgrey', '696969'],
  ['lightgray', 'd3d3d3'],
  ['lightgrey', 'd3d3d3'],
  ['silver', 'c0c0c0'],
  ['whitesmoke', 'f5f5f5'],
  ['red', 'ff0000'],
  ['darkred', '8b0000'],
  ['maroon', '800000'],
  ['orange', 'ffa500'],
  ['yellow', 'ffff00'],
  ['green', '008000'],
  ['darkgreen', '006400'],
  ['teal', '008080'],
  ['blue', '0000ff'],
  ['darkblue', '00008b'],
  ['navy', '000080'],
  ['purple', '800080'],
]);

const FONTS: ReadonlySet<string> = new Set([
  '-apple-system',
  'arial',
  'blinkmacsystemfont',
  'calibri',
  'cambria',
  'courier',
  'courier new',
  'georgia',
  'helvetica',
  'helvetica neue',
  'inter',
  'lato',
  'microsoft yahei',
  'monospace',
  'open sans',
  'pingfang sc',
  'roboto',
  'sans-serif',
  'segoe ui',
  'serif',
  'system-ui',
  'tahoma',
  'times',
  'times new roman',
  'trebuchet ms',
  'verdana',
]);

function channel(value: number): number {
  const share = value / 255;
  return share <= 0.03928 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
}

function shade(parts: readonly number[]): number | undefined {
  const [red, green, blue] = parts;
  if (red === undefined || green === undefined || blue === undefined || parts.length !== 3)
    return undefined;
  if (parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return undefined;
  return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
}

function hexShade(hex: string): number | undefined {
  if (!/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/u.test(hex)) return undefined;
  const whole = hex.length === 3 ? hex.replace(/./gu, '$&$&') : hex;
  return shade([0, 2, 4].map((at) => Number.parseInt(whole.slice(at, at + 2), 16)));
}

function colorShade(node: CssNode | undefined): number | undefined {
  if (node?.type === 'Hash') return hexShade(node.value.toLowerCase());
  if (node?.type === 'Identifier') {
    const named = COLOR_NAMES.get(node.name.toLowerCase());
    return named === undefined ? undefined : hexShade(named);
  }
  if (node?.type !== 'Function' || node.name.toLowerCase() !== 'rgb') return undefined;
  const parts = node.children.toArray();
  return parts.every((part, index) =>
    index % 2 === 0 ? part.type === 'Number' : part.type === 'Operator' && part.value === ',',
  )
    ? shade(parts.flatMap((part) => (part.type === 'Number' ? [Number(part.value)] : [])))
    : undefined;
}

export function readable(ink: number, paper: number): boolean {
  const [low, high] = ink < paper ? [ink, paper] : [paper, ink];
  return (high + 0.05) / (low + 0.05) >= READABLE;
}

function pixels(node: CssNode): number | undefined {
  if (node.type === 'Number') return Number(node.value) === 0 ? 0 : undefined;
  if (node.type !== 'Dimension') return undefined;
  const size = Number(node.value);
  const unit = node.unit.toLowerCase();
  if (unit === 'px') return size;
  if (unit === 'pt') return (size * 4) / 3;
  return unit === 'em' || unit === 'rem' ? size * 16 : undefined;
}

function name(node: CssNode): string | undefined {
  return node.type === 'Identifier' ? node.name.toLowerCase() : undefined;
}

const words =
  (...allowed: string[]): Judge =>
  (nodes) =>
    nodes.length > 0 && nodes.every((node) => allowed.includes(name(node) ?? ''));

const near =
  (far: number, ...allowed: string[]): Judge =>
  (nodes) =>
    nodes.length > 0 &&
    nodes.every((node) => {
      if (allowed.includes(name(node) ?? '')) return true;
      if (node.type === 'Percentage') return Number(node.value) >= 0 && Number(node.value) <= 10;
      const size = pixels(node);
      return size !== undefined && size >= 0 && size <= far;
    });

const extent =
  (tight: number): Judge =>
  (nodes, verdict) => {
    const [node] = nodes;
    if (node === undefined || nodes.length > 1) return false;
    if (['auto', 'none'].includes(name(node) ?? '')) return true;
    if (node.type === 'Percentage') return Number(node.value) >= 10 && Number(node.value) <= 100;
    const size = pixels(node);
    if (size === undefined || size < tight) verdict.boxed = true;
    return size !== undefined && size > 2 && size <= WIDE;
  };

const fontSize: Judge = (nodes, verdict) => {
  const [node] = nodes;
  if (node === undefined || nodes.length > 1) return false;
  if (node.type === 'Percentage') return Number(node.value) >= 100 && Number(node.value) <= 400;
  if (node.type === 'Dimension' && node.unit.toLowerCase() === 'em')
    return Number(node.value) >= 1 && Number(node.value) <= 4;
  const size = pixels(node);
  if (size === undefined) return false;
  verdict.size = size >= 8 && size <= 72;
  return true;
};

const lineHeight: Judge = (nodes) => {
  const [node] = nodes;
  if (node === undefined || nodes.length > 1) return false;
  if (name(node) === 'normal') return true;
  if (node.type === 'Number') return Number(node.value) >= 0.9 && Number(node.value) <= 4;
  if (node.type === 'Percentage') return Number(node.value) >= 90 && Number(node.value) <= 400;
  const size = pixels(node);
  return size !== undefined && size >= 10 && size <= FAR;
};

const opacity: Judge = (nodes) =>
  nodes.length === 1 && nodes[0]?.type === 'Number' && Number(nodes[0].value) >= 0.5;

const ink: Judge = (nodes, verdict) => {
  if (nodes.length === 1 && ['inherit', 'currentcolor'].includes(name(nodes[0]!) ?? ''))
    return true;
  const found = nodes.length === 1 ? colorShade(nodes[0]) : undefined;
  if (found !== undefined) verdict.ink = found;
  return found !== undefined;
};

const paper: Judge = (nodes, verdict) => {
  if (nodes.some((node) => node.type === 'Url')) verdict.images = true;
  if (nodes.length === 1 && ['none', 'transparent'].includes(name(nodes[0]!) ?? '')) return true;
  const found = nodes.length === 1 ? colorShade(nodes[0]) : undefined;
  if (found !== undefined) verdict.paper = found;
  return found !== undefined;
};

export function plainFont(families: readonly string[]): boolean {
  return families.length > 0 && families.every((family) => FONTS.has(family.trim().toLowerCase()));
}

const fontFamily: Judge = (nodes, verdict) => {
  const families: string[] = [];
  let current: string[] = [];
  for (const node of nodes) {
    if (node.type === 'Operator' && node.value === ',') {
      families.push(current.join(' '));
      current = [];
    } else if (node.type === 'String') current.push(node.value);
    else if (node.type === 'Identifier') current.push(node.name);
    else return false;
  }
  if (!plainFont([...families, current.join(' ')])) verdict.loose = true;
  return true;
};

const decoration: Judge = (nodes, verdict) => {
  const line = nodes.map((node) => name(node));
  if (line.includes('line-through')) verdict.marks = true;
  return line.every((word) => ['none', 'underline', 'line-through', 'solid'].includes(word ?? ''));
};

const raised: Judge = (nodes, verdict) => {
  const [word, ...rest] = nodes.map((node) => name(node));
  if (word === 'sub' || word === 'super') verdict.marks = true;
  return (
    rest.length === 0 &&
    ['baseline', 'top', 'middle', 'bottom', 'text-top', 'text-bottom', 'sub', 'super'].includes(
      word ?? '',
    )
  );
};

const border: Judge = (nodes) =>
  nodes.every((node) => {
    if (name(node) !== undefined || node.type === 'Hash') return true;
    if (node.type === 'Function') return colorShade(node) !== undefined;
    const size = pixels(node);
    return size !== undefined && size >= 0 && size <= 24;
  });

const corner: Judge = (nodes, verdict) => {
  const small = near(24)(nodes, verdict);
  if (!small) verdict.boxed = true;
  return nodes.every((node) => pixels(node) !== undefined || node.type === 'Percentage');
};

const weight: Judge = (nodes) =>
  nodes.length === 1 &&
  (nodes[0]?.type === 'Number' ||
    ['normal', 'bold', 'bolder', 'lighter'].includes(name(nodes[0]!) ?? ''));

const space = near(FAR, 'auto');

const JUDGES: ReadonlyMap<string, Judge> = new Map<string, Judge>([
  [
    'display',
    words('block', 'inline', 'inline-block', 'list-item', 'table', 'table-row', 'table-cell'),
  ],
  ['visibility', words('visible')],
  ['opacity', opacity],
  ['font-size', fontSize],
  ['line-height', lineHeight],
  ['color', ink],
  ['background', paper],
  ['background-color', paper],
  ['font-family', fontFamily],
  ['font-weight', weight],
  ['font-style', words('normal', 'italic', 'oblique')],
  ['text-align', words('left', 'right', 'center', 'justify', 'start', 'end')],
  ['text-decoration', decoration],
  ['text-decoration-line', decoration],
  ['vertical-align', raised],
  ['white-space', words('normal', 'nowrap', 'pre', 'pre-wrap', 'pre-line')],
  ['word-break', words('normal', 'break-word', 'break-all', 'keep-all')],
  ['word-wrap', words('normal', 'break-word')],
  ['overflow-wrap', words('normal', 'break-word', 'anywhere')],
  ['table-layout', words('auto', 'fixed')],
  ['cursor', words('auto', 'default', 'pointer', 'text')],
  ['border-collapse', words('collapse', 'separate')],
  ['border-spacing', near(24)],
  ['border-radius', corner],
  ['letter-spacing', near(4, 'normal')],
  ['text-indent', near(64)],
  ...['margin', 'padding'].flatMap((box): [string, Judge][] =>
    ['', '-top', '-right', '-bottom', '-left'].map((side) => [`${box}${side}`, space]),
  ),
  ...['', '-top', '-right', '-bottom', '-left'].flatMap((side): [string, Judge][] =>
    ['', '-width', '-style', '-color'].map((part) => [`border${side}${part}`, border]),
  ),
  ...['width', 'max-width'].map((side): [string, Judge] => [side, extent(100)]),
  ...['height', 'max-height'].map((side): [string, Judge] => [side, extent(WIDE + 1)]),
  ...['min-width', 'min-height'].map((side): [string, Judge] => [side, extent(0)]),
]);

const DECIDING: ReadonlySet<string> = new Set([
  'color',
  'background',
  'background-color',
  'font-size',
]);

function declared(css: string): Declaration[] | undefined {
  let broken = /[\\<]/u.test(css);
  const list = parse(css, {
    context: 'declarationList',
    onParseError: () => {
      broken = true;
    },
  });
  if (broken || list.type !== 'DeclarationList') return undefined;
  const found = list.children.toArray();
  return found.every((node) => node.type === 'Declaration') ? found : undefined;
}

function undecided(): StyleVerdict {
  return { hides: true, loose: true, images: true, marks: false, boxed: true };
}

export function styleVerdict(css: string): StyleVerdict {
  if (css.length > STYLE_LENGTH) return undecided();
  let found: Declaration[] | undefined;
  try {
    found = declared(css);
  } catch {
    return undecided();
  }
  if (found === undefined) return undecided();
  const verdict: StyleVerdict = {
    hides: false,
    loose: false,
    images: false,
    marks: false,
    boxed: false,
  };
  const decided = new Set<string>();
  for (const { property, value } of found) {
    const key = property.toLowerCase();
    const kind = key.startsWith('background') ? 'background' : key;
    const twice = decided.has(kind) && DECIDING.has(key);
    decided.add(kind);
    const judge = JUDGES.get(key);
    const ok =
      judge !== undefined && value.type === 'Value' && judge(value.children.toArray(), verdict);
    if (!ok || twice) {
      verdict.hides = true;
      if (judge === undefined || twice) verdict.loose = true;
    }
  }
  return verdict;
}

export function colorVerdict(value: string): number | undefined {
  const color = value.trim().toLowerCase();
  if (color.length > 32) return undefined;
  return color.startsWith('#') ? hexShade(color.slice(1)) : hexShade(COLOR_NAMES.get(color) ?? '');
}

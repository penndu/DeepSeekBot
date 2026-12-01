import {
  defaultTreeAdapter,
  html as names,
  Parser,
  type DefaultTreeAdapterTypes as Tree,
} from 'parse5';

import type {
  ConnectorMailExtra,
  ConnectorMailPart,
} from '@botharness/host-protocol/connector-action';

const CHUNK = 2_048;
const DEPTH = 400;
const FORMATS = 100;
const NODES = 12_000;
const ATTRIBUTES = 400;

const words = (text: string): ReadonlySet<string> => new Set(text.split(' '));
const BLOCKS = words(
  'address article aside blockquote center dd details dialog dir div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr legend li main menu nav ol optgroup option p plaintext pre section summary table tbody tfoot thead tr ul xmp',
);
const SPACED = words('h1 h2 h3 h4 h5 h6 p pre table');
const EMBEDDED = words(
  'applet audio canvas embed frame iframe math noembed noframes object svg video',
);
const UNSEEN: ReadonlyMap<string, ConnectorMailExtra> = new Map([
  ['link', 'styles'],
  ['script', 'scripts'],
  ['style', 'styles'],
  ['template', 'templates'],
  ['title', 'titles'],
]);
const RAW = words('iframe noembed noframes script style title');
const PRE = words('listing plaintext pre textarea xmp');
const LABELS = words('abbr alt aria-description aria-label label placeholder summary title value');
const TARGETS = words('action formaction href');

export interface HtmlBudget {
  nodes: number;
  deadline: number;
}

export interface HtmlText {
  parts: ConnectorMailPart[];
  also: Map<ConnectorMailExtra, number>;
}

class Refused extends Error {}

export function htmlBudget(milliseconds: number): HtmlBudget {
  return { nodes: 2 * NODES, deadline: performance.now() + milliseconds };
}

function parse(source: string, budget: HtmlBudget): Tree.DocumentFragment {
  let nodes = NODES;
  const spend = () => {
    if (--nodes < 0 || --budget.nodes < 0) throw new Refused();
  };
  const adapter: typeof defaultTreeAdapter = {
    ...defaultTreeAdapter,
    createElement(tag, namespace, attributes) {
      spend();
      if (attributes.length > ATTRIBUTES) throw new Refused();
      return defaultTreeAdapter.createElement(tag, namespace, attributes);
    },
    createCommentNode(data) {
      spend();
      return defaultTreeAdapter.createCommentNode(data);
    },
  };
  const context = defaultTreeAdapter.createElement('div', names.NS.HTML, []);
  const parser = Parser.getFragmentParser(context, {
    scriptingEnabled: false,
    treeAdapter: adapter,
  });
  for (let at = 0; ; at += CHUNK) {
    const last = at + CHUNK >= source.length;
    parser.tokenizer.write(source.slice(at, at + CHUNK), last);
    if (
      performance.now() > budget.deadline ||
      parser.openElements.stackTop > DEPTH ||
      parser.activeFormattingElements.entries.length > FORMATS
    )
      throw new Refused();
    if (last) return parser.getFragment();
  }
}

function joins(left: ConnectorMailPart, right: ConnectorMailPart): boolean {
  const chip = [left, right].some(({ image, control }) => image === true || control === true);
  return !chip && left.link === right.link;
}

class Writer {
  readonly parts: ConnectorMailPart[] = [];
  readonly also = new Map<ConnectorMailExtra, number>();
  readonly linked = new Map<string, number>();
  emitted = 0;
  #breaks = 0;
  #space = false;

  count(kind: ConnectorMailExtra): void {
    this.also.set(kind, (this.also.get(kind) ?? 0) + 1);
  }

  line(count: number): void {
    this.#breaks = Math.max(this.#breaks, count);
    this.#space = false;
  }

  break(): void {
    this.#breaks++;
    this.#space = false;
  }

  gap(): void {
    if (this.#breaks === 0) this.#space = true;
  }

  part(part: ConnectorMailPart): void {
    const gap = this.#breaks > 0 ? '\n'.repeat(Math.min(this.#breaks, 3)) : this.#space ? ' ' : '';
    const last = this.parts.at(-1);
    if (last !== undefined && gap !== '')
      this.#add(joins(last, part) ? { ...part, text: gap } : { text: gap });
    this.#add(part);
    if (part.link !== undefined) this.linked.set(part.link, this.emitted);
    this.#breaks = 0;
    this.#space = false;
    this.emitted++;
  }

  #add(part: ConnectorMailPart): void {
    const last = this.parts.at(-1);
    if (last !== undefined && joins(last, part)) last.text += part.text;
    else this.parts.push({ ...part });
  }

  text(text: string, link: string | undefined, pre: boolean): void {
    const linked = link === undefined ? {} : { link };
    if (pre) {
      if (text !== '') this.part({ text, ...linked });
      return;
    }
    const flat = text.replace(/[ \t\n\f\r]+/gu, ' ');
    if (flat.startsWith(' ')) this.gap();
    const start = flat.startsWith(' ') ? 1 : 0;
    const shown = flat.slice(start, flat.length > start && flat.endsWith(' ') ? -1 : undefined);
    if (shown === '') return;
    this.part({ text: shown, ...linked });
    if (flat.endsWith(' ')) this.gap();
  }
}

type Attributes = ReadonlyMap<string, string>;

function attributesOf(element: Tree.Element): Attributes {
  return new Map(
    element.attrs.map(({ name, prefix, value }) => [
      prefix === undefined || prefix === '' || prefix === 'xlink' ? name : `${prefix}:${name}`,
      value,
    ]),
  );
}

interface Open {
  node: Tree.Element;
  link: string | undefined;
  pre: boolean;
  emitted: number;
  items: number;
}

const visible = (text: string | undefined): text is string =>
  text !== undefined && text.trim() !== '';

function chip(writer: Writer, tag: string, attributes: Attributes, link: string | undefined): void {
  const picture = tag === 'img' || (tag === 'input' && attributes.get('type') === 'image');
  const shown = picture ? ['alt', 'title'] : ['value', 'placeholder', 'alt', 'title'];
  const text = [...new Set(shown.map((name) => attributes.get(name)).filter(visible))].join(' · ');
  writer.part({
    text,
    ...(link === undefined ? {} : { link }),
    ...(picture ? { image: true as const } : { control: true as const }),
  });
}

function marker(list: Tree.ParentNode | null, open: Open | undefined, attributes: Attributes) {
  if (list === null || !('tagName' in list) || list.tagName !== 'ol' || open === undefined)
    return '• ';
  const given = Number(attributes.get('value') ?? Number.NaN);
  const start = Number(attributesOf(list).get('start') ?? 1);
  open.items = Number.isInteger(given)
    ? given
    : open.items === 0
      ? Number.isInteger(start)
        ? start
        : 1
      : open.items + 1;
  return `${open.items}. `;
}

function enter(writer: Writer, node: Tree.Element, parent: Open | undefined): Open {
  const tag = node.tagName;
  const attributes = attributesOf(node);
  const unseen = UNSEEN.get(tag);
  if (unseen !== undefined) writer.count(unseen);
  if (EMBEDDED.has(tag)) writer.count('embedded');
  const control = tag === 'input' || tag === 'textarea';
  const anchor = tag === 'a' || tag === 'area';
  let link = parent?.link;
  if (SPACED.has(tag)) writer.line(2);
  else if (BLOCKS.has(tag)) writer.line(1);
  for (const [name, value] of attributes) {
    if (TARGETS.has(name) && tag !== 'link') {
      if (anchor && name === 'href') link = value;
      else writer.part({ text: '', link: value });
    } else if (
      LABELS.has(name) &&
      visible(value) &&
      !(tag === 'img' && (name === 'alt' || name === 'title')) &&
      !control &&
      !(name === 'value' && (tag === 'li' || tag === 'option'))
    )
      writer.count('labels');
    else if (name === 'background' && visible(value)) writer.count('images');
  }
  if (tag === 'meta') {
    const target = /url\s*=\s*['"]?([^'"]+)/iu.exec(
      (attributes.get('content') ?? '').slice(0, 4_000),
    );
    if (attributes.has('http-equiv') && target !== null)
      writer.part({ text: '', link: target[1]!.trim() });
  }
  if (tag === 'br') writer.break();
  else if (tag === 'hr') writer.part({ text: '———' });
  else if (tag === 'img' || tag === 'input') chip(writer, tag, attributes, link);
  else if (tag === 'textarea') chip(writer, tag, attributes, link);
  else if (tag === 'td' || tag === 'th') writer.gap();
  else if (tag === 'li') {
    writer.part({ text: marker(node.parentNode, parent, attributes).trimEnd() });
    writer.gap();
  }
  return {
    node,
    link,
    pre: parent?.pre === true || PRE.has(tag),
    emitted: writer.emitted,
    items: 0,
  };
}

function leave(writer: Writer, { node, link, emitted }: Open): void {
  const tag = node.tagName;
  const anchor = tag === 'a' || tag === 'area';
  if (anchor && link !== undefined && (writer.linked.get(link) ?? -1) < emitted)
    writer.part({ text: '', link });
  if (tag === 'li' || SPACED.has(tag)) writer.line(tag === 'li' ? 1 : 2);
  else if (BLOCKS.has(tag)) writer.line(1);
  else if (tag === 'td' || tag === 'th') writer.gap();
}

function walk(fragment: Tree.DocumentFragment): HtmlText {
  const writer = new Writer();
  const opens: Open[] = [];
  const work: (Tree.ChildNode | Open)[] = fragment.childNodes.toReversed();
  for (let next = work.pop(); next !== undefined; next = work.pop()) {
    if ('node' in next) {
      leave(writer, next);
      opens.pop();
    } else if ('data' in next) writer.count('comments');
    else if ('value' in next) {
      const parent = opens.at(-1);
      if (parent !== undefined && RAW.has(parent.node.tagName)) continue;
      writer.text(next.value, parent?.link, parent?.pre === true);
    } else if ('tagName' in next) {
      const open = enter(writer, next, opens.at(-1));
      opens.push(open);
      work.push(open, ...next.childNodes.toReversed());
    }
  }
  return { parts: writer.parts, also: writer.also };
}

export function htmlText(source: string, budget: HtmlBudget): HtmlText | undefined {
  try {
    return walk(parse(source, budget));
  } catch (error) {
    if (error instanceof Refused) return undefined;
    throw error;
  }
}

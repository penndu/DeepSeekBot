import type {
  ConnectorMailNote,
  ConnectorMailPart,
} from '@botharness/host-protocol/connector-action';

import { decoded } from './mail-entities.js';
import {
  colorVerdict,
  PAPER,
  plainFont,
  readable,
  styleVerdict,
  type StyleVerdict,
} from './mail-style.js';

const DEPTH_LIMIT = 256;
const PAPERS = 8;

const words = (text: string): ReadonlySet<string> => new Set(text.split(' '));

const VOID = words('br col hr img link meta wbr');
const FORMATTING = words('a b big code em font i s small strike strong tt u');
const INLINE = words('abbr cite del ins kbd mark q samp span sub sup var');
const HEADINGS = words('h1 h2 h3 h4 h5 h6');
const BLOCK = words(
  'address article aside blockquote center dd div dl dt figcaption figure footer h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section table ul',
);
const SPACED = words('h1 h2 h3 h4 h5 h6 p pre');
const ROWS = words('table thead tbody tfoot tr');
const SECTIONS = words('thead tbody tfoot');
const CELLS = words('td th');
const TABLE_PARTS = words('caption col colgroup tbody td tfoot th thead tr');
const HEAD_PARTS = words('link meta script style title');
const LINES = words('body caption head html tbody tfoot thead title tr');
const KNOWN: ReadonlySet<string> = new Set([
  ...VOID,
  ...FORMATTING,
  ...INLINE,
  ...BLOCK,
  ...TABLE_PARTS,
  ...HEAD_PARTS,
  'body',
  'head',
  'html',
]);
const MARKED = words('del s strike sub sup');
const LIST_BARRIERS = words('caption ol table td th ul');
const IMPLIED = words('dd dt li p');

const QUIET_ATTRIBUTES = words(
  'align border cellpadding cellspacing charset class colspan content id lang name rel role rowspan target valign',
);
const LINK_ATTRIBUTES = ['href', 'xlink:href', 'action', 'formaction'] as const;
const DOCTYPE =
  /^!doctype\s+html(?:\s+public\s+"-\/\/w3c\/\/dtd [\w. ]+\/\/en"(?:\s+"https?:\/\/www\.w3\.org\/[\w./-]+")?)?\s*$/iu;
const SPACE = /[ \t\n\f\r]/u;

interface Frame {
  name: string;
  hidden: boolean;
  link: string | undefined;
  pre: boolean;
  tiny: boolean;
  ink: number;
  papers: readonly number[];
  emitted: number;
  items: number;
}

interface Tag {
  name: string;
  close: boolean;
  attributes: Map<string, string>;
  end: number;
}

class Undecided extends Error {}

function readTag(html: string, start: number): Tag | undefined {
  const close = html[start + 1] === '/';
  let at = start + (close ? 2 : 1);
  const nameStart = at;
  while (at < html.length && !SPACE.test(html[at]!) && html[at] !== '/' && html[at] !== '>') at++;
  const name = html.slice(nameStart, at).toLowerCase();
  const attributes = new Map<string, string>();
  while (at < html.length) {
    while (at < html.length && (SPACE.test(html[at]!) || html[at] === '/')) at++;
    if (html[at] === '>') return { name, close, attributes, end: at + 1 };
    const keyStart = at;
    if (html[at] === '=') at++;
    while (at < html.length && !SPACE.test(html[at]!) && !/[/>=]/u.test(html[at]!)) at++;
    const key = html.slice(keyStart, at).toLowerCase();
    while (at < html.length && SPACE.test(html[at]!)) at++;
    let value = '';
    if (html[at] === '=') {
      at++;
      while (at < html.length && SPACE.test(html[at]!)) at++;
      const quote = html[at];
      if (quote === '"' || quote === "'") {
        const end = html.indexOf(quote, at + 1);
        if (end < 0) return undefined;
        value = html.slice(at + 1, end);
        at = end + 1;
      } else {
        const valueStart = at;
        while (at < html.length && !SPACE.test(html[at]!) && html[at] !== '>') at++;
        value = html.slice(valueStart, at);
      }
    }
    if (key !== '' && !attributes.has(key)) attributes.set(key, decoded(value, true));
  }
  return undefined;
}

function commentEnd(html: string, start: number): { text: string; end: number } {
  if (!html.startsWith('<!--', start)) {
    const end = html.indexOf('>', start);
    return end < 0
      ? { text: html.slice(start + 1), end: html.length }
      : { text: html.slice(start + 1, end), end: end + 1 };
  }
  const from = start + 4;
  const short = /^-?>/u.exec(html.slice(from, from + 2));
  if (short !== null) return { text: '', end: from + short[0].length };
  const pattern = /--!?>/gu;
  pattern.lastIndex = from;
  const found = pattern.exec(html);
  return found === null
    ? { text: html.slice(from), end: html.length }
    : { text: html.slice(from, found.index), end: found.index + found[0].length };
}

function same(left: ConnectorMailPart, right: ConnectorMailPart): boolean {
  return (
    left.link === right.link &&
    left.hidden === right.hidden &&
    left.image === undefined &&
    right.image === undefined
  );
}

class Writer {
  readonly parts: ConnectorMailPart[] = [];
  readonly notes = new Set<ConnectorMailNote>();
  readonly #verdicts = new Map<string, StyleVerdict>();
  readonly #stack: Frame[] = [
    {
      name: '',
      hidden: false,
      link: undefined,
      pre: false,
      tiny: false,
      ink: 0,
      papers: [PAPER],
      emitted: 0,
      items: 0,
    },
  ];
  readonly #seen = new Set<string>();
  #emitted = 0;
  #breaks = 0;
  #space = false;
  #started = false;
  #begun = false;

  get #top(): Frame {
    return this.#stack.at(-1)!;
  }

  #push(part: ConnectorMailPart): void {
    const last = this.parts.at(-1);
    if (last !== undefined && same(last, part)) last.text += part.text;
    else this.parts.push({ ...part });
  }

  #separate(next: ConnectorMailPart): void {
    const gap = this.#breaks > 0 ? '\n'.repeat(Math.min(this.#breaks, 3)) : this.#space ? ' ' : '';
    const last = this.parts.at(-1);
    if (this.#started && gap !== '')
      this.#push(last !== undefined && same(last, next) ? { ...next, text: gap } : { text: gap });
    this.#breaks = 0;
    this.#space = false;
    this.#started = true;
  }

  #line(count: number): void {
    this.#breaks = Math.max(this.#breaks, count);
    this.#space = false;
  }

  #break(): void {
    this.#breaks++;
    this.#space = false;
  }

  #gap(): void {
    if (this.#breaks === 0) this.#space = true;
  }

  text(text: string): void {
    if (text === '') return;
    const blank = text.trim() === '' && /^[ \t\n\f\r]*$/u.test(text);
    if (!blank) {
      if (this.#top.name === 'head' || this.#top.name === 'colgroup' || ROWS.has(this.#top.name))
        throw new Undecided();
      this.#begun = true;
    }
    this.add(text);
  }

  add(text: string, options: { hidden?: boolean; image?: boolean; pre?: boolean } = {}): void {
    const { hidden, link, tiny, ink, papers } = this.#top;
    const faint = tiny || papers.some((paper) => !readable(ink, paper));
    const unseen = hidden || options.hidden === true || (options.image !== true && faint);
    const state = {
      ...(link === undefined ? {} : { link }),
      ...(unseen ? { hidden: true as const } : {}),
      ...(options.image === true ? { image: true as const } : {}),
    };
    if (state.hidden === true && (text.trim() !== '' || state.image === true))
      this.notes.add('hidden');
    if (options.image === true) {
      this.#separate({ text, ...state });
      this.#emitted++;
      this.parts.push({ text, ...state });
      return;
    }
    if (options.pre === true || this.#top.pre) {
      if (text === '') return;
      this.#separate({ text, ...state });
      this.#emitted++;
      this.#push({ text, ...state });
      return;
    }
    const flat = text.replace(/[ \t\n\f\r]+/gu, ' ');
    const trimmed = flat.slice(flat.startsWith(' ') ? 1 : 0, flat.endsWith(' ') ? -1 : undefined);
    if (flat.startsWith(' ')) this.#gap();
    if (flat === ' ' || trimmed === '') return;
    this.#separate({ text: trimmed, ...state });
    this.#emitted++;
    this.#push({ text: trimmed, ...state });
    if (flat.endsWith(' ')) this.#gap();
  }

  #link(link: string, hidden: boolean): void {
    const part = { text: '', link, ...(hidden ? { hidden: true as const } : {}) };
    this.#separate(part);
    this.#emitted++;
    this.parts.push(part);
    if (hidden) this.notes.add('hidden');
  }

  #pop(): void {
    const frame = this.#stack.pop()!;
    if (frame.name === 'a' && frame.link !== undefined && frame.emitted === this.#emitted)
      this.#link(frame.link, frame.hidden);
    if (frame.name === 'q') this.add('”', { pre: true });
    if (SPACED.has(frame.name)) this.#line(2);
    else if (BLOCK.has(frame.name) || LINES.has(frame.name)) this.#line(1);
    else if (CELLS.has(frame.name)) this.#gap();
  }

  #open(name: string): boolean {
    return this.#stack.some((frame) => frame.name === name);
  }

  #implied(except: string): void {
    while (IMPLIED.has(this.#top.name) && this.#top.name !== except) this.#pop();
  }

  close(name: string): void {
    if (name === 'br') return this.#break();
    if (name === 'body' || name === 'html') return;
    if (name === 'p' && !this.#open('p')) {
      if (ROWS.has(this.#top.name) || this.#top.name === 'head') throw new Undecided();
      return this.#line(2);
    }
    if (HEADINGS.has(name) && !this.#open(name)) {
      if (this.#stack.some((frame) => HEADINGS.has(frame.name))) throw new Undecided();
      return;
    }
    if (!this.#open(name)) return;
    if (ROWS.has(name) || CELLS.has(name) || name === 'caption' || name === 'colgroup') {
      const closes = (top: string) =>
        IMPLIED.has(top) ||
        (name !== 'caption' && name !== 'colgroup' && !CELLS.has(name)
          ? CELLS.has(top) ||
            (name !== 'tr' && top === 'tr') ||
            (name === 'table' && (SECTIONS.has(top) || top === 'colgroup'))
          : false);
      while (this.#top.name !== name && closes(this.#top.name)) this.#pop();
    } else if (BLOCK.has(name)) this.#implied(name);
    if (this.#top.name !== name) throw new Undecided();
    this.#pop();
  }

  finish(): void {
    while (this.#stack.length > 1) this.#pop();
  }

  #style(css: string): StyleVerdict {
    const known = this.#verdicts.get(css);
    if (known !== undefined) return known;
    const verdict = styleVerdict(css);
    this.#verdicts.set(css, verdict);
    return verdict;
  }

  #attributes({ name, attributes }: Tag): {
    hidden: boolean;
    tiny: boolean;
    ink: number;
    papers: readonly number[];
  } {
    const parent = this.#top;
    let { tiny, ink } = parent;
    let paper: number | undefined;
    let hidden = false;
    let boxed = false;
    for (const [key, value] of attributes) {
      if (key === 'style') continue;
      if (key === 'hidden') hidden = true;
      else if (key === 'color' && name === 'font') {
        const found = colorVerdict(value);
        if (found === undefined) hidden = true;
        else ink = found;
      } else if (key === 'bgcolor') {
        const found = colorVerdict(value);
        if (found === undefined) hidden = true;
        else paper = found;
      } else if (key === 'face' && name === 'font') {
        if (!plainFont(value.split(','))) this.notes.add('styles');
      } else if (key === 'size' && name === 'font') {
        if (!/^(?:[2-7]|\+[1-4])$/u.test(value.trim())) hidden = true;
      } else if (
        (key === 'href' && name === 'a') ||
        (name === 'img' && /^(?:alt|src|srcset)$/u.test(key))
      )
        continue;
      else if (key === 'width' || key === 'height') {
        const size = /^(\d{1,4})(px|%)?$/u.exec(value.trim());
        if (name !== 'img' && (size === null || Number(size[1]) < 3 || Number(size[1]) > 1_200))
          hidden = true;
      } else if (key === 'dir') this.notes.add('styles');
      else if (key === 'http-equiv') {
        if (value.trim().toLowerCase() !== 'content-type') this.notes.add('removed');
      } else if (key === 'background') {
        this.notes.add('images');
        hidden = true;
      } else if (!QUIET_ATTRIBUTES.has(key) && !key.startsWith('data-') && !key.startsWith('xmlns'))
        this.notes.add('removed');
    }
    const css = attributes.get('style');
    if (css !== undefined) {
      const verdict = this.#style(css);
      if (verdict.loose || verdict.hides) this.notes.add('styles');
      if (verdict.images) this.notes.add('images');
      if (verdict.marks) this.notes.add('marks');
      if (verdict.hides) hidden = true;
      if (verdict.size !== undefined) tiny = !verdict.size;
      ink = verdict.ink ?? ink;
      paper = verdict.paper ?? paper;
      boxed = verdict.boxed;
    }
    const grows = CELLS.has(name) || ROWS.has(name) || name === 'body' || name === 'html';
    let papers = parent.papers;
    if (paper !== undefined)
      papers = boxed && !grows ? [...new Set([...parent.papers, paper])] : [paper];
    if (papers.length > PAPERS) hidden = true;
    return { hidden, tiny, ink, papers: papers.slice(0, PAPERS) };
  }

  #place(name: string): void {
    if (!KNOWN.has(name)) throw new Undecided();
    if (name === 'html' || name === 'head' || name === 'body') {
      const top = this.#top.name;
      if (this.#seen.has(name) || this.#begun || (top !== '' && top !== 'html'))
        throw new Undecided();
      if (name === 'html' && this.#seen.size > 0) throw new Undecided();
      if (name === 'head' && this.#seen.has('body')) throw new Undecided();
      this.#seen.add(name);
      return;
    }
    if (this.#top.name === 'head') {
      if (!HEAD_PARTS.has(name)) throw new Undecided();
      return;
    }
    if (!HEAD_PARTS.has(name)) this.#begun = true;
    if (TABLE_PARTS.has(name)) return this.#placeInTable(name);
    if (ROWS.has(this.#top.name) || this.#top.name === 'colgroup') {
      if (name === 'style' || name === 'script') return;
      throw new Undecided();
    }
    if (name === 'li' || name === 'dd' || name === 'dt') this.#placeItem(name);
    if (BLOCK.has(name)) {
      if (name === 'table' && this.#openSince('p')) throw new Undecided();
      if (this.#top.name === 'p') this.#pop();
      else if (this.#openSince('p')) throw new Undecided();
    }
    if (HEADINGS.has(name) && HEADINGS.has(this.#top.name)) this.#pop();
    if (name === 'a' && this.#openSince('a')) throw new Undecided();
  }

  #openSince(name: string): boolean {
    for (let at = this.#stack.length - 1; at > 0; at--) {
      const frame = this.#stack[at]!;
      if (frame.name === name) return true;
      if (CELLS.has(frame.name) || frame.name === 'caption') return false;
    }
    return false;
  }

  #placeItem(name: string): void {
    const twins = name === 'li' ? ['li'] : ['dd', 'dt'];
    let at = this.#stack.length - 1;
    while (at > 0 && this.#stack[at]!.name === 'p') at--;
    if (twins.includes(this.#stack[at]!.name)) {
      while (this.#stack.length > at) this.#pop();
      return;
    }
    for (; at > 0 && !LIST_BARRIERS.has(this.#stack[at]!.name); at--)
      if (twins.includes(this.#stack[at]!.name)) throw new Undecided();
  }

  #placeInTable(name: string): void {
    if (!this.#open('table')) throw new Undecided();
    const leave = (...names: string[]) => {
      let at = this.#stack.length - 1;
      while (at > 0 && IMPLIED.has(this.#stack[at]!.name)) at--;
      const cell = names.includes('td') && CELLS.has(this.#stack[at]!.name);
      if (cell) while (this.#stack.length > at) this.#pop();
      while (names.includes(this.#top.name) && !CELLS.has(this.#top.name)) this.#pop();
    };
    let parents: string[];
    if (CELLS.has(name)) {
      leave('td');
      parents = ['tr'];
    } else if (name === 'tr') {
      leave('td', 'tr', 'colgroup');
      parents = ['table', ...SECTIONS];
    } else if (SECTIONS.has(name)) {
      leave('td', 'tr', 'colgroup', ...SECTIONS);
      parents = ['table'];
    } else if (name === 'col') {
      parents = ['table', 'colgroup'];
    } else {
      leave('colgroup');
      parents = ['table'];
    }
    if (!parents.includes(this.#top.name)) throw new Undecided();
    if (name === 'tfoot' || name === 'caption') this.notes.add('styles');
    if (name === 'thead' && this.#top.items > 0) this.notes.add('styles');
    this.#top.items++;
  }

  open(tag: Tag): void {
    const { name, attributes } = tag;
    this.#place(name);
    if (name === 'script') this.notes.add('removed');
    if (MARKED.has(name)) this.notes.add('marks');
    const found = this.#attributes(tag);
    const hidden = this.#top.hidden || found.hidden || name === 'title';
    const href = attributes.get('href');
    if (SPACED.has(name)) this.#line(2);
    else if (BLOCK.has(name) || LINES.has(name)) this.#line(1);
    for (const key of LINK_ATTRIBUTES) {
      const target = attributes.get(key);
      if (target !== undefined && name !== 'link' && (name !== 'a' || key !== 'href'))
        this.#link(target, hidden);
    }
    if (VOID.has(name)) {
      if (name === 'br') this.#break();
      else if (name === 'hr') {
        this.add('———');
        this.#line(1);
      } else if (name === 'img') {
        this.notes.add('images');
        this.add(attributes.get('alt') ?? '', { image: true, hidden });
      } else if (name === 'link') this.notes.add('styles');
      return;
    }
    if (this.#stack.length >= DEPTH_LIMIT) throw new Undecided();
    this.#stack.push({
      name,
      hidden,
      link: name === 'a' && href !== undefined ? href : this.#top.link,
      pre: this.#top.pre || name === 'pre',
      tiny: found.tiny,
      ink: found.ink,
      papers: found.papers,
      emitted: this.#emitted,
      items: 0,
    });
    if (name === 'q') this.add('“', { pre: true });
    if (name !== 'li') return;
    const list = this.#stack.at(-2)!;
    list.items++;
    this.add(list.name === 'ol' ? `${list.items}. ` : '• ', { pre: true });
  }
}

function read(writer: Writer, html: string, whole: boolean): void {
  let at = 0;
  while (at < html.length) {
    const open = html.indexOf('<', at);
    if (open < 0) {
      writer.text(decoded(html.slice(at)));
      break;
    }
    const next = html.slice(open + 1, open + 3);
    const tagLike = /^\/?[a-z]/iu.test(next);
    if (!tagLike && !/^[!?/]/u.test(next)) {
      writer.text(decoded(html.slice(at, open + 1)));
      at = open + 1;
      continue;
    }
    writer.text(decoded(html.slice(at, open)));
    if (!tagLike) {
      const comment = commentEnd(html, open);
      if (comment.text.trim() !== '' && !DOCTYPE.test(comment.text))
        writer.add(comment.text, { hidden: true });
      at = comment.end;
      continue;
    }
    const tag = readTag(html, open);
    if (tag === undefined) {
      if (whole) throw new Undecided();
      break;
    }
    at = tag.end;
    if (tag.close) {
      writer.close(tag.name);
      continue;
    }
    writer.open(tag);
    if (tag.name !== 'style' && tag.name !== 'script' && tag.name !== 'title') continue;
    const pattern = new RegExp(`</${tag.name}(?=[\\s/>])`, 'giu');
    pattern.lastIndex = at;
    const end = pattern.exec(html)?.index;
    if (end === undefined && whole) throw new Undecided();
    const text = html.slice(at, end);
    if (tag.name === 'style') writer.notes.add('styles');
    else if (tag.name === 'title') writer.add(decoded(text), { pre: true });
    at = end ?? html.length;
  }
  writer.finish();
}

export function htmlParts(
  html: string,
  whole: boolean,
): { parts: ConnectorMailPart[]; notes: Set<ConnectorMailNote> } | undefined {
  const writer = new Writer();
  try {
    read(writer, html, whole);
  } catch (error) {
    if (error instanceof Undecided) return undefined;
    throw error;
  }
  return { parts: writer.parts, notes: writer.notes };
}

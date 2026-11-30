import { decodeNamedCharacterReference } from 'decode-named-character-reference';

import type {
  ConnectorMailNote,
  ConnectorMailPart,
} from '@botharness/host-protocol/connector-action';

import { colorVerdict, PAPER, readable, styleVerdict } from './mail-style.js';

const DEPTH_LIMIT = 256;

const VOID: ReadonlySet<string> = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);
const BLOCK: ReadonlySet<string> = new Set([
  'address',
  'article',
  'blockquote',
  'body',
  'center',
  'dd',
  'div',
  'dl',
  'dt',
  'footer',
  'head',
  'header',
  'html',
  'li',
  'main',
  'ol',
  'section',
  'table',
  'tbody',
  'tfoot',
  'thead',
  'title',
  'tr',
  'ul',
]);
const SPACED: ReadonlySet<string> = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'pre']);
const PLAIN: ReadonlySet<string> = new Set([
  ...BLOCK,
  ...SPACED,
  'a',
  'abbr',
  'b',
  'br',
  'cite',
  'code',
  'col',
  'colgroup',
  'em',
  'font',
  'hr',
  'i',
  'img',
  'kbd',
  'meta',
  'q',
  's',
  'small',
  'span',
  'strike',
  'strong',
  'style',
  'sub',
  'sup',
  'td',
  'th',
  'tt',
  'u',
  'var',
  'wbr',
]);
const RAW_TEXT: ReadonlySet<string> = new Set([
  'iframe',
  'noembed',
  'noframes',
  'script',
  'style',
  'xmp',
]);
const ESCAPED_TEXT: ReadonlySet<string> = new Set(['textarea', 'title']);
const HIDDEN_TAGS: ReadonlySet<string> = new Set(['datalist', 'template', 'title']);
const QUIET_ATTRIBUTES: ReadonlySet<string> = new Set([
  'align',
  'border',
  'cellpadding',
  'cellspacing',
  'charset',
  'class',
  'colspan',
  'content',
  'face',
  'id',
  'lang',
  'name',
  'rel',
  'role',
  'rowspan',
  'target',
  'valign',
]);

interface Frame {
  name: string;
  hidden: boolean;
  link: string | undefined;
  pre: boolean;
  tiny: boolean;
  ink: number;
  paper: number;
  emitted: number;
  items: number;
}

interface Tag {
  name: string;
  close: boolean;
  attributes: Map<string, string>;
  end: number;
}

const LINK_ATTRIBUTES = ['href', 'xlink:href', 'action', 'formaction'] as const;
const DOCTYPE =
  /^!doctype\s+html(?:\s+public\s+"-\/\/w3c\/\/dtd [\w. ]+\/\/en"(?:\s+"https?:\/\/www\.w3\.org\/[\w./-]+")?)?\s*$/iu;
const SPACE = /[ \t\n\f\r]/u;

function decoded(text: string): string {
  return text.replace(
    /&(?:#x([0-9a-f]{1,8});?|#(\d{1,8});?|([a-z][a-z0-9]*);)/giu,
    (whole, hex, decimal, name) => {
      if (typeof name === 'string') return decodeNamedCharacterReference(name) || whole;
      const code = hex === undefined ? Number(decimal) : Number.parseInt(String(hex), 16);
      return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
        ? String.fromCodePoint(code)
        : '\ufffd';
    },
  );
}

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
    if (key !== '' && !attributes.has(key)) attributes.set(key, decoded(value));
  }
  return undefined;
}

function commentEnd(html: string, start: number): { text: string; end: number } {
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
  readonly #stack: Frame[] = [
    {
      name: '',
      hidden: false,
      link: undefined,
      pre: false,
      tiny: false,
      ink: 0,
      paper: PAPER,
      emitted: 0,
      items: 0,
    },
  ];
  #emitted = 0;
  #breaks = 0;
  #space = false;
  #started = false;

  get #top(): Frame {
    return this.#stack[this.#stack.length - 1]!;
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

  add(text: string, options: { hidden?: boolean; image?: boolean; pre?: boolean } = {}): void {
    const { hidden, link, tiny, ink, paper } = this.#top;
    const unseen =
      hidden ||
      options.hidden === true ||
      (options.image !== true && (tiny || !readable(ink, paper)));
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
    const words = flat.trim() === '' && /^ *$/u.test(flat) ? '' : flat.replace(/^ | $/gu, '');
    if (flat.startsWith(' ')) this.gap();
    if (words === '') return;
    this.#separate({ text: words, ...state });
    this.#emitted++;
    this.#push({ text: words, ...state });
    if (flat.endsWith(' ')) this.gap();
  }

  link(link: string, hidden: boolean): void {
    const part = { text: '', link, ...(hidden ? { hidden: true as const } : {}) };
    this.#separate(part);
    this.#emitted++;
    this.parts.push(part);
    if (hidden) this.notes.add('hidden');
  }

  #pop(): void {
    const frame = this.#stack.pop()!;
    if (frame.name === 'a' && frame.link !== undefined && frame.emitted === this.#emitted)
      this.link(frame.link, frame.hidden);
    if (SPACED.has(frame.name)) this.line(2);
    else if (BLOCK.has(frame.name)) this.line(1);
    else if (frame.name === 'td' || frame.name === 'th') this.gap();
  }

  close(name: string): void {
    if (name === 'br') return this.break();
    if (name === 'p' && !this.#stack.some((frame) => frame.name === 'p')) return this.line(2);
    let at = this.#stack.length - 1;
    while (at > 0 && this.#stack[at]!.name !== name) at--;
    if (at === 0) return;
    while (this.#stack.length > at) this.#pop();
  }

  finish(): void {
    while (this.#stack.length > 1) this.#pop();
  }

  #attributes({ name, attributes }: Tag): {
    hidden: boolean;
    tiny: boolean;
    ink: number;
    paper: number;
  } {
    let { tiny, ink, paper } = this.#top;
    let hidden = false;
    for (const [key, value] of attributes) {
      if (key === 'style') {
        const verdict = styleVerdict(value);
        if (verdict.unsure) this.notes.add('styles');
        if (verdict.images) this.notes.add('images');
        if (verdict.hides) hidden = true;
        tiny = verdict.tiny ?? tiny;
        ink = verdict.ink ?? ink;
        paper = verdict.paper ?? paper;
      } else if (key === 'hidden') hidden = true;
      else if (key === 'color' && name === 'font') {
        const verdict = colorVerdict(value);
        if (verdict.unsure) this.notes.add('styles');
        ink = verdict.ink ?? ink;
      } else if (key === 'bgcolor') {
        const verdict = colorVerdict(value);
        if (verdict.unsure) this.notes.add('styles');
        paper = verdict.ink ?? paper;
      } else if (key === 'size' && name === 'font') continue;
      else if (
        (key === 'href' && name === 'a') ||
        (name === 'img' && /^(?:alt|src|srcset)$/u.test(key))
      )
        continue;
      else if (key === 'width' || key === 'height') {
        if (name !== 'img' && /^\s*[0-2]\s*(?:px)?\s*$/u.test(value)) hidden = true;
      } else if (key === 'dir') this.notes.add('styles');
      else if (key === 'http-equiv') {
        if (value.trim().toLowerCase() !== 'content-type') this.notes.add('removed');
      } else if (key === 'background') this.notes.add('images');
      else if (!QUIET_ATTRIBUTES.has(key) && !key.startsWith('data-') && !key.startsWith('xmlns'))
        this.notes.add('removed');
    }
    return { hidden, tiny, ink, paper };
  }

  open(tag: Tag): void {
    const { name, attributes } = tag;
    if (!PLAIN.has(name)) this.notes.add('removed');
    if (name === 'a') this.close('a');
    if (name === 'li' && this.#top.name === 'li') this.close('li');
    if ((BLOCK.has(name) || SPACED.has(name)) && this.#top.name === 'p') this.close('p');
    const found = this.#attributes(tag);
    const hidden = this.#top.hidden || found.hidden || HIDDEN_TAGS.has(name);
    const href = attributes.get('href');
    if (SPACED.has(name)) this.line(2);
    else if (BLOCK.has(name)) this.line(1);
    for (const key of LINK_ATTRIBUTES) {
      const target = attributes.get(key);
      if (target !== undefined && name !== 'link' && (name !== 'a' || key !== 'href'))
        this.link(target, hidden);
    }
    if (VOID.has(name)) {
      if (name === 'br') this.break();
      else if (name === 'hr') {
        this.line(1);
        this.add('———');
        this.line(1);
      } else if (name === 'img') {
        this.notes.add('images');
        this.add(attributes.get('alt') ?? '', { image: true, hidden });
      } else if (name === 'link') this.notes.add('styles');
      return;
    }
    if (this.#stack.length >= DEPTH_LIMIT) {
      this.notes.add('removed');
      if (hidden) this.notes.add('hidden');
      if (name === 'a' && href !== undefined) this.link(href, hidden);
      return;
    }
    this.#stack.push({
      name,
      hidden,
      link: name === 'a' && href !== undefined ? href : this.#top.link,
      pre: this.#top.pre || name === 'pre',
      tiny: found.tiny,
      ink: found.ink,
      paper: found.paper,
      emitted: this.#emitted,
      items: 0,
    });
    if (name !== 'li') return;
    const list = this.#stack.at(-2)!;
    list.items++;
    this.add(list.name === 'ol' ? `${list.items}. ` : '• ', { pre: true });
  }
}

export function htmlParts(html: string): {
  parts: ConnectorMailPart[];
  notes: Set<ConnectorMailNote>;
} {
  const writer = new Writer();
  let at = 0;
  while (at < html.length) {
    const open = html.indexOf('<', at);
    if (open < 0) {
      writer.add(decoded(html.slice(at)));
      break;
    }
    const next = html.slice(open + 1, open + 3);
    const tagLike = /^\/?[a-z]/iu.test(next);
    if (!tagLike && !/^[!?/]/u.test(next)) {
      writer.add(decoded(html.slice(at, open + 1)));
      at = open + 1;
      continue;
    }
    writer.add(decoded(html.slice(at, open)));
    if (!tagLike) {
      const comment = html.startsWith('<!--', open)
        ? commentEnd(html, open)
        : (() => {
            const end = html.indexOf('>', open);
            return end < 0
              ? { text: html.slice(open + 1), end: html.length }
              : { text: html.slice(open + 1, end), end: end + 1 };
          })();
      if (comment.text.trim() !== '' && !DOCTYPE.test(comment.text))
        writer.add(comment.text, { hidden: true });
      at = comment.end;
      continue;
    }
    const tag = readTag(html, open);
    if (tag === undefined) {
      writer.notes.add('removed');
      writer.add(html.slice(open), { hidden: true });
      break;
    }
    at = tag.end;
    if (tag.close) {
      writer.close(tag.name);
      continue;
    }
    writer.open(tag);
    const raw = RAW_TEXT.has(tag.name);
    if (tag.name === 'plaintext') {
      writer.add(html.slice(at), { pre: true });
      break;
    }
    if (!raw && !ESCAPED_TEXT.has(tag.name)) continue;
    const pattern = new RegExp(`</${tag.name}(?=[\\s/>])`, 'giu');
    pattern.lastIndex = at;
    const end = pattern.exec(html)?.index ?? html.length;
    const text = html.slice(at, end);
    if (tag.name === 'style') writer.notes.add('styles');
    else if (tag.name !== 'script') writer.add(raw ? text : decoded(text), { pre: true });
    at = end;
  }
  writer.finish();
  return { parts: writer.parts, notes: writer.notes };
}

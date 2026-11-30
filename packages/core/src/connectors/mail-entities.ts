import { decodeNamedCharacterReference } from 'decode-named-character-reference';

const LEGACY: ReadonlySet<string> = new Set(
  `AElig AMP Aacute Acirc Agrave Aring Atilde Auml COPY Ccedil ETH Eacute Ecirc Egrave Euml GT
  Iacute Icirc Igrave Iuml LT Ntilde Oacute Ocirc Ograve Oslash Otilde Ouml QUOT REG THORN Uacute
  Ucirc Ugrave Uuml Yacute aacute acirc acute aelig agrave amp aring atilde auml brvbar ccedil cedil
  cent copy curren deg divide eacute ecirc egrave eth euml frac12 frac14 frac34 gt iacute icirc iexcl
  igrave iquest iuml laquo lt macr micro middot nbsp not ntilde oacute ocirc ograve ordf ordm oslash
  otilde ouml para plusmn pound quot raquo reg sect shy sup1 sup2 sup3 szlig thorn times uacute ucirc
  ugrave uml uuml yacute yen yuml`.split(/\s+/u),
);
const LEGACY_LENGTH = 6;

const WINDOWS = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';

function character(code: number): string {
  if (code >= 0x80 && code <= 0x9f) return WINDOWS[code - 0x80]!;
  return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
    ? String.fromCodePoint(code)
    : '\ufffd';
}

function named(name: string, ended: boolean, next: string, attribute: boolean): string | undefined {
  if (ended) {
    const whole = decodeNamedCharacterReference(name);
    if (whole !== false) return whole;
  }
  for (let end = Math.min(name.length, LEGACY_LENGTH); end > 1; end--) {
    const short = name.slice(0, end);
    if (!LEGACY.has(short)) continue;
    const rest = name.slice(end) + (ended ? ';' : '');
    if (attribute && (rest === '' ? next === '=' : /^[a-z0-9=]/iu.test(rest))) return undefined;
    return `${decodeNamedCharacterReference(short) || short}${rest}`;
  }
  return undefined;
}

export function decoded(text: string, attribute = false): string {
  return text.replace(
    /&(?:#x([0-9a-f]+);?|#(\d+);?|([a-z][a-z0-9]{0,40})(;?))/giu,
    (
      whole: string,
      hex: string | undefined,
      decimal: string | undefined,
      name: string | undefined,
      end: string | undefined,
      at: number,
    ) => {
      if (name !== undefined)
        return named(name, end === ';', text[at + whole.length] ?? '', attribute) ?? whole;
      return character(hex === undefined ? Number(decimal) : Number.parseInt(hex, 16));
    },
  );
}

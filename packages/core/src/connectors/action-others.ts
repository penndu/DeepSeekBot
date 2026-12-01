import type { ConnectorOthers } from '@botharness/host-protocol/connector-action';

import { record } from './action-args.js';
import { line, NAME_LENGTH } from './action-text.js';

const NAMES_LIMIT = 12;

export function keyName(path: string): string {
  const shown = line(path.replace(/(?:\[\])+$/u, ''), NAME_LENGTH).value;
  return /^[\w$.[\]-]+$/u.test(shown) ? shown : JSON.stringify(shown);
}

export class ActionOthers {
  readonly #names = new Set<string>();
  #count = 0;

  add(path: string): void {
    this.#count++;
    this.#names.add(keyName(path));
  }

  all(value: unknown, path: string): void {
    const parts = Array.isArray(value) ? value : record(value);
    if (parts === undefined || Object.keys(parts).length === 0) this.add(path);
    else if (Array.isArray(parts)) for (const part of parts) this.all(part, `${path}[]`);
    else
      for (const [name, part] of Object.entries(parts))
        this.all(part, path === '' ? name : `${path}.${name}`);
  }

  list(): ConnectorOthers & { other: number } {
    const names = [...this.#names];
    const more = names.length - NAMES_LIMIT;
    return {
      other: this.#count,
      ...(names.length === 0 ? {} : { otherKeys: names.slice(0, NAMES_LIMIT) }),
      ...(more > 0 ? { otherMore: more } : {}),
    };
  }
}

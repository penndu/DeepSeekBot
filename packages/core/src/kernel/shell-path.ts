import { delimiter } from 'node:path';

export function prependShellPath(directory: string, inherited: string | undefined): string {
  return inherited === undefined ? directory : `${directory}${delimiter}${inherited}`;
}

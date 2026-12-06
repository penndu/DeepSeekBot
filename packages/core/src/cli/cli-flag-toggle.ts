import { CliLiveError } from './cli-live-error.js';

export function toggle(
  command: string,
  on: boolean | undefined,
  off: boolean | undefined,
  flags: [string, string],
): boolean {
  if ((on === true) === (off === true))
    throw new CliLiveError(
      'usage',
      `${command} needs --${flags[0]} or --${flags[1]}, not both or neither.`,
    );
  return on === true;
}

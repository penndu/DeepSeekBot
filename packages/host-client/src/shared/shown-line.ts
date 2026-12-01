import { connectorRequestText } from './connector-request';

export function shownLine(value: string, limit: number): string {
  const points = [...connectorRequestText(value.slice(0, 8 * limit))];
  return points.length <= limit && value.length <= 8 * limit
    ? points.join('')
    : `${points.slice(0, limit).join('').trimEnd()}…`;
}

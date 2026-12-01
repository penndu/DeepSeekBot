import type { DatabaseSync } from 'node:sqlite';
import type { MessagingInboundEvent } from '../provider.js';

export type TobAdmission = (
  db: DatabaseSync,
  botSlug: string,
  event: Omit<MessagingInboundEvent, 'text'>,
  context: boolean,
) => boolean;

let registered: TobAdmission | undefined;

export function registerTobAdmission(admission: TobAdmission): void {
  if (registered !== undefined && registered !== admission)
    throw new Error('Tob admission is already registered');
  registered = admission;
}

export const tobAdmissionAllowed: TobAdmission = (db, botSlug, event, context) =>
  registered?.(db, botSlug, event, context) ?? false;

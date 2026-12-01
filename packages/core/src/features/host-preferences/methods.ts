import { z } from 'zod';
import {
  BOT_MODE_NAMESPACE,
  DEFAULT_ASSIGNMENT_CONCURRENCY_LIMIT,
  DEFAULT_BOT_HOP_LIMIT,
  DEFAULT_BOT_MODE_DEVELOPER,
  DEFAULT_BOT_MODE_GROUP_AUTO_ACCEPT,
  DEFAULT_BOT_MODE_SHOW_APPROVAL_REVIEW_SESSIONS,
  DEFAULT_BOT_MODE_SHOW_BOT_SESSIONS,
  isAssignmentConcurrencyLimit,
  isBotHopLimit,
} from '@botharness/host-client/shared/bot-mode-settings';
import type { HumanContext } from '../../humans/context.js';
import { asObject, invalidInput, type BridgeResult } from '../../kernel/method-utils.js';

const flag = (value: unknown) => typeof value === 'boolean';

const FIELDS = {
  autoAcceptGroupInvites: { fallback: DEFAULT_BOT_MODE_GROUP_AUTO_ACCEPT, valid: flag },
  botHopLimit: { fallback: DEFAULT_BOT_HOP_LIMIT, valid: isBotHopLimit },
  assignmentConcurrencyLimit: {
    fallback: DEFAULT_ASSIGNMENT_CONCURRENCY_LIMIT,
    valid: isAssignmentConcurrencyLimit,
  },
  developerMode: { fallback: DEFAULT_BOT_MODE_DEVELOPER, valid: flag },
  showBotSessions: { fallback: DEFAULT_BOT_MODE_SHOW_BOT_SESSIONS, valid: flag },
  showApprovalReviewSessions: {
    fallback: DEFAULT_BOT_MODE_SHOW_APPROVAL_REVIEW_SESSIONS,
    valid: flag,
  },
} as const;

type Field = keyof typeof FIELDS;
const fields = Object.keys(FIELDS) as Field[];
const isField = (key: string): key is Field => Object.hasOwn(FIELDS, key);

const writeInput = z
  .object({
    expectedRevision: z.number().int().min(0),
    patch: z.record(z.string(), z.union([z.boolean(), z.number()])),
  })
  .strict();

export type HostPreferencesInput = z.infer<typeof writeInput>;

export interface HostPreferencesView {
  revision: number;
  values: Partial<Record<Field, boolean | number>>;
}

export interface HostPreferenceSettings {
  describe(options: { redactSecrets: boolean }): { ns: string; value: unknown; revision: number }[];
  update(ns: string, patch: object, expectedRevision: number): Promise<void>;
}

export interface HostPreferencesBridgeDeps {
  hostPreferenceSettings?: () => HostPreferenceSettings | undefined;
}

export interface HostPreferencesBridgeContext {
  deps: HostPreferencesBridgeDeps;
  human: HumanContext;
  isHostOwner(): boolean;
}

export type HostPreferencesMethods = {
  hostPreferences(payload: unknown): Promise<BridgeResult<HostPreferencesView>>;
  hostPreferencesSet(payload: unknown): Promise<BridgeResult<HostPreferencesView>>;
};

const refuse = (code: string, message: string): BridgeResult<never> => ({
  ok: false,
  error: { code, message },
});

export function createHostPreferencesMethods({
  deps,
  human,
  isHostOwner,
}: HostPreferencesBridgeContext): HostPreferencesMethods {
  const authorized = () => isHostOwner() && human.caller !== 'bot';
  const forbidden = (): BridgeResult<never> => ({
    ok: false,
    error: {
      code: 'permission-required',
      message: 'Only the Host Owner can use Host preferences',
      details: { permission: 'owner' },
    },
  });
  const unavailable = () => refuse('settings-unavailable', 'Host settings are unavailable');
  const read = (): HostPreferencesView | undefined => {
    const row = deps
      .hostPreferenceSettings?.()
      ?.describe({ redactSecrets: true })
      .find((entry) => entry.ns === BOT_MODE_NAMESPACE);
    if (row === undefined) return undefined;
    const stored = new Map(
      Object.entries(typeof row.value === 'object' && row.value !== null ? row.value : {}),
    );
    const values: HostPreferencesView['values'] = {};
    for (const field of fields) {
      const value: unknown = stored.get(field);
      values[field] = FIELDS[field].valid(value)
        ? (value as boolean | number)
        : FIELDS[field].fallback;
    }
    return { revision: row.revision, values };
  };
  return {
    hostPreferences(payload) {
      if (!authorized()) return Promise.resolve(forbidden());
      if (!z.object({}).strict().safeParse(payload).success)
        return Promise.resolve(invalidInput('hostPreferences takes no input'));
      const value = read();
      return Promise.resolve(value === undefined ? unavailable() : { ok: true, value });
    },
    async hostPreferencesSet(payload) {
      if (!authorized()) return forbidden();
      const sent = asObject(asObject(payload)['patch']);
      if (!Object.keys(sent).every(isField))
        return invalidInput('Known Host preferences with valid values are required');
      const input = writeInput.safeParse(payload);
      if (!input.success) return invalidInput('A revision and Host preferences are required');
      const { expectedRevision, patch } = input.data;
      const entries = Object.entries(patch);
      if (
        entries.length === 0 ||
        entries.some(([key, value]) => !isField(key) || !FIELDS[key].valid(value))
      )
        return invalidInput('Known Host preferences with valid values are required');
      const stale = () =>
        refuse('stale-revision', 'Host settings changed; read them again before editing');
      const settings = deps.hostPreferenceSettings?.();
      const current = read();
      if (settings === undefined || current === undefined) return unavailable();
      if (current.revision !== expectedRevision) return stale();
      try {
        await settings.update(BOT_MODE_NAMESPACE, patch, expectedRevision);
      } catch (error) {
        if ((error as { code?: unknown }).code === 'SETTINGS_CONFLICT') return stale();
        return refuse('settings-write-failed', 'The Host preferences could not be saved');
      }
      const value = read();
      return value === undefined ? unavailable() : { ok: true, value };
    },
  };
}

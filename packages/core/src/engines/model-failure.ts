import { invalidInput, type BridgeResult } from '../kernel/method-utils.js';
import { ModelPresetError } from '../models/presets.js';
import { TeamError, teamFailure } from '../team-policy/error.js';
import { EngineRefusal } from './engine-session.js';

export function modelFailure(error: unknown): BridgeResult<never> {
  if (error instanceof ModelPresetError)
    return { ok: false, error: { code: error.code, message: error.message } };
  if (error instanceof EngineRefusal)
    return {
      ok: false,
      error: {
        code: error.code,
        message: error.message,
        ...(error.references === undefined
          ? {}
          : { details: { references: [...error.references] } }),
      },
    };
  if (error instanceof TeamError) return teamFailure(error);
  return invalidInput(error instanceof Error ? error.message : String(error));
}

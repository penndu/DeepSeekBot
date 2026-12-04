import { z } from 'zod';

export const backupStepSchema = z.enum(['collect', 'write', 'verify']);
export type BackupStep = z.infer<typeof backupStepSchema>;

export const backupFailureDetailsSchema = z.object({
  step: backupStepSchema,
  errno: z
    .string()
    .regex(/^[A-Z][A-Z0-9_]{0,63}$/u)
    .optional(),
  syscall: z
    .string()
    .regex(/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/u)
    .optional(),
  path: z
    .string()
    .max(1024)
    .regex(/^<(?:profile|home|destination|external)>(?:\/[^\p{Cc}\\:<>]*)?$/u)
    .optional(),
  version: z.string().regex(/^[\w.+-]{1,80}$/u),
  os: z.string().regex(/^[\w-]{1,32}$/u),
});
export type BackupFailureDetails = z.infer<typeof backupFailureDetailsSchema>;

export const backupFailureSchema = z.object({
  code: z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/u),
  details: z.unknown().transform((value) => backupFailureDetailsSchema.safeParse(value).data),
});

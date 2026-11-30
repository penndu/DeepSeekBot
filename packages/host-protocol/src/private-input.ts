import { z } from 'zod';

export const PRIVATE_FIELD_PATTERN = '[a-z][a-z0-9_]{0,47}';
export const PRIVATE_FIELD_ID = new RegExp(`^${PRIVATE_FIELD_PATTERN}$`, 'u');

export const privateRequestSchema = z
  .strictObject({
    account: z.string().min(1).max(120),
    purpose: z.string().min(1).max(1000),
    fields: z
      .array(
        z.strictObject({
          id: z.string().regex(PRIVATE_FIELD_ID),
          label: z.string().min(1).max(120),
          required: z.boolean(),
        }),
      )
      .min(1)
      .max(8),
  })
  .refine(
    (request) => new Set(request.fields.map((field) => field.id)).size === request.fields.length,
  );

export type PrivateInputDeclaration = z.infer<typeof privateRequestSchema>;

export const privateInputCardSchema = privateRequestSchema
  .safeExtend({
    opaque: z.boolean().optional(),
    decidedBy: z
      .strictObject({ humanId: z.string(), displayName: z.string().optional() })
      .optional(),
    sessionId: z.string().min(1).optional(),
    expiresAt: z
      .string()
      .refine((at) => Number.isFinite(Date.parse(at)))
      .optional(),
    replacesMessageId: z
      .string()
      .regex(/^[0-9a-f-]{36}$/)
      .optional(),
  })
  .refine((card) => card.sessionId !== undefined || card.replacesMessageId !== undefined);

export type PrivateInputCard = z.infer<typeof privateInputCardSchema>;

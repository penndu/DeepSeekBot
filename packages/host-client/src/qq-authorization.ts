const states = [
  'starting',
  'pending',
  'refreshing',
  'connecting',
  'connected',
  'failed',
  'cancelled',
];

export interface QqProvisioning {
  attemptId: string;
  status: string;
  expiresAt: number;
  pollIntervalMs: number;
  qrDataUrl?: string;
  accountRef?: string;
}

export function readQqProvisioning(raw: unknown, expectedId?: string): QqProvisioning {
  const input =
    typeof raw === 'object' && raw !== null && 'provisioning' in raw ? raw.provisioning : raw;
  if (
    typeof input !== 'object' ||
    input === null ||
    !('attemptId' in input) ||
    typeof input.attemptId !== 'string' ||
    !/^[a-z\d_-]{1,128}$/iu.test(input.attemptId) ||
    (expectedId !== undefined && expectedId !== input.attemptId) ||
    !('status' in input) ||
    typeof input.status !== 'string' ||
    !states.includes(input.status)
  )
    throw new Error('invalid-qq-provisioning');

  const expiry = 'expiresAt' in input ? input.expiresAt : undefined;
  const expiresAt =
    typeof expiry === 'number'
      ? expiry
      : typeof expiry === 'string'
        ? Date.parse(expiry)
        : Date.now() + 5 * 60_000;
  if (!Number.isFinite(expiresAt)) throw new Error('invalid-qq-provisioning');

  const source = 'qrCodeDataUrl' in input ? input.qrCodeDataUrl : undefined;
  const qrDataUrl =
    typeof source === 'string' &&
    source.length <= 2 * 1024 * 1024 &&
    /^data:image\/(?:png|webp);base64,[a-z\d+/]+={0,2}$/iu.test(source)
      ? source
      : undefined;
  const accountRef =
    'botId' in input && typeof input.botId === 'string' && /^[a-z\d_-]{1,128}$/iu.test(input.botId)
      ? input.botId
      : undefined;
  const interval =
    'pollIntervalMs' in input &&
    typeof input.pollIntervalMs === 'number' &&
    Number.isFinite(input.pollIntervalMs)
      ? input.pollIntervalMs
      : 1000;
  return {
    attemptId: input.attemptId,
    status: input.status,
    expiresAt,
    pollIntervalMs: Math.min(10_000, Math.max(500, interval)),
    ...(qrDataUrl === undefined ? {} : { qrDataUrl }),
    ...(accountRef === undefined ? {} : { accountRef }),
  };
}

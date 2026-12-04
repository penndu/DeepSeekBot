import type { PairingRequest } from '../pairing.js';
import type { ExternalUserRole } from '../permissions/index.js';
import { ALLOW_WORDS, REJECT_WORDS } from './text-approvals.js';

export interface PairingReply {
  decision: 'approve' | 'reject';
  role?: string;
  reference?: string;
}

const byLength = (words: readonly string[]) => [...words].sort((a, b) => b.length - a.length);
const ALLOW = byLength(ALLOW_WORDS);
const REJECT = byLength(REJECT_WORDS);
const cjk = /^\p{Script=Han}/u;

function leading(body: string, words: string[]) {
  const lower = body.toLowerCase();
  for (const word of words) {
    if (!lower.startsWith(word)) continue;
    const rest = body.slice(word.length);
    if (!rest || /^\s/u.test(rest) || cjk.test(word)) return rest.trim();
  }
  return undefined;
}

export function parsePairingReply(text: string): PairingReply | undefined {
  let reference: string | undefined;
  const body = text
    .replace(/(?:^|\s)#([A-Fa-f0-9]{10})(?=\s|$)/u, (_, ref: string) => {
      reference = ref.toUpperCase();
      return ' ';
    })
    .trim()
    .replace(/[。.!！]+$/u, '')
    .trim();
  const rejected = leading(body, REJECT);
  if (rejected !== undefined)
    return rejected ? undefined : { decision: 'reject', ...(reference ? { reference } : {}) };
  const role = leading(body, ALLOW);
  if (role === undefined || role.length > 80) return undefined;
  return {
    decision: 'approve',
    ...(role ? { role } : {}),
    ...(reference ? { reference } : {}),
  };
}

export function renderPairingReview(
  request: PairingRequest,
  platform: string,
  roles: ExternalUserRole[],
  defaultRoleId?: string,
): string {
  const names = roles.map((role) =>
    role.id === defaultRoleId ? `${role.name} (default / 默认)` : role.name,
  );
  return [
    'Pairing review / 配对审核',
    [
      `Applicant / 申请人: ${request.actorName ? `${request.actorName} (${request.actorId})` : request.actorId}`,
      `App / 应用: ${request.accountName} · ${platform}`,
      `Conversation / 会话: ${request.conversationKind === 'group' ? 'group / 群' : 'DM / 私聊'} ${request.conversationId}`,
      `Expires / 到期: ${request.expiresAt}`,
      `Roles you can assign / 可分配角色: ${names.join(', ') || 'None / 无'}`,
    ].join('\n'),
    defaultRoleId && roles.some((role) => role.id === defaultRoleId)
      ? 'Reply to this message with "approve" for the default Role, "approve <role>" or "reject". / 回复本消息「同意」使用默认角色，或「同意 <角色>」「拒绝」。'
      : 'Reply to this message with "approve <role>" or "reject". / 回复本消息「同意 <角色>」或「拒绝」。',
    `#${request.reference}`,
  ]
    .join('\n\n')
    .slice(0, 16000);
}

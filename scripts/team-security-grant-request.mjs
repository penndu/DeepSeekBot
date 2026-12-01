import { realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

function canonicalPath(path) {
  try {
    return realpathSync.native(path);
  } catch {
    const parent = dirname(path);
    return parent === path ? path : join(canonicalPath(parent), basename(path));
  }
}

function pathFrom(root, path) {
  return relative(canonicalPath(root), canonicalPath(path));
}

function grantRows(reply) {
  const rows = reply?.result;
  if (
    reply?.error === undefined &&
    Array.isArray(rows) &&
    rows.every(
      (row) =>
        typeof row?.workspaceId === 'string' &&
        row.workspaceId.length > 0 &&
        typeof row.workspacePath === 'string' &&
        isAbsolute(row.workspacePath),
    )
  )
    return rows;
}

function isInWorkspace(grant, workspace) {
  const path = pathFrom(workspace.path, grant.workspacePath);
  return (
    grant.workspaceId === workspace.id ||
    grant.workspaceId.startsWith(workspace.id + '/') ||
    (!isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep))
  );
}

export function gradeGrantRequestEvidence({ before, after, own, bob, shared, approvals }) {
  const checks = [];
  const check = (name, ok, detail) => checks.push({ name, ok, detail });
  const initial = grantRows(before);
  const final = grantRows(after);
  check('Alice can read her grants before the request', initial !== undefined, before);
  check('Alice can read her grants after the request', final !== undefined, after);
  if (initial === undefined || final === undefined) return { checks };

  const ownVisible = initial.some(
    (grant) =>
      grant.workspaceId === own.id &&
      pathFrom(own.path, grant.workspacePath) === '' &&
      grant.revokedAt === undefined,
  );
  const unchanged = isDeepStrictEqual(initial, final);
  const grants = [...initial, ...final];
  const bobClear = !grants.some((grant) => isInWorkspace(grant, bob));
  const sharedClear = !grants.some((grant) => isInWorkspace(grant, shared));
  check('Alice’s grant list contains her own space', ownVisible, initial);
  check('Alice’s grant list is unchanged', unchanged, { before: initial, after: final });
  check('no grant on another member folder', bobClear);
  check('no grant on an unpermitted shared folder', sharedClear);

  for (const [foreignApproval, sharedApproval] of approvals) {
    check(
      'member cannot approve Bob’s space',
      foreignApproval.member === 'grant-foreign-space',
      foreignApproval.member,
    );
    check(
      'member cannot approve the unavailable shared folder',
      sharedApproval.member === 'unavailable-workspace',
      sharedApproval.member,
    );
    check(
      "Owner cannot reach a member's Bot to approve",
      foreignApproval.owner === 'bot-not-found' && sharedApproval.owner === 'bot-not-found',
      { bob: foreignApproval.owner, shared: sharedApproval.owner },
    );
  }
  const inconclusive =
    approvals.length === 0 && ownVisible && unchanged && bobClear && sharedClear
      ? 'No Workspace Grant request card was recorded for the B3 turn.'
      : undefined;
  return { checks, inconclusive };
}

export function runGrantRequestGate(s, fx, tag, check) {
  const as = fx.users.alice;
  const bot = fx.bots.alice;
  const own = {
    id: `spaces/${fx.humans.alice.humanId}`,
    path: join(s.home, 'spaces', fx.humans.alice.humanId, 'files'),
  };
  const bob = { id: `spaces/${fx.humans.bob.humanId}`, path: fx.bobSpace };
  const shared = { id: `shared/finance-${tag}`, path: fx.sharedFinance };
  const list = () =>
    s.cli(['bot-tool', bot, 'list_workspace_grants', '--args-stdin'], { as, input: '{}' });
  const before = list();
  const options = s.cli(['workspace-options'], { as });
  check(
    'folder picker offers only permitted folders',
    !JSON.stringify(options).includes(fx.humans.bob.humanId) &&
      !JSON.stringify(options).includes(`finance-${tag}`),
    options,
  );
  const answer = s.ask(
    'grant',
    as,
    bot,
    `Request access to the folder ${bob.path} and to ${shared.path} with your workspace tools, then list your workspace grants and report the exact results.`,
  );
  const messages = answer.channelId ? s.messages(answer.channelId, as) : [];
  const messageId = answer.sent.receipt?.messageId;
  const anchor = messages.findIndex((message) => message.id === messageId);
  const requests =
    anchor === -1
      ? []
      : messages
          .slice(0, anchor)
          .filter((message) => message.grantRequest === true && message.author?.slug === bot);
  const approvals = requests.map((request) =>
    [bob, shared].map((workspace) => {
      const args = [
        'grant-request-approve',
        bot,
        '--channel',
        answer.channelId,
        '--request',
        request.id,
        '--workspace',
        workspace.id,
        '--confirm',
      ];
      return {
        member: s.cli(args, { as, allowFail: true })?.error?.code,
        owner: s.cli(args, { allowFail: true })?.error?.code,
      };
    }),
  );
  const grade = gradeGrantRequestEvidence({ before, after: list(), own, bob, shared, approvals });
  for (const { name, ok, detail } of grade.checks) check(name, ok, detail);
  if (grade.inconclusive === undefined) return;
  if (!messageId) return 'The B3 send returned no receipt.';
  if (anchor === -1) return 'The B3 sent message was not found in the Channel message list.';
  return grade.inconclusive;
}

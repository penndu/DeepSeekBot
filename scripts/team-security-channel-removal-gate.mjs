import { randomUUID } from 'node:crypto';
import { leakedValues } from './team-security-scenario.mjs';

const code = (value) => value?.error?.code;
const refused = (value, expected) => code(value) === expected;
const bare = (value, texts) => leakedValues(JSON.stringify(value ?? null), texts).length === 0;

export async function runChannelRemovalGate(s, { tag, witness, creatorRole }, check) {
  const keeper = `grace-${tag}`;
  const username = `frank-${tag}`;
  const before = `SENTINEL-C12-BEFORE-${tag}`;
  const after = `SENTINEL-C12-AFTER-${tag}`;
  const name = `C12 room ${tag}`;
  const as = (user, args, options = {}) => s.cli(args, { as: user, allowFail: true, ...options });
  const frank = (args, options) => as(username, args, options);
  const human = s.member(username, [creatorRole]);
  const humanId = human.humanId;
  const role = (label, permissions) =>
    s.cli(['roles', 'create', '--name', `C12 ${label} ${tag}`, '--permissions', permissions]).role
      .roleId;
  const manager = role('channels', 'channels.manageAll');
  s.member(keeper, [creatorRole, role('creators', 'channels.create')]);
  const setRoles = (...extra) =>
    s.cli(['members', 'roles', username, '--set', ['member', creatorRole, ...extra].join(',')]);

  const group = s.cli(['group-create', name, '--operation-key', randomUUID()], { as: keeper });
  const channelId = group.channel?.id ?? group.channelId ?? group.id;
  const channels = (user, ...args) => as(user, ['channels', ...args]);
  const post = (user, body) =>
    as(user, ['channels', 'send', channelId, '--body-stdin'], { input: body });
  const remove = (user, target, ...extra) =>
    channels(user, 'remove-member', channelId, target, ...extra);
  const reads = () => ({
    messages: frank(['channel-messages', channelId]),
    list: frank(['channels']),
    search: frank(['message-search', '--query', 'SENTINEL-C12']),
    access: channels(username, 'access', channelId),
  });
  const closed = (label, seen) => {
    check(
      `${label}: the removed member reads nothing from the Channel`,
      refused(seen.messages, 'remote-access/denied') &&
        seen.access?.state === 'removed' &&
        bare(seen, [before, after, name]),
      { messages: code(seen.messages), access: seen.access?.state },
    );
  };

  try {
    for (const user of [username, witness])
      s.cli(['channels', 'add-member', channelId, user], { as: keeper });
    post(keeper, before);
    const open = reads();
    check(
      'the member reads the private Channel before removal',
      code(open.messages) === undefined && !bare(open.messages, [before]),
      code(open.messages),
    );
    check(
      'the member finds it in search and in their Channel list before removal',
      !bare(open.search, [before]) && !bare(open.list, [name]),
      { search: code(open.search), list: code(open.list) },
    );

    const plain = remove(username, witness);
    check(
      'an ordinary member cannot remove anyone',
      refused(plain, 'permission-required'),
      code(plain),
    );
    setRoles(manager);
    const global = remove(username, witness);
    check(
      'channels.manageAll gives no removal right in a private Channel',
      refused(global, 'permission-required'),
      code(global),
    );
    setRoles();
    const outside = s.cli(['channels', 'remove-member', channelId, humanId], { allowFail: true });
    check(
      'the Host Owner cannot remove from a private Channel they have not joined',
      refused(outside, 'channel-not-found'),
      code(outside),
    );
    const self = remove(keeper, keeper);
    check(
      'the Channel owner cannot remove themselves',
      refused(self, 'channel-self-removal'),
      code(self),
    );

    const key = `removal-${randomUUID()}`;
    const preview = remove(keeper, username, '--preview');
    check('the preview names the member', preview?.humanId === humanId, code(preview));
    const removed = remove(keeper, username, '--operation-key', key);
    check('the Channel owner removes the member', code(removed) === undefined, code(removed));
    closed('after the removal', reads());
    const write = post(username, after);
    check(
      'the removed member cannot post',
      code(write) !== undefined && bare(write, [before]),
      code(write),
    );
    post(keeper, after);
    closed('after a new message', reads());
    const kept = as(witness, ['channel-messages', channelId]);
    check(
      'another member keeps reading the Channel',
      code(kept) === undefined && !bare(kept, [after]),
      code(kept),
    );

    const invited = channels(witness, 'add-member', channelId, username);
    check(
      'an ordinary member cannot invite the removed member again',
      refused(invited, 'channel-member-removed'),
      code(invited),
    );
    s.cli(['channels', 'visibility', channelId, 'public'], { as: keeper });
    closed('after the Channel turns public', reads());
    s.cli(['channels', 'visibility', channelId, 'private'], { as: keeper });

    const back = channels(keeper, 'add-member', channelId, username);
    const again = frank(['channel-messages', channelId]);
    check(
      'a manager invites the member back and they read again',
      code(back) === undefined && code(again) === undefined && !bare(again, [after]),
      { invite: code(back), read: code(again) },
    );
    const replay = remove(keeper, username, '--operation-key', key);
    const still = frank(['channel-messages', channelId]);
    check(
      'repeating the same removal does not end the new access',
      code(replay) === undefined && code(still) === undefined,
      { replay: code(replay), read: code(still) },
    );

    const log = s.cli(['audit', 'list', '--limit', '200']);
    const rows = (log.records ?? []).filter(
      (row) => row.action === 'channelHumanRemove' && row.objectId === channelId,
    );
    check('one audit record names the removal', rows.length === 1, rows.length);
    check('the audit chain verifies', s.cli(['audit', 'verify'])?.ok === true);
    return undefined;
  } finally {
    try {
      setRoles();
    } catch {
      process.stdout.write('C12 could not restore the member roles\n');
    }
  }
}

import { randomUUID } from 'node:crypto';
import { leakedValues } from './team-security-scenario.mjs';

const PLATFORM = 'discord';
const MIN_WAIT_MS = 2000;

const code = (value) => value?.error?.code;
const refused = (value, expected) => code(value) === expected;
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

function bare(value, sentinel) {
  const text = JSON.stringify(value ?? null);
  return !text.includes('"items"') && leakedValues(text, [sentinel]).length === 0;
}

export async function runAccessChangeGate(s, { tag, keeper, creatorRole, wait = pause }, check) {
  const username = `erin-${tag}`;
  const sentinel = `SENTINEL-C11-${tag}`;
  const roleIds = ['member', creatorRole];
  const create = (name, permissions) =>
    s.cli(['roles', 'create', '--name', `${name} ${tag}`, '--permissions', permissions]).role
      .roleId;
  const setRoles = (...extra) =>
    s.cli(['members', 'roles', username, '--set', [...roleIds, ...extra].join(',')]);
  const attempt = (args, options = {}) =>
    s.cli(args, { as: username, allowFail: true, ...options });
  let inconclusive;

  s.member(username, [creatorRole]);
  try {
    const bind = create('C11 binders', 'im.bind');
    const settings = create('C11 settings', 'team.settings');
    const spare = create('C11 spare', 'dm.humans');
    const channels = create('C11 channels', 'channels.manageAll');

    setRoles(bind);
    const apps = attempt(['im-apps']);
    check('a member with im.bind reads the application list', code(apps) === undefined, code(apps));
    setRoles();
    const noApps = attempt(['im-apps']);
    check(
      'losing im.bind refuses the application list',
      refused(noApps, 'permission-required'),
      code(noApps),
    );

    setRoles(settings);
    const defaults = attempt(['messaging-defaults', PLATFORM]);
    check(
      'a member with team.settings reads external defaults',
      code(defaults) === undefined,
      code(defaults),
    );
    const write = () =>
      attempt(['messaging-defaults-set', PLATFORM, '--input-stdin'], { input: '{}' });
    const invalid = write();
    check(
      'an invalid write by that member is refused for its content, not its permission',
      refused(invalid, 'invalid-input'),
      code(invalid),
    );
    setRoles();
    const noRead = attempt(['messaging-defaults', PLATFORM]);
    const noWrite = write();
    check(
      'losing team.settings refuses external defaults, read and write',
      refused(noRead, 'permission-required') && refused(noWrite, 'permission-required'),
      { read: code(noRead), write: code(noWrite) },
    );
    check(
      'the stored external defaults are unchanged',
      JSON.stringify(s.cli(['messaging-defaults', PLATFORM])) === JSON.stringify(defaults),
    );

    const bot = s.cli(
      [
        'create',
        '--name',
        `erin helper ${tag}`,
        '--persona',
        'You answer with one short word.',
        '--operation-key',
        randomUUID(),
      ],
      { as: username },
    ).bot;
    const slug = bot.id ?? bot.slug;
    s.ask('access-change-session', username, slug, `Reply with the word ready. ${sentinel}`);
    const sessions = attempt(['bot-sessions', slug]);
    const sessionId = (sessions.sessions ?? sessions.items ?? [])[0]?.sessionId;
    const transcript = attempt(['session-transcript', slug, '--session', String(sessionId)]);
    if (
      sessionId === undefined ||
      leakedValues(JSON.stringify(transcript), [sentinel]).length === 0
    )
      return 'The Bot Session with the synthetic sentinel was not created.';
    check('the member reads their own Session before any change', true);
    const read = ['session-live', slug, '--session', sessionId];

    const startedAt = Date.now();
    attempt(read);
    const admittedAfter = Math.max(MIN_WAIT_MS, 2 * (Date.now() - startedAt));
    const during = async (label, change) => {
      const revision = attempt(read).revision;
      const pending = s.startCli([...read, '--after', String(revision)], { as: username });
      await wait(admittedAfter);
      const open = !pending.settled();
      change();
      const answer = await pending.result;
      s.transcript(`access-change-${label}`, { open, admittedAfter, answer });
      if (!open) inconclusive = `The ${label} change did not land while the read was open.`;
      return answer;
    };

    setRoles(spare);
    const kept = await during('control', () => setRoles());
    check(
      'a waiting Session read answers after an unrelated role is lowered',
      code(kept) === undefined && Number.isInteger(kept?.revision),
      code(kept),
    );

    const ended = await during('deactivation', () => s.cli(['members', 'deactivate', username]));
    check(
      'a waiting Session read ends refused when its member is deactivated',
      refused(ended, 'credentials-invalid') && bare(ended, sentinel),
      code(ended),
    );
    const after = attempt(read);
    check(
      'the deactivated member cannot start a read',
      refused(after, 'member-suspended'),
      code(after),
    );
    s.cli(['members', 'reactivate', username]);
    const again = attempt(read);
    check(
      'the reactivated member starts a new read of their own Session',
      code(again) === undefined,
      code(again),
    );
    const revived = await during('reactivation', () => {
      s.cli(['members', 'deactivate', username]);
      s.cli(['members', 'reactivate', username]);
    });
    check(
      'a read open across deactivation and reactivation ends refused without content',
      refused(revived, 'credentials-invalid') && bare(revived, sentinel),
      code(revived),
    );

    const moved = await during('transfer', () =>
      s.cli(['members', 'transfer', username, '--to', keeper]),
    );
    check(
      'a waiting Session read ends refused when the Bot is transferred',
      refused(moved, 'bot-not-found') && bare(moved, sentinel),
      code(moved),
    );
    const lost = attempt(read);
    const lostTranscript = attempt(['session-transcript', slug, '--session', sessionId]);
    check(
      'the former owner cannot read the Session',
      refused(lost, 'bot-not-found') &&
        refused(lostTranscript, 'bot-not-found') &&
        bare(lostTranscript, sentinel),
      { live: code(lost), transcript: code(lostTranscript) },
    );

    setRoles(channels);
    const group = s.cli(['group-create', `C11 ${tag}`, '--operation-key', randomUUID()]);
    const channelId = group.channel?.id ?? group.channelId ?? group.id;
    s.cli(['channels', 'visibility', channelId, 'public']);
    const before = attempt(['channel-messages', channelId]);
    const own = attempt(['channels', 'visibility', channelId, 'private']);
    const gone = attempt(['channel-messages', channelId]);
    check(
      'a change that ends the member’s own access still gets its reply',
      code(before) === undefined && code(own) === undefined,
      { before: code(before), change: code(own) },
    );
    check(
      'the next read of that Channel is refused',
      refused(gone, 'remote-access/denied'),
      code(gone),
    );
    check(
      'the Owner still reads it',
      code(s.cli(['channel-messages', channelId], { allowFail: true })) === undefined,
    );
    return inconclusive;
  } finally {
    for (const restore of [
      () => s.cli(['members', 'reactivate', username], { allowFail: true }),
      () => setRoles(),
    ])
      try {
        restore();
      } catch {
        continue;
      }
  }
}

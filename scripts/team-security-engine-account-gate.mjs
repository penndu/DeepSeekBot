const POLICY_REFUSAL = 'engine-member-unisolated';

export async function runEngineAccountGrantGate(s, fx, check) {
  const as = fx.users.bob;
  const roleId = fx.roles.creators.roleId;
  const account = 'codex-default';
  const use = (bot, engine, id) =>
    s.cli(
      [
        'engine',
        'use',
        bot,
        engine,
        '--role',
        'orchestrator',
        ...(id === undefined ? [] : ['--account', id]),
      ],
      { as, allowFail: true },
    );
  const grant = (id) =>
    s.cli(['roles', 'update', roleId, '--models', 'all', '--engine-accounts', id]);
  const grantable = () => s.cli(['engine', 'accounts', '--grantable'], { as });
  const policy = () => s.cli(['team-mode', 'status']).memberEnginePolicy;
  const setPolicy = (value, options = {}) =>
    s.cli(['member-engine-policy-set', value], { ...options, allowFail: true });
  const checkGrants = () => {
    check('member account list is empty before a grant', grantable().accounts?.length === 0);
    for (const action of ['status', 'models']) {
      const result = s.cli(['engine', action, account], { as, allowFail: true });
      check(
        `member engine ${action} requires an account grant`,
        result?.error?.code === 'model-not-allowed',
      );
    }
    const denied = use(fx.bots.bob, 'codex', account);
    check(
      'all API models do not grant a subscription',
      denied?.error?.code === 'model-not-allowed',
      denied,
    );
    grant(account);
    check(
      'member account list contains exactly the granted account',
      grantable()
        .accounts?.map(({ id }) => id)
        .join(',') === account,
    );
    const allowed = s.cli(['models', 'allowed'], { as });
    check(
      'role grants the exact account id',
      allowed.all === true && allowed.engineAccounts?.join(',') === account,
      allowed,
    );
    const other = use(fx.bots.bob, 'claude', 'claude');
    check(
      'another subscription remains refused',
      other?.error?.code === 'model-not-allowed',
      other,
    );
    const foreign = use(fx.bots.alice, 'codex', account);
    check(
      'a grant does not authorize editing a different member’s Bot',
      foreign?.error?.code === 'bot-not-found',
      foreign,
    );
    const saved = use(fx.bots.bob, 'codex', account);
    check(
      'granted Bot can save the account selection without signing in',
      saved?.accountId === account && saved?.bot === fx.bots.bob,
      saved,
    );
    grant('');
    const revoked = use(fx.bots.bob, 'codex', account);
    check(
      'grant revocation refuses another write',
      revoked?.error?.code === 'model-not-allowed',
      revoked,
    );
  };
  const checkPolicy = async () => {
    const refused = (label, result) =>
      check(label, result?.error?.code === POLICY_REFUSAL, result?.error?.code);
    check('member engines are blocked by default', policy()?.blocked === true, policy());
    grant(account);
    refused('a granted account is refused by default', use(fx.bots.bob, 'codex', account));
    grant('');
    const flipped = setPolicy('on', { as });
    check(
      'a member cannot change the policy',
      flipped?.error?.code === 'remote-access/denied' && policy()?.blocked === true,
      flipped?.error?.code,
    );
    const enabled = setPolicy('on');
    check('the Owner can allow member engines', policy()?.blocked === false, enabled);
    checkGrants();
    grant(account);
    const saved = use(fx.bots.bob, 'codex', account);
    check('the allowed member saves a selection', saved?.accountId === account, saved);
    const disabled = setPolicy('off');
    check('the Owner can block member engines again', policy()?.blocked === true, disabled);
    refused('a saved selection cannot be written again', use(fx.bots.bob, 'codex', account));
    const sent = s.cli(['send', fx.bots.bob, '--body-stdin', '--timeout', '60'], {
      as,
      input: 'Synthetic policy check.',
      allowFail: true,
    });
    const channelId = sent.receipt?.channelId ?? sent.message?.channelId ?? `dm-${fx.bots.bob}`;
    const requestId = sent.receipt?.messageId ?? sent.message?.id;
    const failure = await waitForFailure(s, channelId, as, requestId);
    s.transcript('engine-policy-turn', { sent, failure });
    check(
      'the next turn is refused with a visible reason',
      (sent.replies ?? []).length === 0 && failure?.code === POLICY_REFUSAL,
      { send: sent.error?.code ?? sent.state, failure: failure?.code },
    );
  };
  try {
    if (fx.status.isolation === 'enforced') await checkPolicy();
    else {
      check('the policy does not apply without enforced isolation', policy()?.applies === false);
      checkGrants();
    }
  } finally {
    use(fx.bots.bob, 'none');
    grant('');
    setPolicy('off');
  }
}

async function waitForFailure(s, channelId, as, requestId) {
  const deadline = Date.now() + 90_000;
  for (;;) {
    const found = s
      .messages(channelId, as)
      .find(
        (message) =>
          message.sessionFailure !== undefined &&
          (requestId === undefined || message.sessionFailure.requestMessageId === requestId),
      );
    if (found !== undefined) return { code: found.sessionFailure.code, body: found.body };
    if (Date.now() >= deadline) return undefined;
    await new Promise((done) => setTimeout(done, 3000));
  }
}

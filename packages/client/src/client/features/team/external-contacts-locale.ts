export const zh = {
  'team.externalContacts.title': '外部联系人',
  'team.externalContacts.search': '搜索联系人',
  'team.externalContacts.bots': '按 Bot 筛选',
  'team.externalContacts.allBots': '全部 Bot',
  'team.externalContacts.noBotMatch': '没有匹配的 Bot',
  'team.externalContacts.removeBot': '移除「{name}」',
  'team.externalContacts.status': '状态',
  'team.externalContacts.status.all': '全部',
  'team.externalContacts.status.paired': '已配对',
  'team.externalContacts.status.blocked': '已屏蔽',
  'team.externalContacts.status.requested': '申请中',
  'team.externalContacts.status.unpaired': '未配对',
  'team.externalContacts.empty': '还没有外部联系人。和 Bot 互动过的外部用户会出现在这里。',
  'team.externalContacts.botEmpty': '这个 Bot 还没有外部联系人。',
  'team.externalContacts.pick': '选一个联系人查看详情。',
  'team.externalContacts.botCount': '{count} 个 Bot',
  'team.externalContacts.perBot': '各 Bot 上的状态',
  'team.externalContacts.reach.crossApp':
    '屏蔽按「人 × Bot」记录，覆盖这个 Bot 的所有 {platform} App。',
  'team.externalContacts.reach.app':
    '{platform} 只提供 App 内的身份，屏蔽按「人 × Bot」记录，但只作用于这个联系人用过的 App。',
  'team.externalContacts.reach.summary':
    '屏蔽按「人 × Bot」记录。Discord 和 Slack 的屏蔽覆盖这个 Bot 的所有 App；飞书、微信和 QQ 只提供 App 内的身份，屏蔽只作用于联系人用过的 App。',
  'team.externalContacts.roles': '角色：{roles}',
  'team.externalContacts.noRoles': '没有角色',
  'team.externalContacts.canSpeak': '能对话',
  'team.externalContacts.cannotSpeak': '不能对话',
  'team.externalContacts.block': '屏蔽',
  'team.externalContacts.unblock': '取消屏蔽',
  'team.externalContacts.blockTitle': '在「{bot}」上屏蔽「{name}」？',
  'team.externalContacts.blockBody.crossApp':
    '「{bot}」将不再接收对方的消息，屏蔽覆盖这个 Bot 的所有 {platform} App。',
  'team.externalContacts.blockBody.app':
    '「{bot}」将不再接收对方的消息。{platform} 只提供 App 内的身份，屏蔽只作用于对方用过的 App。',
  'team.externalContacts.legacy': 'App 屏蔽',
  'team.externalContacts.legacyHint':
    '这个人在某个 App 上还有旧的屏蔽。取消这里的屏蔽后它仍然生效，要到 Bot 的「IM 角色与配对」→「已屏蔽」里清除。',
  'team.externalContacts.legacyListHint':
    '带「App 屏蔽」的联系人在某个 App 上还有旧的屏蔽。取消这里的屏蔽后它仍然生效，要到 Bot 的「IM 角色与配对」→「已屏蔽」里清除。',
  'team.externalContacts.access': '能对话的 Bot',
  'team.externalContacts.noAccess': '目前不能和任何 Bot 对话。',
  'team.externalContacts.workspace': '工作区 {id}',
  'team.externalContacts.error.permission': '你没有管理这个 Bot 外部联系人的权限。',
  'team.externalContacts.error.owner': 'Host 所有者不能被屏蔽。',
  'team.externalContacts.error.notFound': '这个联系人已不在列表里。刷新后再试。',
} as const;

export const en = {
  'team.externalContacts.title': 'External contacts',
  'team.externalContacts.search': 'Search contacts',
  'team.externalContacts.bots': 'Filter by Bot',
  'team.externalContacts.allBots': 'All Bots',
  'team.externalContacts.noBotMatch': 'No matching Bots',
  'team.externalContacts.removeBot': 'Remove {name}',
  'team.externalContacts.status': 'Status',
  'team.externalContacts.status.all': 'All',
  'team.externalContacts.status.paired': 'Paired',
  'team.externalContacts.status.blocked': 'Blocked',
  'team.externalContacts.status.requested': 'Requested',
  'team.externalContacts.status.unpaired': 'Not paired',
  'team.externalContacts.empty':
    'No external contacts yet. People who message your Bots appear here.',
  'team.externalContacts.botEmpty': 'No external contacts on this Bot yet.',
  'team.externalContacts.pick': 'Pick a contact to see details.',
  'team.externalContacts.botCount': '{count} Bots',
  'team.externalContacts.perBot': 'On each Bot',
  'team.externalContacts.reach.crossApp':
    'Blocks are kept per person and Bot, and cover all of the Bot’s {platform} Apps.',
  'team.externalContacts.reach.app':
    '{platform} only gives App-scoped identities. Blocks are kept per person and Bot, but cover only the Apps this contact used.',
  'team.externalContacts.reach.summary':
    'Blocks are kept per person and Bot. Discord and Slack blocks cover all of this Bot’s Apps. Lark, Weixin and QQ only give App-scoped identities, so their blocks cover only the Apps the contact used.',
  'team.externalContacts.roles': 'Roles: {roles}',
  'team.externalContacts.noRoles': 'No role',
  'team.externalContacts.canSpeak': 'Can talk',
  'team.externalContacts.cannotSpeak': 'Can’t talk',
  'team.externalContacts.block': 'Block',
  'team.externalContacts.unblock': 'Unblock',
  'team.externalContacts.blockTitle': 'Block {name} on {bot}?',
  'team.externalContacts.blockBody.crossApp':
    '{bot} stops receiving this person’s messages on all of this Bot’s {platform} Apps.',
  'team.externalContacts.blockBody.app':
    '{bot} stops receiving this person’s messages. {platform} only gives App-scoped identities, so the block covers only the Apps they used.',
  'team.externalContacts.legacy': 'App block',
  'team.externalContacts.legacyHint':
    'An older App-level block still applies. Unblocking here leaves it in effect. Remove it in the Bot’s IM roles and pairing → Blocked.',
  'team.externalContacts.legacyListHint':
    'Contacts tagged App block still have an older App-level block. Unblocking here leaves it in effect. Remove it in the Bot’s IM roles and pairing → Blocked.',
  'team.externalContacts.access': 'Bots they can talk to',
  'team.externalContacts.noAccess': 'Can’t talk to any Bot right now.',
  'team.externalContacts.workspace': 'Workspace {id}',
  'team.externalContacts.error.permission':
    'You don’t have permission to manage external contacts on this Bot.',
  'team.externalContacts.error.owner': 'The Host owner can’t be blocked.',
  'team.externalContacts.error.notFound':
    'This contact is no longer listed. Refresh and try again.',
} satisfies Record<keyof typeof zh, string>;

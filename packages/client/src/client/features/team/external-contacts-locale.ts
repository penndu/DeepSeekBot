export const zh = {
  'team.externalContacts.title': '外部联系人',
  'team.externalContacts.search': '搜索联系人',
  'team.externalContacts.more': '再显示 {count} 个',
  'team.externalContacts.bots': '按 Bot 筛选',
  'team.externalContacts.allBots': '全部 Bot',
  'team.externalContacts.noBotMatch': '没有匹配的 Bot',
  'team.externalContacts.removeBot': '移除「{name}」',
  'team.externalContacts.status': '状态',
  'team.externalContacts.status.all': '全部',
  'team.externalContacts.status.paired': '已批准',
  'team.externalContacts.status.blocked': '已屏蔽',
  'team.externalContacts.status.requested': '申请中',
  'team.externalContacts.status.unpaired': '未批准',
  'team.externalContacts.empty': '还没有外部联系人。联系过你的 Bot 的外部用户会出现在这里。',
  'team.externalContacts.botEmpty': '这个 Bot 还没有外部联系人。',
  'team.externalContacts.pick': '选一个联系人查看详情。',
  'team.externalContacts.botCount': '{count} 个 Bot',
  'team.externalContacts.perBot': '各 Bot 上的状态',
  'team.externalContacts.reach.crossApp': '屏蔽只针对这个 Bot，覆盖它的所有 {platform} App。',
  'team.externalContacts.reach.app':
    '{platform} 的身份只在单个 App 里有效，所以屏蔽只作用于这个联系人用过的 App。',
  'team.externalContacts.reach.summary': '屏蔽只针对单个 Bot，覆盖哪些 App 取决于平台。',
  'team.externalContacts.reach.info':
    '屏蔽只针对单个 Bot。Discord 和 Slack 的屏蔽覆盖这个 Bot 的所有 App；飞书、微信和 QQ 的身份只在单个 App 里有效，屏蔽只作用于联系人用过的 App。',
  'team.externalContacts.roles': '角色：{roles}',
  'team.externalContacts.noRoles': '没有角色',
  'team.externalContacts.canSpeak': '可以联系',
  'team.externalContacts.cannotSpeak': '联系不到',
  'team.externalContacts.block': '屏蔽',
  'team.externalContacts.unblock': '取消屏蔽',
  'team.externalContacts.blockTitle': '在「{bot}」上屏蔽「{name}」？',
  'team.externalContacts.blockBody.crossApp':
    '对方将联系不到「{bot}」，屏蔽覆盖这个 Bot 的所有 {platform} App。',
  'team.externalContacts.blockBody.app':
    '对方将联系不到「{bot}」。{platform} 的身份只在单个 App 里有效，屏蔽只作用于对方用过的 App。',
  'team.externalContacts.legacy': 'App 屏蔽',
  'team.externalContacts.legacyHint':
    '这个人在某个 App 上还有一条旧屏蔽。要让对方重新联系到 Bot，还需要去 Bot 的「IM 角色与配对」→「已屏蔽」解除。',
  'team.externalContacts.legacyListHint':
    '带「App 屏蔽」的联系人在某个 App 上还有一条旧屏蔽。要让对方重新联系到 Bot，还需要去 Bot 的「IM 角色与配对」→「已屏蔽」解除。',
  'team.externalContacts.access': '可以联系的 Bot',
  'team.externalContacts.noAccess': '现在联系不到任何 Bot。',
  'team.externalContacts.workspace': '工作区 {id}',
  'team.externalContacts.error.permission': '你没有管理这个 Bot 外部联系人的权限。',
  'team.externalContacts.error.owner': 'Owner 不能被屏蔽。',
  'team.externalContacts.error.notFound': '这个联系人已不在列表里。刷新后再试。',
} as const;

export const en = {
  'team.externalContacts.title': 'External contacts',
  'team.externalContacts.search': 'Search contacts',
  'team.externalContacts.more': 'Show {count} more',
  'team.externalContacts.bots': 'Filter by Bot',
  'team.externalContacts.allBots': 'All Bots',
  'team.externalContacts.noBotMatch': 'No matching Bots',
  'team.externalContacts.removeBot': 'Remove {name}',
  'team.externalContacts.status': 'Status',
  'team.externalContacts.status.all': 'All',
  'team.externalContacts.status.paired': 'Approved',
  'team.externalContacts.status.blocked': 'Blocked',
  'team.externalContacts.status.requested': 'Requested',
  'team.externalContacts.status.unpaired': 'Not approved',
  'team.externalContacts.empty':
    'No external contacts yet. People who message your Bots appear here.',
  'team.externalContacts.botEmpty': 'No external contacts on this Bot yet.',
  'team.externalContacts.pick': 'Pick a contact to see details.',
  'team.externalContacts.botCount': '{count} Bots',
  'team.externalContacts.perBot': 'On each Bot',
  'team.externalContacts.reach.crossApp':
    'A block applies to this Bot and covers all of its {platform} Apps.',
  'team.externalContacts.reach.app':
    '{platform} identities belong to one App, so a block covers only the Apps this contact used.',
  'team.externalContacts.reach.summary':
    'A block applies to one Bot. Which Apps it covers depends on the platform.',
  'team.externalContacts.reach.info':
    'A block applies to one Bot. Discord and Slack blocks cover all of the Bot’s Apps. Lark, Weixin and QQ identities belong to one App, so their blocks cover only the Apps the contact used.',
  'team.externalContacts.roles': 'Roles: {roles}',
  'team.externalContacts.noRoles': 'No role',
  'team.externalContacts.canSpeak': 'Can reach',
  'team.externalContacts.cannotSpeak': 'Can’t reach',
  'team.externalContacts.block': 'Block',
  'team.externalContacts.unblock': 'Unblock',
  'team.externalContacts.blockTitle': 'Block {name} on {bot}?',
  'team.externalContacts.blockBody.crossApp':
    'They can no longer reach {bot} on any of this Bot’s {platform} Apps.',
  'team.externalContacts.blockBody.app':
    'They can no longer reach {bot}. {platform} identities belong to one App, so the block covers only the Apps they used.',
  'team.externalContacts.legacy': 'App block',
  'team.externalContacts.legacyHint':
    'This person still has an older block on one App. To let them reach the Bot again, also remove it in the Bot’s IM roles and pairing → Blocked.',
  'team.externalContacts.legacyListHint':
    'Contacts tagged App block still have an older block on one App. To let them reach the Bot again, also remove it in the Bot’s IM roles and pairing → Blocked.',
  'team.externalContacts.access': 'Bots they can reach',
  'team.externalContacts.noAccess': 'Can’t reach any Bot right now.',
  'team.externalContacts.workspace': 'Workspace {id}',
  'team.externalContacts.error.permission':
    'You don’t have permission to manage external contacts on this Bot.',
  'team.externalContacts.error.owner': 'The Owner can’t be blocked.',
  'team.externalContacts.error.notFound':
    'This contact is no longer listed. Refresh and try again.',
} satisfies Record<keyof typeof zh, string>;

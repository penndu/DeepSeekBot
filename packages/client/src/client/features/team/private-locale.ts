export const zh = {
  'team.private.title': '私有内容',
  'team.private.open': '查看私有内容',
  'team.private.listTitle': '{name}的私有内容',
  'team.private.listBody': '打开任何一项都会留下查看记录，成员也知道可能有人查看。',
  'team.private.loading': '正在加载…',
  'team.private.none': '没有可查看的私有内容。',
  'team.private.view': '查看',
  'team.private.viewNamed': '查看{name}',
  'team.private.confirmTitle': '查看「{name}」？',
  'team.private.confirmBody': '这次查看{name}的私有内容会连同你的名字和时间一起记录。',
  'team.private.reason': '原因（可选）',
  'team.private.recorded': '这次查看已写入查看记录。',
  'team.private.noMessages': '没有消息。',
  'team.private.earlier': '显示更早的消息',
  'team.private.kindOwners': '{kind} · {owners}',
  'team.private.kind.bot': '私有 Bot',
  'team.private.kind.channel': '私有频道',
  'team.private.kind.dm': '私信',
  'team.private.kind.bot-dm': 'Bot 之间的私信',
  'team.private.memberNotice': '这台 Host 的授权管理员可以查看私有内容，每次查看都会被记录。',
  'team.private.audited': '这次操作会留下查看记录',
  'team.private.confirmOwnerNotified':
    '这次查看会连同你的名字和时间写入查看记录，内容的 Owner 会收到通知。',
  'team.private.memory': '记忆',
  'team.private.messages': '消息',
  'team.workbench.audited.tag': '有查看记录',
  'team.workbench.audited.summary': '打开会留下查看记录',
  'team.workbench.audited.botBody':
    '这是其他成员的私有 Bot。它的资料、记忆和消息不会直接显示，打开后只读查看。',
  'team.workbench.audited.channelBody':
    '你不在这个私有频道里。它的消息不会直接显示，打开后只读查看。',
} as const;

export const en = {
  'team.private.title': 'Private content',
  'team.private.open': 'View private content',
  'team.private.listTitle': 'Private content of {name}',
  'team.private.listBody':
    'Opening any item adds it to the view log, and members are told this can happen.',
  'team.private.loading': 'Loading…',
  'team.private.none': 'Nothing private to view.',
  'team.private.view': 'View',
  'team.private.viewNamed': 'View {name}',
  'team.private.confirmTitle': 'View “{name}”?',
  'team.private.confirmBody':
    'This view of {name}’s private content will be recorded with your name and time.',
  'team.private.reason': 'Reason (optional)',
  'team.private.recorded': 'This view is in the view log.',
  'team.private.noMessages': 'No messages.',
  'team.private.earlier': 'Show earlier messages',
  'team.private.kindOwners': '{kind} · {owners}',
  'team.private.kind.bot': 'Private Bot',
  'team.private.kind.channel': 'Private channel',
  'team.private.kind.dm': 'Direct message',
  'team.private.kind.bot-dm': 'Bot-to-Bot DM',
  'team.private.memberNotice':
    'Authorised administrators of this Host can view private content. Each view is recorded.',
  'team.private.audited': 'This is added to the view log',
  'team.private.confirmOwnerNotified':
    'This view is logged with your name and the time, and its Owner is notified.',
  'team.private.memory': 'Memory',
  'team.private.messages': 'Messages',
  'team.workbench.audited.tag': 'Logged',
  'team.workbench.audited.summary': 'Opening it is logged',
  'team.workbench.audited.botBody':
    'This is another member’s private Bot. Its profile, memory and messages stay hidden until you open a read-only view.',
  'team.workbench.audited.channelBody':
    'You are not in this private channel. Its messages stay hidden until you open a read-only view.',
} satisfies Record<keyof typeof zh, string>;

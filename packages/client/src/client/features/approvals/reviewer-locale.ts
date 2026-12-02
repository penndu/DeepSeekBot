export const zh = {
  'autoApproval.reviewerModel.title': '审批模型',
  'autoApproval.reviewerModel.description': '替你回答工具审批的模型，默认跟随每个 Bot。',
  'autoApproval.reviewerModel.followBot': '跟随每个 Bot',
  'autoApproval.reviewerModel.missing': '{model}（不可用）',
  'autoApproval.reviewerModel.unavailable':
    '这个模型现在不可用，所有审批都会改发卡片给你，不会换用别的模型。',
  'autoApproval.reviewerModel.bot.description': '替这个 Bot 回答工具审批的模型。',
  'autoApproval.reviewerModel.bot.follow': '跟随 Host（{model}）',
  'autoApproval.reviewerModel.bot.followEach': '每个 Bot 自己的模型',
  'autoApproval.reviewerModel.bot.followUnavailable': '不可用',
  'autoApproval.reviewerModel.bot.own': '使用这个 Bot 自己的模型',
  'autoApproval.reviewerModel.bot.ownName': '这个 Bot 自己的模型',
  'autoApproval.reviewerModel.bot.source.host': '现在用 {model}，跟随 Host。',
  'autoApproval.reviewerModel.bot.source.own': '现在用 {model}，这个 Bot 自己的模型。',
  'autoApproval.reviewerModel.bot.source.picked': '现在用 {model}，单独指定。',
  'autoApproval.reviewerModel.bot.source.fallback':
    '选的模型现在不可用，先用 Host 的设置：{model}。',
  'autoApproval.reviewerModel.bot.source.unavailable':
    '审批模型现在不可用，所有审批都会发卡片给你。',
  'autoApproval.reviewerModel.readFailed': '读取审批模型失败。',
  'autoApproval.reviewerModel.saving': '保存中…',
  'autoApproval.reviewerModel.saveFailed': '保存失败，再试一次。',
  'autoApproval.reviewerModel.refused.permission': '你没有管理审批模型的权限，找 Owner 开启。',
  'autoApproval.reviewerModel.refused.models': '你没有使用模型的权限，找 Owner 开启。',
  'autoApproval.reviewerModel.refused.model': '你不能用这个模型，换一个。',
  'autoApproval.reviewerModel.refused.botModel': '你或这个 Bot 的 Owner 不能用这个模型，换一个。',
  'autoApproval.reviewerModel.refused.bot': '找不到这个 Bot，或者你已经不能管理它。',
} as const;

export const en = {
  'autoApproval.reviewerModel.title': 'Reviewer model',
  'autoApproval.reviewerModel.description':
    "Answers tool approvals for you. Follows each Bot's model by default.",
  'autoApproval.reviewerModel.followBot': 'Follow each Bot',
  'autoApproval.reviewerModel.missing': '{model} (unavailable)',
  'autoApproval.reviewerModel.unavailable':
    'This model is unavailable now, so every approval goes to you as a card. No other model is used instead.',
  'autoApproval.reviewerModel.bot.description': "Answers this Bot's tool approvals.",
  'autoApproval.reviewerModel.bot.follow': 'Follow Host ({model})',
  'autoApproval.reviewerModel.bot.followEach': "each Bot's own model",
  'autoApproval.reviewerModel.bot.followUnavailable': 'unavailable',
  'autoApproval.reviewerModel.bot.own': "Use this Bot's own model",
  'autoApproval.reviewerModel.bot.ownName': "this Bot's own model",
  'autoApproval.reviewerModel.bot.source.host': 'Now {model}, following the Host.',
  'autoApproval.reviewerModel.bot.source.own': "Now {model}, this Bot's own model.",
  'autoApproval.reviewerModel.bot.source.picked': 'Now {model}, set for this Bot.',
  'autoApproval.reviewerModel.bot.source.fallback':
    'Your choice is unavailable now, so the Host setting is used: {model}.',
  'autoApproval.reviewerModel.bot.source.unavailable':
    'The reviewer model is unavailable now, so every approval goes to you as a card.',
  'autoApproval.reviewerModel.readFailed': 'Could not read the reviewer model.',
  'autoApproval.reviewerModel.saving': 'Saving…',
  'autoApproval.reviewerModel.saveFailed': 'Could not save. Try again.',
  'autoApproval.reviewerModel.refused.permission':
    "You can't manage reviewer models. Ask the Owner to turn this on.",
  'autoApproval.reviewerModel.refused.models':
    "You can't use configured models. Ask the Owner to turn this on.",
  'autoApproval.reviewerModel.refused.model': "You can't use this model. Choose another.",
  'autoApproval.reviewerModel.refused.botModel':
    "You or this Bot's Owner can't use this model. Choose another.",
  'autoApproval.reviewerModel.refused.bot':
    "This Bot can't be found, or you can no longer manage it.",
} satisfies Record<keyof typeof zh, string>;

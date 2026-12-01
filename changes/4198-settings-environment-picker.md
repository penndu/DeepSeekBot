---
section: Changed
---

## en

- In Settings, the environment picker now heads the Host group in the sidebar and stays in view while the sidebar scrolls, even when only one Host is paired; its last option, **Connect to another computer**, opens the join flow. Switching Host keeps the page you were on when the other Host has it, Settings opened from the Environment panel lands on the matching page instead of always on Models, and a page that belongs to this Host (for example from the usage-statistics notice) switches back to this Host, asking first if the remote Host has unsaved changes. The caption beside each page title shows a chip with the Host it saves to, and a remote Host's page shows **Reconnect**, with progress while reconnecting, while that Host is offline ([#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)).

## zh

- 设置里的环境选择器移到侧栏 Host 分组的顶部，侧栏滚动时始终可见，只有一台 Host 时也显示；最后一项「连接其他电脑」直接进入连接流程。切换 Host 时，如果另一台也有当前页面，就停在同一页；从环境面板打开设置会落到对应的页面，不再总是「模型」；打开属于本机的页面（例如从使用统计提示进入）会切回本机，远程 Host 有未保存的修改时先询问。每个页面标题旁用带 Host 符号的标签显示保存到哪台 Host；远程 Host 离线时，它的页面上会出现「重新连接」，重连期间显示进度（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

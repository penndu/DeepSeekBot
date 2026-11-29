---
section: Changed
---

## en

- In Team mode, Settings shows a member the pages their role allows, on this Host and on a remote Team Host alike. Pages they can read but not change appear read-only, naming the permission they need. Members with **Manage default model…** (`models.configure`) can now change Bot runtime settings (default Loadout, Loadout templates and context compaction) and the approval reviewer model, and members with **Team settings** (`team.settings`) can read and change external platform defaults; both also work from `deepseekbot` with `--as`. Shared Host preferences such as language, motion and the Bot icon stay with the Owner ([#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)).

## zh

- Team 模式下，设置只给成员显示其角色允许的页面，本机和远程 Team Host 都一样；能看不能改的页面以只读显示，并写明需要的权限。拥有「管理默认模型…」（`models.configure`）的成员现在可以修改 Bot 运行设置（默认配装、配装模板和上下文压缩）和审批员模型，拥有「团队设置」（`team.settings`）的成员可以查看和修改外部平台默认行为；用 `deepseekbot --as` 也一样。语言、动效和 Bot 图标等共享的 Host 偏好仍由 Owner 管理（[#4198](https://github.com/BotHarness/DeepSeekBot/issues/4198)）。

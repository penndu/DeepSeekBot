# 把 DeepSeekBot 发布到 npm

这是把 DeepSeekBot 发布到 npm 的操作路径，源自 #866、[#823](https://github.com/BotHarness/BotHarness/issues/823)
的打包安装验收和 [#824](https://github.com/BotHarness/BotHarness/issues/824) 的真实 Lark 引导；它不部署网站。

## 发布的包

每次发布按以下顺序发布预编译包：

1. `@botharness/im-provider`，保留独立 Provider 版本（例如 `4.32.0-botharness.21`）；
2. `@botharness/core@<version>`；
3. `@botharness/ui@<version>`；
4. `@botharness/browser@<version>`；
5. `@botharness/computer@<version>`；
6. `@botharness/cloudflared-<平台>-<架构>@<version>`：每个平台一个可选包（`darwin-arm64`、
   `darwin-x64`、`linux-arm64`、`linux-x64`、`win32-x64`），装着 Connect 用的固定版本
   `cloudflared`（ADR-0241），沿用 esbuild 的做法；
7. `deepseekbot@<version>`，通过精确依赖组合一个产品 Bundle，并把 `cloudflared` 包列为精确的
   `optionalDependencies`，npm 只会装与本机匹配的那一个。

`prepare` 会把 `packages/core/src/devices/cloudflared.json` 固定的 `cloudflared` 发布下载到
`<output>/cloudflared-assets/`（或复用 `--cloudflared-assets <dir>`），SHA-256 不符就拒绝，
再把二进制放到每个包的 `bin/cloudflared`；二进制从不提交到仓库。
`node scripts/cloudflared-packages.mjs list` 不下载，只列出包、资产和哈希。这些包使用
Apache-2.0，并附带 cloudflared 的 `LICENSE`。

Computer 与 Browser 随发布流程打包并默认纳入 `deepseekbot`（ADR-0160）。维持已验收 Provider 的固定源码；上游 PR
合并不代表替换版本已经资格验证。DSH 开发目标为 `0.2.1-rc.3`；全新 Profile 发布矩阵保留 `0.2.0-rc.2`、`0.2.1-rc.2` 并加入 rc.3（声明范围 `>=0.2.0-0`）。源码升级不等于已发布包通过资格验证。桌面缩放保留可复现的主题构建输入，按协议和内容完整性检查，不再按运行时版本号拒绝；原生交互仍须单独验证。

源码包保留 private／0.0.0；已有打包器在独立暂存目录产生公开 manifest 和预编译入口，
保留 MIT、Provider attribution 和 `PROVENANCE.json`，不打包账号、凭据、Binding 或 Grant。

## 发布一个版本

当前已验证的正式包记录于 `scripts/install-release.json`，具体命令见[安装指南](https://tobs.app/docs/installation/)。发布由在 main 上推送 SemVer tag 触发；分支、PR 和手动
dispatch 都不会发布。

1. 在双语 Release Ledger 中把 `Unreleased` 归档到新版本（[发布规则](agents/changelog.md)），
   并合并该 PR。
2. 给 main 上已合并的提交打 tag 并推送，例如 `git tag v1.0.2 <main-sha> && git push origin v1.0.2`。
   正式版本发布到 npm dist-tag `latest`；带 `-alpha`、`-beta` 或 `-rc` 的版本发布到 `next`。
3. **npm release** workflow 检查 tag 位于 main，运行 lint、类型检查、测试和构建，下载固定的
   Provider 源码，打出四个 tarball，并在无 token 下 dry-run。run summary 显示
   `release-plan.json` 及其 SHA-256。
4. 发布 job 等待 GitHub Environment `npm-release` 审批。指定审批人在 run 页面点
   **Review deployments → Approve**，这就是 Human 发布批准。
5. 发布 job 校验同一组产物和 plan 摘要，然后按顺序发布 Provider、Core、Client 和产品包，
   每个包最多等 40 分钟，直到 npm 显示完全一致的完整性。正式版本发布后，把 Core、Client
   和产品包的 `next` 移到同一版本。

tag 固定了源码，发布期间 main 上的合并不会影响发布。tag 就是发布记录；只有在发布 job
从未开始时，才删除并重建 tag。

## 本地发布（GitHub Actions 停用期间）

2026-11-29 起 GitHub 组织没有 Actions，发布 workflow 跑不了。1.8.0 在 BEAR-PC 的 WSL 里发布，
也就是打包和验收产物的那份 checkout。这条路径没有 npm provenance；GitHub Release 说明里要写明，
并附上下面的 registry 完整性核对结果。有了支持 OIDC 的 CI 后恢复 Trusted Publishing：直接用令牌
发包到 2027 年 1 月就停止了。

**令牌。** 运行 `scripts/npm-release-token-wizard.sh`（需要有人在浏览器上操作）。它带你在
`botharness` 账号下建一个细粒度 npm 令牌：对整个 `@botharness` scope 和 `deepseekbot` 有
Read and write、绕过两步验证、选 npm 允许的最长期限（写入令牌最长 90 天）。令牌和到期日保存为
`~/.config/botharness/npm-release.env` 里的 `NPM_TOKEN` 和 `NPM_TOKEN_EXPIRES`（目录 700，文件
600），并核对登录身份和令牌的写入范围。到期前重新运行一次。

**发布。** 发布负责人批准后，在冻结提交的 checkout 里运行：

```sh
node scripts/npm-prerelease.mjs verify --artifacts <已验收产物> \
  --version <v> --source-sha <sha> --plan-sha256 <plan>
( NPM_TOKEN="$(. ~/.config/botharness/npm-release.env && printf %s "$NPM_TOKEN")" \
  node scripts/npm-prerelease.mjs publish --artifacts <已验收产物> \
  --version <v> --source-sha <sha> --plan-sha256 <plan> --confirm "publish <v> to latest" )
```

先看 `NPM_TOKEN_EXPIRES`，离到期不足 14 天就先换令牌。令牌只在这个子 shell 里读取，不要 export，
也不要打印。脚本不读任何 `.npmrc`，发布顺序和跳过规则与 workflow 相同。

**发布后。** 逐个用 `npm view <包>@<v> dist.integrity` 对比已验收 tarball 的 SHA-512，然后给冻结
提交打 tag，开 PR 运行 `pnpm install:sync`（同时在 `scripts/published-product-provider.json`
记录已发布的 Provider），从 npm 装进全新 Profile 验收，最后建 GitHub Release。

## 一次性设置

- **Environment**：在仓库 **Settings → Environments** 新建 `npm-release`，把发布负责人设为
  required reviewers，并把部署限制为匹配 `v*` 的 tag。
- **Trusted Publishing**：在 npmjs.com 分别打开 `@botharness/im-provider`、`@botharness/core`、
  `@botharness/ui`、每个 `@botharness/cloudflared-*` 包和 `deepseekbot`，进入 **Settings → Trusted Publisher**，选择 GitHub Actions，
  填写组织 `BotHarness`、仓库 `BotHarness`、workflow `npm-release.yml`、environment
  `npm-release`。之后 npm 接受该 workflow 的 OIDC 身份并附加来源证明（provenance），不再存储
  发布 token。
- **`NPM_TOKEN`（可选）**：npm 的 OIDC 登录只覆盖 `npm publish`。若希望正式版本发布后自动移动
  `next`，保留一个有 dist-tag 权限的 `NPM_TOKEN` secret；没有它时，job 会打印需要手动执行的
  `npm dist-tag add` 命令。在尚未配置 Trusted Publishing 时，有 token 也能照常发布。

token 只保存在 GitHub secret 设置中，绝不写进源码、产物、命令、日志或 issue 评论。

## PR dry run

修改发布代码的 PR 会运行 **npm prerelease preparation**，使用唯一版本
`0.1.0-alpha.1-preview.<PR>.<run>`，构建并 dry-run 整组包、上传产物供审阅，不能发布。

本地预演（先安装 lockfile 依赖并构建）：

```sh
node scripts/npm-prerelease.mjs prepare --version 1.0.2 \
  --provider-source /path/to/qualified-provider --output /path/to/fresh-artifacts
node scripts/npm-prerelease.mjs verify --artifacts /path/to/fresh-artifacts
```

使用新的输出目录。Provider 需以禁用脚本的方式安装 lockfile 依赖；暂存会重建托管的 Host／Client 入口。

## 准备阶段提示工作区不干净时

准备结果的 `release-plan.json` 会记录 `sourceDirty`、`sourceChangeCount`，以及最多 50 条 Git 状态与变更路径；日志使用固定代码 `release-source-dirty` 输出同一份有界诊断。发布 workflow 和 publisher 复用此检查，拒绝时列出修改、删除、重命名和未跟踪文件，超过上限的条目显示省略数量。路径相对于仓库，不包含文件内容。

在原工作区运行 `git status --short --untracked-files=all`，逐项核对对应变更。自动生成文件可能是原因，但文件名本身不能证明它可以丢弃。保留未知改动；检查不会执行 reset、clean、暂存或恢复文件。按正常流程修正和审核源码，再生成新的准备结果；不要修改已审核的 plan，也不要重建已开始发布的不可变版本来绕过拒绝。

旧的干净 plan 仍可使用。旧的脏 plan 若未记录路径，仍会拒绝并提示检查原工作区；无法重建当时未记录的历史文件清单。

## 发布中断

npm 多包发布不是原子的。首次发布前检查全部已有版本及直接运行依赖。已有版本只有在完整性与
准备好的 tarball 完全一致时，才会在 dry run 和发布中跳过；同版本不同字节会停止整轮。要完成
中断的发布，重跑同一个 workflow run 里失败的发布 job：它复用同一组产物，已发布的包会被跳过，
其余照常发布。不要为中断的发布重新打 tag：同一版本重新构建可能字节不同，而 npm 永远不允许
覆盖版本。如果某个版本无法使用，改发下一个 patch 版本。

产品包最后发布，避免内部依赖失败却已公开产品。宣布前在 npm 上核对每个版本、完整性和 dist-tag。

回退代码使用之前验收的产品组合和获准的 Profile 备份流程；不能撤销外部已发送消息，也不能
通过包回退降级 canonical database generation。修复安装不删除凭据／历史。启用产品前移除
冲突的 standalone Provider／Core／Client Bundle，切换产物前停掉精确归属的 Host。

参考：[DSH Bundle 发布](https://deepseek-harness.github.io/deepseek-harness/develop/basic/publish)、
[npm publish](https://docs.npmjs.com/cli/v11/commands/npm-publish/)、
[BotUI release 参考](https://github.com/BotHarness/BotUI/blob/dee41211aca0da71fe60206b5099283361fdb75a/scripts/release.mjs)、
[产品验收](product-im-installation.md)。

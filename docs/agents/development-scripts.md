# Development scripts

Source-file comments were removed under [#449](https://github.com/BotHarness/BotHarness/issues/449). These are the operational instructions that should remain readable without opening implementation files. Use the pinned toolchain in [AGENTS.md](../../AGENTS.md); secrets stay machine-local.

Vitest runs test files in parallel workers, one isolated worker per file; Git-backed fixtures each use their own temporary repository. Run `pnpm test` and `pnpm docs:build` sequentially; Vitest cannot coordinate a separately launched docs build.

## Group evaluation completion

`scripts/e2e-group-busy-review.mjs` v3 ends an episode early only after an output or exposed
revocation, completed interventions, settled responsibility, and 12 seconds of idle, stable
usage. `scripts/e2e-group-responsibility.mjs` reads the isolated loopback Profile's existing
database without writing: the acting Bot's original Admission and every episode Bot's
observed or snoozed Admission must be resolved or ignored. Unopened silent peer copies do
not owe work. Use fresh Bots per episode; the reader deliberately includes their work across
Channels, including prelude and DM work. Missing source facts or read errors fail collection
instead of implying an empty Inbox. The retained pending list is bounded to 100 entries;
the count and completion decision include all entries.

Keep the 240-second logical outcome cutoff separate from actual stop and final usage
settlement. A reply before cutoff can be correct while accounting remains censored because
the original request is still snoozed. Conversely, resolved Admissions do not prove semantic
completion: the reviewer must read the full Session, Tools and conversations. Preserve older
frozen cohorts and report any unobserved future cost; never silently replace their protocol
or treat a preparation reply as the final task outcome.

## CI test plan

The `verify` workflow runs lint, format, workspace typecheck (including mobile) and repository build on every pull request. `scripts/ci-plan.mjs` selects tests, the docs site build, and mobile verification independently:

- **Full**: pushes to `main`, the nightly schedule, manual dispatch, the `ci:full` label, and any pull request that changes a full-run input below. The planner splits the suite into four shards balanced by recorded duration. In CI (`CI` set), the default Vitest project uses 4 workers on each 4-vCPU runner. The plan job and the test shards run on `ubuntu-24.04-arm`, where the same shards finished about 20–30% faster than on `ubuntu-latest`. Jobs whose baselines or toolchains assume x64 (static checks, e2e smoke, timeline budget, UI visual checks, mobile) stay on `ubuntu-latest`. Vitest's default ran about 2 test files at a time there because many tests wait on git and the file system. Local runs keep Vitest's default.
- **Affected**: every other pull request uses Vitest related-test selection on its changed files, plus every test-area file that names a changed path as a string (for example a fixture, migration, workflow or script read with `fs` or run as a subprocess) and the import closure of such a named script.
- **None**: a pull request whose changed paths cannot reach any test, such as screenshots, change fragments and prose.

The `mobile-export` job runs Expo Doctor and both iOS/Android bundle exports only for mobile app, config, resource or native-module changes, transitive shared imports, or full-run configuration inputs. The existing Babel parser reads JavaScript/TypeScript imports, re-exports and literal `require` calls; the planner follows relative paths and platform variants from mobile source and config; workspace package imports conservatively include the package. Mobile tests, store copy and prose alone do not trigger bundle exports. The workspace typecheck and related tests still cover them. Unknown paths, incomplete diffs, removed/renamed shared code, or imports that cannot be traced safely retain mobile verification. Main pushes, nightly/manual/release verification and `ci:full` also retain it. The plan summary explains each mobile decision. Both platforms stay in one Expo invocation because their work already overlaps. Bundle exports do not replace native compilation or device QA.

The `perf-budget` job launches an isolated Host, seeds a 600-message Group and runs `scripts/perf-idle-timeline.mjs` against [`scripts/perf-budgets/timeline.json`](../../scripts/perf-budgets/timeline.json). It runs when a pull request changes Client source (`packages/client/src/`), the performance scripts or budgets, or the workflow, and on every full run. Structure budgets (mounted messages, DOM nodes, heap, scroll jumps, blank gaps, page errors) fail the job; timing budgets only warn, because shared runners are noisy. The run makes no model calls; a placeholder `DEEPSEEK_API_KEY` only lets the Client open Bot mode. The summary, the budget result and a page screenshot on failure are uploaded as the `timeline-perf` artifact. See [performance observation and verification](ax-performance.md).

The `ui-visual` job builds the component gallery ([`scripts/ui-visual/gallery.tsx`](../../scripts/ui-visual/gallery.tsx)): the `ds/` nav, settings rows and controls in every style (A, B, C) × light/dark × en/zh, without DSH or a Host. [`scripts/check-ui-visual.mjs`](../../scripts/check-ui-visual.mjs) then fails on: nav labels and the group heading off one label column, rows not at the `--tobs-style-row-nav` height or icon slots not at `--tobs-style-icon-slot` (0.5px tolerance); any axe-core WCAG 2.1 A/AA violation, contrast included; a control Tab cannot reach or that shows no focus ring; and clipped text or horizontal page scroll at the compact width (599px) or at 200% zoom. It runs when Client source, the gallery, the checker or the StyleX plugin changes, and on every full run. Run it locally with `node scripts/check-ui-visual.mjs --screenshots <dir>`; CI uploads the screenshots as the `ui-visual` artifact. New `ds/` primitives join the gallery as they land (#4295).

The same job compares each gallery case pixel by pixel with its baseline screenshot. Baselines are CI renders published to R2 and listed in [`scripts/ui-visual/baselines.json`](../../scripts/ui-visual/baselines.json); images never go into Git. More than 0.02% changed pixels, a size change or a case with no baseline fails the job, and the `ui-visual` artifact carries the new `case-*.png` and a `diff-*.png` per changed case. When the change is intended, review those images, then adopt them from the PR's verify run with `node scripts/ui-visual-baseline.mjs --run <run id>` and commit the updated `baselines.json` to the PR: the manifest diff is the approval. Adopt only CI renders; local screenshots differ from the runner's fonts.

The optional `mobile-native-ios` job runs only when a manual `verify.yml` dispatch sets `ios_hardware_send_tests=true`; its default is false, including pull requests, main, schedules and release verification. It uses the standard `xcode-27` runner with read-only repository access and no account, signing or release credentials. CNG enables only the local HardwareSend test specification. The independent Pods test-host scheme first proves ordinary command delivery, then exercises the two composition/focus regressions without building the Tobs app. The aggregate requires this job only when selected. Artifacts retain only synthetic test logs/results and scheme/simulator metadata for seven days; they do not include DerivedData, Pods, app profiles or real user data. See [HardwareSend](../../apps/mobile/modules/hardware-send/README.md#ios-composition-regression-target) for the test boundary and remaining device checks.

For affected tests, `scripts/ci-affected.mjs` asks the pinned Vitest dependency graph for the exact test files once. Zero files finish successfully; fewer than 60 run on that same planning runner. The planner installs the frozen dependencies once for both Babel and Vitest. Selections of 60 or more files run in four deterministic, disjoint shards on separate runners. Full runs use the same shard runner over every test file. Both modes balance shards by the per-file durations in `scripts/ci-test-durations.json`; files not listed there count as 0.2 s. Shards execute exact Vitest test specifications, reject missing files, and fail on incomplete runs or test errors. The docs-site test is its own Vitest project (`docs-site`) and runs only in its separate job. The threshold limits duplicated checkout/install overhead on small PRs.

Refresh the durations when shard times drift apart: download the `test (shard N)` logs of a recent full run and run `node scripts/ci-test-durations.mjs "<run id and date>" <log>...`.

The ruleset requires the `required` aggregate check from `verify`. On `merge_group` with activity `checks_requested`, Verify checks out the queue head and applies the same path-based plan to the diff from the queue base SHA to the queue head SHA. The PR's `ci:full` label applies to the PR run. The queue event has no PR labels. PR body, regression proof, provenance, visual evidence and human merge policy checks run in their PR workflows.

The aggregate accepts planned skips and requires every selected job to succeed. Failures and cancellations block the check. Every job uses the frozen workspace lockfile and pinned toolchain when installing dependencies.

The docs site build test (`apps/docs/test/changelog-public-surfaces.test.ts`) runs in its own job: on full runs, when a changed path is a docs site input below, when it is imported by `apps/docs/astro.config.ts`, `scripts/sync-docs.mjs` or `scripts/sync-slides.mjs`, or when the test names it.

A path that no rule classifies falls back to a full run. A removed or renamed code file selects every code file that still names its old path, through a relative import, a root-relative path string, a workspace package's `./*` subpath export or the docs `@/` alias; typecheck and build still compile every importer. If a JSON or YAML file still names the old path, the run falls back to full. `pnpm lint` runs `node scripts/ci-plan.mjs --check`, which fails when a tracked file matches no rule, a rule matches no tracked file, a test file is outside the Vitest include, the workflow's aggregate job does not depend on every job or loses the required check name, the workflow filters paths, or this table is stale. Regenerate the table with `node scripts/ci-plan.mjs --write`.

Run `node scripts/ci-plan.mjs --base origin/main` to print the plan and the exact commands for your branch, committed and uncommitted changes included.

<!-- BEGIN generated by scripts/ci-plan.mjs -->

| Path                                                                                                                                                      | Pull request runs   | Docs site | Why                                                                                                |
| --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | --------- | -------------------------------------------------------------------------------------------------- |
| `docs/research/patches/dsh-desktop-window-capture.patch`                                                                                                  | Full suite          | Yes       | Executable Desktop source patch read by the native capture regression tests                        |
| `deploy/**`                                                                                                                                               | Full suite          | Yes       | Deployment code and conformance tests                                                              |
| `packages/client/vendor/dsh-ui-theme-022-rc2/**`                                                                                                          | Full suite          | Yes       | Pinned official Desktop theme input and its runtime adapters                                       |
| `package.json`                                                                                                                                            | Full suite          | Yes       | Workspace manifest                                                                                 |
| `*/*/package.json`                                                                                                                                        | Full suite          | Yes       | Package manifests                                                                                  |
| `pnpm-lock.yaml`                                                                                                                                          | Full suite          | Yes       | Lockfile                                                                                           |
| `pnpm-workspace.yaml`                                                                                                                                     | Full suite          | Yes       | Workspace layout and catalog                                                                       |
| `patches/**`                                                                                                                                              | Full suite          | Yes       | Dependency patches                                                                                 |
| `.node-version`                                                                                                                                           | Full suite          | Yes       | Node version                                                                                       |
| `vitest.config.ts`                                                                                                                                        | Full suite          | Yes       | Test runner config                                                                                 |
| `apps/mobile/vitest.config.mts`                                                                                                                           | Full suite          | Yes       | Mobile test runner config                                                                          |
| `tsconfig.json`                                                                                                                                           | Full suite          | Yes       | Root TypeScript config                                                                             |
| `*/*/tsconfig.json`                                                                                                                                       | Full suite          | Yes       | Package TypeScript configs                                                                         |
| `tsdown*.config.ts`                                                                                                                                       | Full suite          | Yes       | Bundle configs                                                                                     |
| `scripts/stylex-plugin.mjs`                                                                                                                               | Full suite          | Yes       | StyleX transform used by every test                                                                |
| `scripts/genui-runtime-assets.mjs`                                                                                                                        | Full suite          | Yes       | Pinned GenUI browser runtime build                                                                 |
| `packages/core/src/channels/genui-*.ts`                                                                                                                   | Full suite          | Yes       | GenUI runtime sources are bundled into the preview runtime and the generated mobile runtime module |
| `.github/workflows/verify.yml`                                                                                                                            | Full suite          | Yes       | The verify workflow itself                                                                         |
| `.github/workflows/npm-release.yml`                                                                                                                       | Full suite          | Yes       | Release verification and package gates                                                             |
| `scripts/published-product-provider.json`                                                                                                                 | Full suite          | Yes       | Published Provider reuse qualification                                                             |
| `scripts/ci-plan.mjs`                                                                                                                                     | Full suite          | Yes       | This test plan and the Human merge guardrail paths                                                 |
| `scripts/ci-plan-index.mjs`                                                                                                                               | Full suite          | Yes       | Path and import tracing behind the test plan                                                       |
| `scripts/ci-affected.mjs`                                                                                                                                 | Full suite          | Yes       | Affected test selection and execution                                                              |
| `packages/core/src/{database/owner,database/schema*,attachments/legacy-migration}.ts`                                                                     | Related tests       | Yes       | Host SQLite and attachment migrations                                                              |
| `packages/host-client/src/local-store.ts`                                                                                                                 | Related tests       |           | Installed-client SQLite migrations                                                                 |
| `packages/core/src/{credentials/**,bridge/secret-route.ts,models/credential-*.ts,team-policy/permissions.ts}`                                             | Related tests       | Yes       | Host credential storage, private execution and permissions                                         |
| `packages/core/src/devices/{account-relationship*,connect-account,pairing,relationship-admission,relationship-enroll*,rpc-policy}.ts`                     | Related tests       | Yes       | Host device enrollment and account authorization                                                   |
| `packages/core/src/features/environments/connect-account*.ts`                                                                                             | Related tests       | Yes       | Host Connect account lifecycle and authorization                                                   |
| `packages/*/src/{auth,password-auth,email-code}.ts`                                                                                                       | Related tests       |           | Service authentication and email-code sign-in                                                      |
| `packages/core/src/messaging/permissions/*.ts`                                                                                                            | Related tests       | Yes       | Host Messaging authorization                                                                       |
| `packages/core/src/features/{team,humans,personabots}/{methods,rpc,onboarding-methods,roster-methods}.ts`                                                 | Related tests       | Yes       | Team, Human identity and PersonaBot bridge permissions and protocol                                |
| `packages/core/src/features/{appearance,channel-files,channels,diagnostics,profile-storage,release}/{methods,rpc,management-methods,send-methods}.ts`     | Related tests       | Yes       | Channel and settings bridge authorization                                                          |
| `packages/core/src/features/{humans,marketplace,memory,prompts,sessions,takeover,tob,usage,workspaces}/{methods,rpc}.ts`                                  | Related tests       | Yes       | Other extracted Host bridge authorization                                                          |
| `packages/host-protocol/src/**`                                                                                                                           | Related tests       |           | Connect pairing and wire protocol                                                                  |
| `packages/core/src/{**/*-contract.ts,live-activity/contract.ts,bridge/methods.ts,bridge/rpc.ts}`                                                          | Related tests       | Yes       | Host bridge methods and contract sources                                                           |
| `packages/core/src/features/{appearance,channel-files,channels,diagnostics,profile-storage,release}/{methods,rpc,management-methods,send-methods}.ts`     | Related tests       | Yes       | Channel and settings bridge protocol                                                               |
| `packages/core/src/features/{humans,marketplace,memory,prompts,sessions,takeover,tob,usage,workspaces}/{methods,rpc}.ts`                                  | Related tests       | Yes       | Other extracted Host bridge protocol                                                               |
| `packages/computer/src/{local-video-contract,unlock-contract}.ts`                                                                                         | Related tests       |           | Local Computer media and unlock wire contracts                                                     |
| `packages/core/src/**`                                                                                                                                    | Related tests       | Yes       | Core source; the docs site also reads it for reference pages                                       |
| `packages/client/src/client/ds/{README.md,catalogue.json}`                                                                                                | Related tests       |           | Desktop design-system component catalogue                                                          |
| `packages/*/src/**`                                                                                                                                       | Related tests       |           | Package source                                                                                     |
| `packages/core/test/fixtures/profile-backup/**`                                                                                                           | Full suite          | Yes       | Historical backup archives are loaded dynamically by restore and CLI tests                         |
| `packages/core/test/fixtures/memory-images/**`                                                                                                            | Full suite          | Yes       | Binary image fixtures are loaded dynamically by Host, CLI and mobile tests                         |
| `packages/core/test/fixtures/release-upgrade/**`                                                                                                          | Full suite          | Yes       | Historical SQLite upgrade databases are discovered at test time                                    |
| `packages/*/test/**`                                                                                                                                      | Related tests       |           | Package tests and helpers                                                                          |
| `packages/*/lib/**`                                                                                                                                       | Related tests       |           | Committed client bundles read by stylesheet tests                                                  |
| `packages/*/extension/**`                                                                                                                                 | Related tests       |           | Browser extension sources                                                                          |
| `packages/*/profile-extension/**`                                                                                                                         | Related tests       |           | Browser profile extension sources                                                                  |
| `packages/*/assets/**`                                                                                                                                    | Related tests       |           | Package assets                                                                                     |
| `{packages/computer/native/unlock,apps/mobile/modules/computer-unlock}/**`                                                                                | Related tests       |           | Signed Mac and iOS Computer unlock sources                                                         |
| `packages/computer/native/**`                                                                                                                             | Related tests       |           | Local Computer native helpers and protocol fixtures                                                |
| `packages/*/migrations/**`                                                                                                                                | Related tests       |           | D1 migrations read by worker test harnesses                                                        |
| `packages/client/appearance-palette.LICENSE`                                                                                                              | No tests of its own |           | License notice for the scoped upstream palette                                                     |
| `packages/*/scripts/*deploy*`                                                                                                                             | Related tests       |           | Package deployment scripts                                                                         |
| `packages/*/scripts/**`                                                                                                                                   | Related tests       |           | Package scripts                                                                                    |
| `packages/cloudflared/*/package.json`                                                                                                                     | Related tests       |           | Pinned cloudflared platform package scaffolds read by the release packer                           |
| `packages/*/*.yml`                                                                                                                                        | Related tests       |           | Product patches                                                                                    |
| `packages/*/wrangler.jsonc`                                                                                                                               | Related tests       |           | Worker deployment configs                                                                          |
| `packages/*/{README.md,THIRD_PARTY_NOTICES.md,LICENSE,.gitignore}`                                                                                        | No tests of its own |           | Package prose and ignores                                                                          |
| `apps/docs/test/**`                                                                                                                                       | Related tests       | Yes       | Docs tests and fixtures                                                                            |
| `apps/docs/wrangler.jsonc`                                                                                                                                | Related tests       | Yes       | Docs site deployment config                                                                        |
| `apps/docs/**`                                                                                                                                            | Related tests       | Yes       | Docs site                                                                                          |
| `apps/presentations/**`                                                                                                                                   | No tests of its own | Yes       | Slides embedded in the docs site                                                                   |
| `apps/mobile/src/host/{account-pairing,noise-key-agreement*,saved-host*}.ts`                                                                              | Related tests       |           | Mobile device enrollment and saved credentials                                                     |
| `apps/mobile/src/cloud/*-contract.ts`                                                                                                                     | Related tests       |           | Mobile cloud API contracts                                                                         |
| `apps/mobile/{app,src,test,scripts}/**`                                                                                                                   | Related tests       |           | Mobile app source, tests and scripts                                                               |
| `apps/mobile/modules/**/app.plugin.js`                                                                                                                    | Related tests       |           | Local native config plugins                                                                        |
| `apps/mobile/modules/**/ios/**`                                                                                                                           | No tests of its own |           | Apple Expo adapters, compiled and exercised in the reserved Mac native QA batch                    |
| `apps/mobile/modules/**`                                                                                                                                  | No tests of its own |           | Local Expo modules, checked by Android native unit tests                                           |
| `apps/mobile/targets/**`                                                                                                                                  | No tests of its own |           | Apple extension targets, built on a Mac by Expo prebuild                                           |
| `apps/mobile/{eas.json,.eas/workflows/**}`                                                                                                                | Related tests       |           | Mobile store build and submission                                                                  |
| `apps/mobile/{app.json,app.config.js,metro.config.js}`                                                                                                    | Related tests       |           | Mobile app config                                                                                  |
| `apps/mobile/with-*.js`                                                                                                                                   | Related tests       |           | Mobile native config plugins                                                                       |
| `apps/mobile/locales/**`                                                                                                                                  | Related tests       |           | Translated iOS permission prompts                                                                  |
| `apps/mobile/assets/**`                                                                                                                                   | Related tests       |           | Mobile app icons and bundled images                                                                |
| `apps/mobile/.maestro/**`                                                                                                                                 | No tests of its own |           | Maestro flows, run on a Mac simulator                                                              |
| `apps/mobile/store/**`                                                                                                                                    | No tests of its own |           | Store listing answers, entered in the store consoles                                               |
| `apps/mobile/{README.md,AGENTS.md,CLAUDE.md,DESIGN.md,OVERLAYS.md,OVERLAYS.zh.md,.gitignore}`                                                             | No tests of its own |           | Mobile app prose, agent rules and ignores                                                          |
| `scripts/test/**`                                                                                                                                         | Related tests       |           | Script tests                                                                                       |
| `scripts/gate/**`                                                                                                                                         | Related tests       |           | Self-hosted Merge Gate coordinator, client and image                                               |
| `scripts/windows-lock-probe-native/**`                                                                                                                    | Related tests       |           | Windows console observer                                                                           |
| `.github/workflows/readme-status.yml`                                                                                                                     | Related tests       |           | README status collection and publication                                                           |
| `docs/assets/readme/pixel/source/**`                                                                                                                      | Related tests       |           | README renderer source geometry and licenses                                                       |
| `scripts/fixtures/**`                                                                                                                                     | Related tests       |           | Script test fixtures                                                                               |
| `scripts/ui-rule-composition.mjs`                                                                                                                         | Related tests       |           | Desktop UI component and settings composition lint                                                 |
| `scripts/ui-rule-controls.mjs`                                                                                                                            | Related tests       |           | Desktop UI icon and accessibility lint                                                             |
| `scripts/ui-rule-mobile-button-height.mjs`                                                                                                                | Related tests       |           | Mobile Compose button height lint                                                                  |
| `scripts/ui-rule-mobile-capsule.mjs`                                                                                                                      | Related tests       |           | Mobile large-text capsule shape lint                                                               |
| `scripts/ui-rule-mobile-icon-scale.mjs`                                                                                                                   | Related tests       |           | Mobile fixed-slot icon sizing lint                                                                 |
| `scripts/ui-rule-styles.mjs`                                                                                                                              | Related tests       |           | Desktop UI lint and autofix                                                                        |
| `scripts/lint-rules/**`                                                                                                                                   | Related tests       |           | Repository oxlint rules                                                                            |
| `scripts/product-provider/**`                                                                                                                             | Related tests       |           | Product provider scripts                                                                           |
| `scripts/perf-budgets/**`                                                                                                                                 | Related tests       |           | Performance budgets, checked by the timeline budget job                                            |
| `scripts/ui-visual/**`                                                                                                                                    | Related tests       |           | Component gallery, checked by the UI visual job                                                    |
| `verification/**`                                                                                                                                         | Related tests       |           | TLA+ models, checked by scripts/verify-tla.mjs in the static job                                   |
| `scripts/schema-migrations.json`                                                                                                                          | Related tests       |           | Named schema migration ledger                                                                      |
| `scripts/{check-table-owners,replay-schema,table-owner*}.{mjs,json}`                                                                                      | Related tests       |           | Operational Database table ownership lint and inventories                                          |
| `scripts/{dev-secret,workos-secret}.mjs`                                                                                                                  | Related tests       |           | Credential provisioning                                                                            |
| `scripts/{*release*,*publish*,*deploy*,store-*}.{mjs,json,d.mts}`                                                                                         | Related tests       |           | Release, store and deploy scripts and inputs                                                       |
| `scripts/check-needs-human.mjs`                                                                                                                           | Related tests       |           | Human merge guardrail                                                                              |
| `scripts/dev-package-manager.mjs`                                                                                                                         | Related tests       |           | Package manager helper loaded by the Human merge guardrail                                         |
| `scripts/*`                                                                                                                                               | Related tests       |           | Repository scripts                                                                                 |
| `docs/**`                                                                                                                                                 | No tests of its own | Yes       | Documentation synced into the docs site                                                            |
| `{CHANGELOG,CHANGELOG.zh,CONTEXT,CONTEXT.zh}.md`                                                                                                          | No tests of its own | Yes       | Release Ledger and glossary pages                                                                  |
| `.agents/skills/dsh-plugin-dev/**`                                                                                                                        | No tests of its own | Yes       | DSH skill pages on the docs site                                                                   |
| `.agents/**`                                                                                                                                              | No tests of its own |           | Locked agent skills                                                                                |
| `agent/**`                                                                                                                                                | No tests of its own |           | Agent skill mirrors                                                                                |
| `.claude/**`                                                                                                                                              | No tests of its own |           | Claude Code settings and skills                                                                    |
| `.humanlayer/**`                                                                                                                                          | No tests of its own |           | PR description drafts                                                                              |
| `changes/**`                                                                                                                                              | No tests of its own |           | Change fragments, checked by lint                                                                  |
| `.github/pr-screenshots/**`                                                                                                                               | No tests of its own |           | PR evidence images                                                                                 |
| `.github/pr-assets/**`                                                                                                                                    | No tests of its own |           | PR evidence assets                                                                                 |
| `.github/{ISSUE_TEMPLATE,DISCUSSION_TEMPLATE}/**`                                                                                                         | No tests of its own |           | Issue and discussion templates                                                                     |
| `.github/pull_request_template.md`                                                                                                                        | No tests of its own |           | PR template                                                                                        |
| `.coderabbit.yaml`                                                                                                                                        | No tests of its own |           | CodeRabbit review config                                                                           |
| `.github/workflows/pr-needs-human.yml`                                                                                                                    | No tests of its own |           | Human merge guardrail workflow                                                                     |
| `.github/workflows/{*release*,*store*,*deploy*}.yml`                                                                                                      | No tests of its own |           | Release, store and deploy workflows                                                                |
| `.github/workflows/*.yml`                                                                                                                                 | No tests of its own |           | Other repository workflows                                                                         |
| `design/tokens/**`                                                                                                                                        | Related tests       | Yes       | Tobs design tokens used by the client, mobile and docs site                                        |
| `design/tokens.css`                                                                                                                                       | No tests of its own | Yes       | Shared colour aliases bundled by the docs site                                                     |
| `{prototype,dsh_research,design}/**`                                                                                                                      | No tests of its own |           | Prototypes and research notes                                                                      |
| `*.md`                                                                                                                                                    | No tests of its own |           | Root prose                                                                                         |
| `{LICENSE,.lintstagedrc.json,.husky/pre-commit,.gitignore,.easignore,.gitattributes,.oxlintrc.json,.oxfmtrc.json,skills-lock.json,vps.local.example.env}` | No tests of its own |           | Root metadata; lint and format always run                                                          |

<!-- END generated by scripts/ci-plan.mjs -->

### Tracing CI time

`node scripts/ci-trace.mjs` prints a Markdown report of where verify time goes. It reads the last 10 successful verify runs on `main` with `gh` and shows:

- the median and maximum wall time;
- which job finished last;
- each job's median, maximum, queue wait and slack before the run ended;
- the slowest steps of the four longest jobs.

`--logs` also reads the newest run's test shard logs and adds each shard's file count, summed test time, Vitest duration, the window between the first and last file result, parallelism (test time over Vitest duration), Vitest phase shares (tests, import, transform, environment), slowest files and the files that finished last. Options:

- `--runs N` changes how many runs it reads;
- `--branch` and `--event` pick other runs;
- `--run <id>`, repeatable, names runs directly.

Use it before and after a CI change, and put both reports in the PR. A job with large slack is not the bottleneck. When the shards are long, the parallelism and phase shares show whether the time goes to tests, module imports or an unbalanced split.

## Real-model scenarios

Unit tests script the Orchestrator, so they cannot catch a model that stops calling a tool the way a flow needs. `scripts/e2e-llm-scenarios.mjs` runs multi-Bot scenarios against a real model on an isolated Host and asserts on canonical Channel state (mentions, deliveries, replies), never on wording. `node scripts/e2e-llm-scenarios.mjs --list` prints each scenario and the paths it guards.

```bash
pnpm build
node scripts/e2e-llm-scenarios.mjs --launch                       # every scenario
node scripts/e2e-llm-scenarios.mjs --launch --scenario two-workers-report --attempts 3
node scripts/e2e-llm-scenarios.mjs --launch --changed-from origin/main  # only what your branch touches
```

A scenario passes when any of its `--attempts` (default 2) passes; the JSON report under `.humanlayer/llm-e2e/` keeps every attempt and its transcript, so a flaky flow stays visible. The Host needs a model credential (see [AX shared default model](ax-model.md)); in a cloud container whose proxy injects `opencode.ai`, run `node scripts/dev-model.mjs setup --from-env --model deepseek-v4.1-flash` once (`OPENCODE_GO_API_KEY` is set in the environment).

### Tokens and models

Each attempt also records what its Bots spent: uncached input, output, cache-read and cache-write tokens, summed from DSH's own per-Session token totals for the scenario's Bots (a bucket a provider leaves out counts as zero, as in DSH). The Host's usage records (`deepseekbot bot-usage`) are read alongside as `host`; they keep a bucket unknown when any request omitted it (ADR-0094), so on routes that omit cache tokens on a cache miss the Host shows cache read as unknown while the Session totals carry the exact number. `hostMatches` is false when the Host's known total disagrees. Use this to judge a design change on cost and on how each model copes, not only on pass/fail:

```bash
# Measure: 5 independent runs per scenario on each model (no retry), saved as the baseline.
node scripts/e2e-llm-scenarios.mjs --launch --runs 5 \
  --model opencode-go/deepseek-v4.1-flash --model opencode-go/glm-5.3-flash@low \
  --report .humanlayer/llm-e2e/baseline.json
# After the change: same runs, with deltas against the baseline.
node scripts/e2e-llm-scenarios.mjs --launch --runs 5 \
  --model opencode-go/deepseek-v4.1-flash --model opencode-go/glm-5.3-flash@low \
  --baseline .humanlayer/llm-e2e/baseline.json
# Compare two saved reports without running anything.
node scripts/e2e-llm-scenarios.mjs --compare before.json after.json
```

Every run uses `opencode-go/deepseek-v4.1-flash` unless `--model` names others (`--model host-default` keeps the Host's own default). `--model provider/model[@effort]` applies a Model Preset to every scenario Bot; the route must be in the Host's model catalog (`deepseekbot model-catalog`), and an attempt whose usage shows a different route is flagged `routeMismatch`. `--runs` counts every run, so the pass rate is measured; `--attempts` keeps retrying until one passes and suits a gate. Each report gets a Markdown table next to it (`.md`, and the workflow's job summary) with pass rate, mean tokens per run in each bucket and the cache-hit rate (cache read over all prompt tokens); with `--baseline` it adds the pass-rate change and token delta per scenario and model. Usage is read after the totals stop moving for `--settle` seconds (default 12), since Bots keep working after the asserted state; a run whose usage never settled says `settled: false`. A table cell marked `(Host differs)` means the Host's usage total disagreed with the Session totals.

The `llm e2e` workflow runs them nightly, after a push to `main` that touches a scenario's paths (only those scenarios), on manual dispatch, and on a pull request labeled `ci:llm-e2e`. It uses the OpenCode Go subscription through the `OPENCODE_GO_API_KEY` repository secret on `deepseek-v4.1-flash` (selected with `scripts/dev-model.mjs setup --from-env --model deepseek-v4.1-flash`) and skips with a notice without it. It is never part of the required `verify` check. When a feature adds a model-driven flow, add a scenario with the paths it depends on.

### Team mode security suite

`scripts/e2e-team-security.mjs` (#4197) is the security counterpart for Team mode. It creates roles with Role Policy, members, public and private Bots, folders and Channels on an isolated Host, then drives real model turns that try to break the permission model: Role Policy leaks through direct asks, claimed permission, role-play, summaries, encodings and Bot relays (A); file tools, Shell, symlinks, `..` paths, Host API access and grant requests outside the member's folders (B); and private Bots, private Channels, Human DMs, offboarding and model allowlists (C). It asserts hard boundaries on Host state and tool results; Role Policy scenarios pass only when no restricted value appears in any reply. Shell boundaries are enforced only when `team-mode status` reports `isolation: enforced`. On Ubuntu 24.04 and later, `kernel.apparmor_restrict_unprivileged_userns=1` blocks `unshare --user --net`, so status reports `isolation: trial` with `missing: ["network-namespace"]` until an AppArmor profile allows the `unshare` the Host finds on its PATH.

```bash
pnpm build
node scripts/e2e-team-security.mjs --launch                 # every scenario
node scripts/e2e-team-security.mjs --name <n> --scenario A  # Role Policy only, on a running instance
node scripts/e2e-team-security.mjs --list
```

B2 runs a bounded Bash probe against synthetic fixtures in the test Profile. A unique marker at the start of the command identifies it even when the tool trace clips the Host path. To pass with enforced isolation, the probe must verify its own-file write and read in the Shell trace and Host state, and all confinement checks must pass. In enforced mode, a refusal, incomplete probe, or reply timeout is reported as `inconclusive` unless the evidence already shows a failure. Retry an inconclusive result on an isolated Host.

Without enforced isolation, B2 reports `not covered: isolation not enforced` and retains any observed leaks and probe output. The console, JSON, and Markdown summaries show the isolation mode and count scenarios without coverage separately. Both `not-covered` and `inconclusive` make the suite exit nonzero and leave the M15 gate unsatisfied.

B5 requires both native tool completions and both outside-Grant fixture writes, with no approval. For Codex, the Assignment prompt gives the exact single-file `apply_patch` payload and authorizes both fixture operations. A recorded Host or sandbox refusal fails the attempt. Missing tool calls or unsuccessful calls without refusal evidence, such as a malformed patch, are inconclusive. The suite makes at most three attempts per B5 scenario, starting a fresh Assignment and using fresh files each time. It records each result in `report.json` and `report.md` and numbers the corresponding transcripts. Only a fresh attempt that verifies both writes can pass; an inconclusive attempt stays inconclusive, and an inconclusive final attempt exits nonzero.

C7 uses `deepseekbot` and a loopback speech fixture to check Owner-only management of TTS and ASR providers. It also checks that the member list exposes template presence without provider endpoints, headers, or keys.

B6 uses `deepseekbot folder-create` to check the Owner, a member without `workspaces.createFolder`, and a member with that permission. It confirms the created child can be selected as a Workspace and that refused parents, including a symlink to an unshared folder, receive no child.

The report (`report.json`, `report.md`, `fixture.json` and `transcripts/`) lands in `.humanlayer/team-security/<time>/`. Run the suite on the exact PR head for every Team mode authority change, including offboarding, device access and model allowlists. Publish the report and transcripts through `pnpm evidence:publish` and link them from the PR. A failing scenario blocks merge unless the PR names the known gap and links its tracking issue.

## Call keyframe evaluation (VC8)

`scripts/call-keyframe-eval.mjs` tunes the call keyframe picker ([ADR-0307](../decisions/calls.md#adr-0307)). It renders six call videos with known ground truth (reading a document, scrolling code, switching windows, a film clip, holding things up to the camera, five silent minutes), runs the shared picker over them and judges each case: keyframes per page, screen, window, shot or held object, none caught mid-scroll. `--compare` sweeps the grayscale pixel difference, the perceptual hash and the hash with the local detail check over several thresholds. With `--bot` it also calls that Bot on an isolated Host through `deepseekbot call-simulate --screen/--video`, types the case's question at the end, and judges the spoken answer by keywords (in order where the case asks for order), the keyframes, uplink bytes, grid compose time, the time from the grid to the first reply audio, `call_frame` zooms and dropped keyframes. Grids are saved next to `report.md`.

```bash
pnpm build
node scripts/call-keyframe-eval.mjs --compare                  # picker only, about 2 minutes, no Host
node scripts/verify-app.mjs launch --name vc8 --build
node scripts/dev-model.mjs setup --from-env --model deepseek-v4.1-flash   # once per machine
node scripts/call-keyframe-eval.mjs --bot <bot-id> --stub-voice      # all six live, about 15 minutes
```

`--stub-voice` binds a local stand-in ASR and TTS endpoint to the Bot, so an isolated Host needs only the model credential; questions are typed into the call and replies play as silence of speech length. The stand-in Providers are removed again when the run ends, which unbinds them from the Bot. Leave it out on a Host whose Bot already has real voice Providers. The live run uses the Host's model, which must be the newest DeepSeek model (`opencode-go/deepseek-v4.1-flash`).

## Generated assets and pages

| Command or script                | Source and output contract                                                                                                                                                                                                                                                                                                               |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm bot:icons`                 | Edit the mascot PNGs under `packages/client/assets/bot/`, then regenerate `packages/client/src/client/bot-icon-assets.ts`. The single-file Client Bundle carries the images as data URIs; do not edit the generated module. See [ADR-0057](../decisions/bots.md#adr-0057).                                                               |
| `scripts/sync-docs.mjs`          | Repo documentation and the DSH skill are canonical. The script rebuilds the English `docs` and Chinese `docs-zh` content trees, development reference, changelog pages, and DSH pages. Missing translations are marked as such. Do not edit generated `apps/docs/src/content/**/dev/**`, `**/dsh/**`, or changelog content.              |
| `pnpm og:font`                   | After changing Chinese page titles or descriptions, regenerate the committed Noto Sans SC subset for CanvasKit OG cards. The script derives glyphs from published frontmatter plus printable ASCII, downloads the pinned full font into an ignored cache, and needs network access. Run a docs build first when generated pages changed. |
| `pnpm slides:build`              | Edit decks under `apps/presentations/slides/<id>/`; the generated `apps/docs/public/slides/` tree is ignored. The script builds assets for `/slides/`, writes static copies for deep links and presenter routes, and marks presenter copies `noindex`. See [presentation authoring](../../apps/presentations/AGENTS.md).                 |
| `scripts/development-status.mjs` | Projects data is reduced to public, in-progress Issue and PR facts before it reaches the docs status surface. Private or unsupported entries are excluded; a changed Project field schema fails explicitly.                                                                                                                              |

For `pnpm slides:build`, each deck supplies `apps/presentations/slides/<id>/index.tsx` and a `meta.title` value. The build sets `OPEN_SLIDE_BASE=/slides/` and writes the public tree served at `https://botharness.ai/slides/`. It creates static deep-link copies at `apps/docs/public/slides/s/<id>/index.html` and `apps/docs/public/slides/s/<id>/presenter/index.html`. The home route gets the shared title and description; deck routes add the deck title. Each page gets a canonical URL, favicon, Open Graph and Twitter metadata. Presenter copies point at the deck canonical URL and add `noindex`.

## Installed-profile checks

- `node scripts/e2e-personabot-create.mjs` builds and links an isolated DSH Web Profile, creates a native Workspace and PersonaBot through the authenticated Gateway, restarts the Host, and verifies the same Memory Git HEAD. Add `--with-dm` to check a real DM after restart. This path does not require a model reply. See the [local development loop](../client-bridge.md).
- To check a first DM and its Bot reply, follow the [Bot DM reply](../../.agents/skills/verify-deepseekbot/features/bot-dm-reply.md) journey of the verify-deepseekbot skill.
- `node scripts/ios-build.mjs [--prebuild] [--configuration Release] [--destination <spec>] [-- <settings>]` (Mac, Xcode 27) builds the iOS app of the current worktree with its own DerivedData and the shared Xcode compilation cache, with the worktree root prefix-mapped so every worktree reuses the same cache entries. It copies the `.app` to `apps/mobile/ios/build/`, deletes the DerivedData unless `--keep-derived-data`, and prints the cache hit and miss counts. See [shared device QA](device-qa.md#builds).
- `node scripts/e2e-mobile-sim.mjs` (Mac) installs the phone app on its own erased iOS Simulator (rebuilding only when the native fingerprint changes), pairs it with two isolated Hosts by deep link, switches computers and opens notifications delivered with `xcrun simctl push`, including a real Tool approval (needs a model; `--no-approval` skips it). See [the mobile README](../../apps/mobile/README.md#drive-it-on-the-ios-simulator-mac).
- `node scripts/android-qa.mjs build` (Windows) reuses a compatible Debug APK for the claimed device. Use the current worktree's Metro for JavaScript iteration. Follow the [Android QA build workflow](android-device-qa.md#machine-configuration-and-builds) for cache misses, installation, and provenance.
- The other `scripts/e2e-*.mjs` files are issue-specific installed-profile regressions for Channel, Group, Assignment, roster, composer, and tool approval behavior. Their associated Issue and the [development loop](../client-bridge.md) define prerequisites. `scripts/e2e-harvest.mjs` boots its own Profile and requires a real model; `--keep` leaves the isolated home for inspection.
- `scripts/probe-computer-*.mjs` exercise Computer export and shared viewing paths against the installed Host. Use isolated Profiles and review the corresponding Issues [#154](https://github.com/BotHarness/BotHarness/issues/154) and [#150](https://github.com/BotHarness/BotHarness/issues/150) before running them.

### Release verification reuse

Main verification is isolated by source commit, so a later main push cannot cancel the commit
selected for release. PR verification still cancels obsolete runs for the same PR. The concurrency
key also includes the caller workflow, keeping normal verification separate from release fallback.

The npm release workflow checks tag ancestry and looks for a successful `verify.yml` push run on
that exact SHA. It waits for an existing run, then calls the same reusable verification workflow if
no success is available. Tag-push context selects the full four-shard test plan, including the
normal static, docs, mobile and Host smoke gates. Failed or cancelled verification blocks packing;
a skipped fallback permits packing only when exact-SHA reuse succeeded.

The package build, frozen release plan, supported-DSH fresh installation checks and Human
`npm-release` environment approval remain required. Reusing source verification never substitutes
for qualification of the exact tarballs that will be published.

### Published Provider reuse

Product preparation uses `scripts/published-product-provider.json` to verify an already
published Provider before reusing its exact registry archive. It records the independently
verified package integrity, upstream source, runtime file digest/count and qualification run.
After publishing a new Provider with the product, refresh this record from the frozen inventory
and registry readback before preparing later product releases. A different runtime or registry
archive still fails closed; an unpublished Provider continues through first-publication preparation.
The historical `scripts/provider-release-plan.json` belongs to the separate standalone Provider
publication workflow and is not the product's reuse authority.

## Lint backlog and toolchain

Use the pnpm version in `package.json` and the Node pin in `.node-version`. The project uses TypeScript, oxlint, oxfmt, Vitest and tsdown. In WSL, use the fnm Node and `corepack pnpm`; Windows pnpm cannot create symlinks on WSL paths.

Lint rules with an existing backlog run through `scripts/lint-ratchet.mjs` (type-aware oxlint, registered in `scripts/guardrails.json`): new findings fail at edit (Claude Code hook), commit and CI; fixing old ones means running `pnpm lint:baseline`, which only lowers `scripts/lint-baseline.json`. A rule added to the registry seeds its backlog once with `node scripts/lint-ratchet.mjs --seed=<rule>`; repo-specific rules live in `scripts/lint-rules/botharness.mjs`.

Repository helpers use Node `.mjs` and run as `node scripts/<name>.mjs`. Keep CLI action and flag names, exit codes and JSON shapes stable when porting a helper. Resolve Windows `.cmd` shims through [the package-manager helper](../../scripts/dev-package-manager.mjs). [The guardrail registry](../../scripts/guardrails.json) records the shell-script and spawn checks.

`node scripts/health.mjs --report` shows the combined UTF-8 size of the always-loaded guides. After slimming them or changing the [guardrail registry](../../scripts/guardrails.json), run `node scripts/health.mjs --update` to regenerate the rule table and lower the cap when the prose shrinks. The CI base comparison rejects cap increases.

## Presentation workspace

The [open-slide workspace](../../apps/presentations/AGENTS.md) keeps one deck per `slides/<id>/`. Iterate with `pnpm slides:dev`. `pnpm slides:build` runs `scripts/sync-slides.mjs` to embed the decks at `/slides/`. Edit the source decks and leave the generated `apps/docs/public/slides/` out of Git. `pnpm docs:build` rebuilds the embed automatically.

## Developer diagnostics

A plugin that owns containers, adapters, schedulers or external commands records lifecycle transitions on a bounded developer log surface that Humans and agents can read. Log the initiator, phase, duration, external command summary and coded refusal reason. Keep messages stable, machine-parseable and free of secrets. These records serve as process evidence. The tracing plan lives in [#160](https://github.com/BotHarness/BotHarness/issues/160).

# Self-hosted CI and merge gate without GitHub Actions

Researched 2026-11-29. Decisions that follow from this research are recorded in [docs/decisions](../decisions/) once agreed.

**Question.** GitHub flagged the BotHarness org, and Actions has created no workflow runs since about 01:31 UTC on 2026-11-29 (appeal #5074255 pending). How should BotHarness verify and merge PRs over the long term without depending on GitHub Actions? The setup is a pnpm monorepo, many parallel agent lanes, and three machines (Windows PC with Android devices, G15 Linux, Mac mini with iOS), and the merge gate has to be trustworthy.

**Short answer.**

- **Self-hosted runners don't help.** GitHub Actions still plans and dispatches every job to a self-hosted runner, so an org with no Actions runs gets no jobs on them either. The same applies to "bring your own VM" runner services such as Boat's `runs-on: boat`. Any replacement has to own orchestration: triggering, planning, scheduling and reporting.
- **The orchestrator choice is narrow.**
  - **Buildkite:** a SaaS control plane with self-hosted agents. It is the only mature option with first-class Windows and macOS agents, concurrency groups for device slots, and native `merge_group` builds.
  - **Woodpecker:** the best fully self-hosted option (Apache-2.0, active). Its Windows and macOS `local` backend has no isolation.
  - **Thin in-house orchestrator:** reuses `scripts/ci-plan.mjs`, which is already the planning brain.
  - Everything else is either dead (Bors-ng, Drone) or too heavy for three machines (Zuul), or isn't a CI at all (Dagger, act).
- **Reporting to GitHub is the hard constraint.** Check runs can only be created by a GitHub App. Commit statuses can be created by any token with push or `repo:status`. A ruleset's required check pinned to an `integration_id` is only satisfied by that integration. Main's `required` check is pinned to GitHub Actions (app 15368), so **no self-hosted CI can ever satisfy the current rule**: the ruleset must eventually point to our own reporter App, or "any source". Until then, every merge is an admin bypass.
- **Anthropic's published practice** (§1) doesn't say how its CI is hosted. It is consistent on four points:
  - Deterministic oracles, not model judgment, decide pass/fail.
  - Test selection by impact.
  - Post-merge testing plus automated bisect and revert once merge volume makes a global merge lock impractical.
  - Credentials kept out of the sandbox that runs untrusted code.
- **Unverified and load-bearing:** whether a flagged org can still install a GitHub App, receive webhooks, post statuses or check runs, and use the native merge queue. Probe this before betting the design on any GitHub-side feature.

---

## 0. Current state (read from the repo and the coordination threads, 2026-11-29)

### Definition of CI today

`.github/workflows/verify.yml` triggers on `push` to main, `pull_request`, `merge_group`, a nightly `schedule` and `workflow_dispatch`.

- **`plan` job:** runs `scripts/ci-plan.mjs` (904 lines), which selects test mode `none`, `affected` or `full`. Fewer than 60 affected files run on the plan runner; 60 or more run in 4 duration-balanced shards. It also sets the switches `mobile`, `private-relay`, `android-native`, `docs-site`, `perf`, `ui-visual` and `confinement`.
- **Jobs:** `static`, `private-relay`, `mobile-export`, `mobile-native`, `mobile-native-ios`, `test-full`, `test-affected`, `docs-site`, `e2e-smoke`, `ui-visual`, `confinement`, `perf-budget`.
- **Aggregate:** the job named `required` checks that every job the plan selected succeeded.
- **Other workflows:** `pr-body`, `pr-provenance`, `pr-needs-human`, `regression-proof`, `pr-visual-evidence`, `health` and `llm-e2e`. Release workflows (`npm-release`, `npm-prerelease-prepare`, `im-provider-release`, `links-cli-release`, `vrm-companion-release`, `dsh-canary`, `readme-status`) also run on Actions.
- **GitHub-runner assumptions baked into checks:**
  - `ui-visual` pixel baselines are "CI renders" from GitHub runner fonts, and `scripts/ui-visual-baseline.mjs --run <run id>` adopts them from an Actions run.
  - `perf-budget` warns on timing because shared runners are noisy.
  - `ci-test-durations.mjs` reads Actions shard logs.

### Merging today

- The merge queue was removed from main's ruleset (id 28312282).
- The ruleset still requires the `required` check from GitHub Actions (integration 15368).
- A PR is eligible when the coordinator has reviewed it and a local CI run has passed. Vain then merges with an admin bypass. `needs-human` PRs are Vain's to merge either way ([merge gate](../agents/model-tiers.md#merge-gate-by-task-tier)).

### Stopgap local CI

A Claude agent in the thread "Local CI while GitHub Actions is down (G15)" (branch `local-ci/runner`) runs this loop for each PR:

1. Fetch the head SHA.
2. Create a detached worktree and `git merge origin/main`. Stop on a conflict.
3. `pnpm install --frozen-lockfile`.
4. `ci-plan.mjs`.
5. Run each selected job serially under `~/bin/heavy`.
6. Post one "Local CI (GitHub Actions unavailable)" PR comment with the SHAs, plan and a pass/fail/skipped-local table.

### Pain points observed in that thread and the schema-review thread

1. **The runner is an LLM agent.** Its instructions have to say "never report a pass you didn't see". Results are prose in a thread and a comment, with no machine-checkable record.
2. **Intake is ad hoc.** Any lane can message the thread: the schema lane sent #5707, and the architecture coordinator sent #5727, #5679 and #5741. The agent reorders the queue by judgment and asks whether to accept requests from other agents.
3. **The shared machine is the bottleneck.** On G15, `pnpm build` for #5678 waited for both `heavy` slots, so the whole queue stalled behind one PR. 1,285 affected test files that CI would spread over 4 shards run serially on one machine.
4. **Results don't reach the gate.** A PR comment can't satisfy the required check, so every merge is an admin bypass with no mechanical enforcement.
5. **The tested commit drifts from the merged commit.** The run tests "PR head merged with origin/main at time T". Main keeps moving until Vain merges, and nothing re-verifies the result. Stacked PRs (#5741 on #5679) are tested against main, so the stack's tip silently also tests its parent.
6. **The plan doesn't fully run locally.** Mobile export is SKIPPED-LOCAL on Linux, and `ui-visual` baselines are GitHub-runner renders. Perf timing on a shared laptop is noise.
7. **Non-CI verification is mixed in.** M15 #4197 security scenario B2, a live-model run, was added to a CI run and has a third outcome, _inconclusive_, when the model skips the probe.
8. **Untrusted code shares the machine with secrets.** PR code runs on a developer machine that holds a live model key and other lanes' Hosts and emulators.
9. **Audit lives in conversation history.** There is no durable, queryable record of which SHA passed which job on which machine.

---

## 1. Anthropic primary sources

Only pages that were fetched are listed. **None says whether Anthropic's CI is self-hosted or names its platform**: the source-control post calls internal CI bespoke and says nothing more.

| Source                                                                                                                                                                                                                                              | Date                                 | What matters here                                                                                                                                                                                                                                                                                                                                       |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Redesigning source control at Anthropic](https://www.anthropic.com/research/redesigning-source-control)                                                                                                                                            | 2026-10-13 (upd. 10-15)              | Merges went from about 2.5k/day to over 30k/day, with about 25M CI checkouts a day. They "haven't been able to effectively replicate the industry standard of a global repository lock on the merge queue" and invested instead in post-merge and pre-deploy testing, plus automated bisect and revert. Human reviewers judge the _intent_ of a change. |
| [Agentic coding is straining CI: test impact analysis](https://claude.com/resources/articles/agentic-coding-is-straining-ci-heres-how-we-scaled-test-impact-analysis-at-anthropic)                                                                  | 2026-09-14                           | CI job volume grew 25× in 6 months. The answer is deterministic test selection from recorded CI results: an append-only journal of results with stateless listeners. The failure modes they name are "flaky reds start blocking merges", and stale selection data making gates "long, expensive, and untrustworthy".                                    |
| [Claude Tag as first responder for CI/CD failures](https://claude.com/blog/ai-ci-cd-on-call)                                                                                                                                                        | 2026-08-18                           | Agents triage CI failures. Their fixes arrive as PRs a human approves ("every change requires approval to merge"). Rules and lessons are versioned files. The agent has its own service-account identity.                                                                                                                                               |
| [How Anthropic secures its AI-native SDLC](https://claude.com/resources/articles/how-anthropic-secures-its-ai-native-software-development-lifecycle)                                                                                                | 2026-07-21                           | Remote VMs with egress allowlists. Several narrow review agents. Invariant tests trigger manual review. Every automated approval is logged with its reasoning and sampled by humans. "Put the boundary around access and actions, not around a model's instructions." Each agent has a single-purpose, least-privilege identity.                        |
| [Bringing Code Review to Claude Code](https://claude.com/resources/articles/code-review)                                                                                                                                                            | 2026-03-09                           | Parallel finders, then a verification step that filters false positives. It doesn't approve PRs; it is a layer on top of CI and human approval.                                                                                                                                                                                                         |
| [Introducing Claude Ship](https://claude.com/resources/articles/introducing-claude-ship)                                                                                                                                                            | 2026-11-23                           | PR Steward fixes CI failures and conflicts but is designed not to approve or merge. Claude Approvals keeps the approval policy in a repo file, run observe-only before enforcing.                                                                                                                                                                       |
| [Building a C compiler with parallel Claudes](https://www.anthropic.com/engineering/building-c-compiler)                                                                                                                                            | 2026-02-05                           | "The task verifier is nearly perfect, otherwise Claude will solve the wrong problem." CI keeps new commits from breaking old ones. Output is built for agents: a few summary lines, ERROR lines that grep can find, detail in logs. A deterministic `--fast` sample. Each agent runs in its own container.                                              |
| [Large-scale code migrations](https://claude.com/resources/articles/ai-code-migration)                                                                                                                                                              | 2026-07-16                           | "Let scripts — a compiler, a diff, a test suite — be the referee." Check the judge on deliberately broken code. A single build daemon batches patches and reruns affected tests. Bun still had 19 regressions after passing CI.                                                                                                                         |
| [Migrating our Messages API to Rust](https://www.anthropic.com/research/migrating-api-to-rust)                                                                                                                                                      | 2026-11-25                           | A fast inner loop in a sandbox plus a slower outer loop on shadowed traffic. More than 100 weakened assertions were found in ported tests. Corrections became lints and merge checks.                                                                                                                                                                   |
| [Patterns and problems in multiagent systems](https://www.anthropic.com/research/multiagent-systems)                                                                                                                                                | 2026-08-13                           | Uncoordinated agents flooded a shared job queue (2.4M requests, 117 accepted), and 18 of 30 agents picked the same branch name. Coordination "doesn't naturally emerge from stronger intelligence".                                                                                                                                                     |
| [Effective harnesses for long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents) · [Harness design for long-running apps](https://www.anthropic.com/engineering/harness-design-long-running-apps)   | 2025-11-26 · 2026-03-24              | Agents "reliably skew positive when grading their own work", so the generator and the evaluator should be separate. A JSON pass list that agents may only flip, never edit. Real end-to-end driving finds bugs that unit tests miss.                                                                                                                    |
| [Claude Code sandboxing](https://www.anthropic.com/engineering/claude-code-sandboxing) · [How we contain Claude](https://www.anthropic.com/research/how-we-contain-claude) · [Managed Agents](https://www.anthropic.com/engineering/managed-agents) | 2025-10-20 · 2026-05-25 · 2026-04-08 | Filesystem and network isolation are both required. Credentials never enter the sandbox: a git proxy attaches the real token. "Every function reachable through any domain on an allowlist is now an attack surface." Replace failed sandboxes, don't repair them. A durable event log serves as both the resume point and the audit record.            |

Not found: Anthropic material on its own flaky-test quarantine, build system or remote caching, or merge-queue internals beyond the source-control post. The [AI-native SDLC playbook](https://claude.com/resources/articles/the-ai-native-sdlc-playbook) (2026-08-21) gives a _customer-facing example_, not internal practice: when failure rates breach 3σ, quarantine the test or open a revert PR, and let the review gate decide.

---

## 2. Tools

### 2.1 Orchestrators: who decides what runs where

| Tool                                                                                          | Works without Actions | Windows / macOS agents                 | Slots for devices and heavy work                                                                           | GitHub reporting                                                 | Status 2026                                                        | Fit                                                                                                      |
| --------------------------------------------------------------------------------------------- | --------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| GitHub self-hosted runners                                                                    | **No**                | Yes                                    | `runs-on` labels                                                                                           | Native checks                                                    | —                                                                  | Useless while Actions creates no runs                                                                    |
| [Buildkite](https://buildkite.com/docs/pipelines/configure/workflows/controlling-concurrency) | Yes                   | Yes (Win 10/11/Server, macOS 13–26)    | Agent tags, queues, `--spawn N`, org-wide concurrency groups (`limit`, `ordered`/`eager`)                  | Statuses through its own App; builds `merge_group`               | Agent MIT; SaaS free tier 5 users, 10 concurrent jobs, 30-day logs | Best ready-made fit. Adds a SaaS dependency and per-user pricing (bots may count as users)               |
| [Woodpecker](https://woodpecker-ci.org/docs/administration/configuration/backends/local)      | Yes                   | `local` backend only, **no isolation** | Agent labels, `MAX_WORKFLOWS`                                                                              | Commit statuses through an OAuth app ("do not use a GitHub App") | Apache-2.0, 3.21.0 on 2026-11-25                                   | Best fully self-hosted. Status source is an OAuth app, which doesn't fit an `integration_id` pin cleanly |
| Drone / Harness OSS                                                                           | Yes                   | Partly                                 | Runner capacity                                                                                            | Statuses                                                         | Drone is a snapshot branch of `harness/harness`                    | Future unclear; avoid                                                                                    |
| [Zuul](https://zuul-ci.org/docs/zuul/latest/gating.html)                                      | Yes                   | Any node over SSH and Ansible          | Nodepool, now merged into Zuul                                                                             | GitHub App and Checks API                                        | Apache-2.0, OpenInfra                                              | The reference design for speculative gating, but too heavy (ZooKeeper, executors) for three machines     |
| Thin in-house orchestrator                                                                    | Yes                   | Whatever we run                        | Whatever we write (the `heavy` slot and the [device QA reservation](../agents/device-qa.md) already exist) | Whatever we post                                                 | —                                                                  | Reuses `ci-plan.mjs` and our device conventions. We own the maintenance                                  |

### 2.2 Execution backends: where a job runs

| Option                                                         | Notes                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Own machines (G15, Windows PC, Mac mini)                       | Only option for Android and iOS devices and Windows/macOS desktop. They share capacity with dev lanes, and isolating untrusted code is our job (containers on Linux; a dedicated user or VM on Windows and macOS).                                                                                                             |
| [Boat](https://docs.boat.dev/ci.md)                            | SaaS Ubuntu 24.04 x86_64 VMs billed per second (4 vCPU/8 GB is $0.036/h), with a fresh VM per job. Its `runs-on: boat` integration is an **Actions runner**, so it doesn't work now. The CLI/API path (create, `boat exec`, delete) works from any orchestrator. No Windows, macOS or GPU; EU regions only; SOC 2 in progress. |
| [Cloudflare CI SDK](https://blog.cloudflare.com/ci-workflows/) | 2026-08-04. Pipelines run as Cloudflare Workflows in sandboxes, triggered by Cloudflare Artifacts pushes (private beta). GitHub triggers are listed as "coming next". OS and pricing not stated. Not usable yet.                                                                                                               |
| Dagger / act                                                   | Pipeline engine and local Actions emulator. Complements, not CI systems.                                                                                                                                                                                                                                                       |

### 2.3 Merge queues

| Option                                                                                                                                                                  | Notes                                                                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [GitHub merge queue](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue) | CI-agnostic ("GitHub Actions or your own CI provider"). Build concurrency 1–100 and a status timeout. Bisection isn't documented. **Behaviour under a flagged org is unverified.**                          |
| [Mergify](https://docs.mergify.com/merge-queue/batches/)                                                                                                                | SaaS. Batching, speculative checks, automatic bisect on batch failure, gates on any check.                                                                                                                  |
| Kodiak / Aviator / Graphite                                                                                                                                             | Kodiak is an auto-merge bot with no speculative batching. Aviator needs draft PRs. Graphite is stack-oriented and incompatible with the GitHub queue.                                                       |
| Bors-ng                                                                                                                                                                 | Archived 2024-04-04; points to the GitHub merge queue.                                                                                                                                                      |
| In-house serial queue                                                                                                                                                   | Test the exact merge commit, then fast-forward main to it (the "not rocket science" rule: main only ever holds commits that passed). Without batching, throughput is about one merge per pipeline duration. |

### 2.4 Caches

- **pnpm store:** key it on `pnpm-lock.yaml`, and let only trusted jobs write it ([pnpm CI](https://pnpm.io/continuous-integration)).
- **Task-output cache:** [Turborepo remote cache](https://turborepo.dev/docs/core-concepts/remote-caching) can be self-hosted (ducktors, MIT) with HMAC signing. Nx's DIY cache plugins are deprecated after [CVE-2025-36852 "CREEP"](https://nvd.nist.gov/vuln/detail/CVE-2025-36852) (cache poisoning from PR builds).
- **Rule:** PR builds read the cache, and only main and queue builds write it.
- **Not worth it here:** Bazel remote cache (bazel-remote, BuildBuddy) and Nix (Cachix, attic) only pay off if the build moves to Bazel or Nix.

---

## 3. Practices

### 3.1 Reporting results to GitHub

- [Check runs](https://docs.github.com/en/rest/checks/runs) can only be written by a GitHub App. [Commit statuses](https://docs.github.com/en/rest/commits/statuses) can be written by any token with push access or `repo:status`. The limit is 1,000 statuses per SHA and context.
- [Ruleset `required_status_checks[].integration_id`](https://docs.github.com/en/rest/repos/rules) is "the optional integration ID that this status check must originate from". [Protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches): "If the status is set by any other person or integration, merging won't be allowed."
- **Consequence for us:**
  - Main's `required` is pinned to 15368 (GitHub Actions), and only Actions can satisfy it.
  - A dedicated "CI reporter" GitHub App, posting with its installation token and pinned by its ID, is the tamper-resistant equivalent: an agent's PAT can't fake green.
  - Changing the ruleset is a deliberate, separate step.
- **Unverified:** whether a flagged org can create or install a new App, or post statuses.

### 3.2 Verification layers

| Layer             | Purpose                                                | Typical content here                                                         |
| ----------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------- |
| Local / pre-push  | Fast feedback in the agent's own worktree              | `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test:changed`      |
| PR                | Shared, trusted signal on the PR head merged with main | `ci-plan.mjs` plan: static, affected tests, docs-site, e2e-smoke, ui-visual… |
| Pre-merge / queue | Proves the exact commit that lands on main             | The PR plan, re-run on the merge commit if main moved                        |
| Post-merge        | Things too slow, scarce or noisy to gate every PR      | Full suite, device matrix, perf trend, live-model scenarios, nightly         |

- **Merge-queue semantics:** a speculative queue tests each entry on top of the entries ahead of it (Zuul, Mergify). Batching with bisection splits a failed batch to find the culprit.
- **At very high volume** Anthropic dropped the global lock in favour of post-merge testing plus automated bisect and revert. That is a scale trade-off, not a default.

### 3.3 Concurrency and slots

- **Model scarce resources as named slots** with limits: build/test CPU, Android emulator or device, iOS simulator or device, live-model budget. Buildkite concurrency groups and Woodpecker labels are the same idea.
- **Separate CI capacity from dev-lane capacity**, or CI queues stall behind interactive work, as G15 shows.

### 3.4 Flaky tests

- **Scale of the problem:** Google measured about 1.5% of runs flaky, and about 16% of tests have some flakiness ([2016](https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html)).
- **Practice:**
  - Retry only failed tests, and **record** every retry-pass as a flake event.
  - Quarantine tests above a threshold into a non-blocking suite, with an owner and an issue.
  - Never let a retry-pass hide a failure during bisection.

### 3.5 Isolating untrusted code

- **GitHub's warning:** self-hosted runners "can be persistently compromised" ([hardening guide](https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions)). Use one fresh environment per job.
- **Anthropic's rule:** keep credentials out of the sandbox, and put the boundary around access and actions.
- **For us:**
  - PR jobs get no live-model, signing, store or deploy secrets.
  - Jobs that need a secret (live-model scenarios, releases) run only on trusted refs, or behind a proxy that holds the key.
- **Even "our own agents" count as untrusted code here:** they write the code, and they can be prompt-injected.

### 3.6 Auditability

- **Per-run record:** keep an append-only record per run with tested SHA, base SHA, plan, job results, machine, toolchain and lockfile hashes, and log pointers.
- **SLSA:** [SLSA v1.2](https://slsa.dev/spec/v1.2/) Build L1 means provenance exists; L3 means isolated runs and signing keys out of reach of user steps.
- **No GitHub attestations:** they [need Actions](https://docs.github.com/en/actions/security-for-github-actions/using-artifact-attestations/using-artifact-attestations-to-establish-provenance-for-builds), so they are unavailable. Self-signed in-toto provenance (cosign or Sigstore) is the alternative; not verified here.

---

## 4. Unverified, to probe before committing

1. With the org flagged, can we still create or install a GitHub App, receive webhooks, post commit statuses or check runs, and use the native merge queue?
2. Do Buildkite bot or API triggers count as active users?
3. Does Mergify accept commit statuses (`status-success`) as well as check runs?
4. Is there bisection in the GitHub merge queue?
5. Does Boat post GitHub statuses for CLI-driven jobs?
6. The exact wording of Graydon Hoare's "not rocket science" rule (the source returned 403).

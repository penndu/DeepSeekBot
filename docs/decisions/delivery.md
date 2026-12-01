# Delivery and verification decisions

These decisions cover how changes are verified and land on `main`: Authoring Checks, the Merge Gate, Post-merge Verification and the Run Ledger. The background research is in [self-hosted CI without GitHub Actions](../research/2026-11-29-self-hosted-ci.md).

The direction is light CI built for a future of high-quality agent code. Deterministic rules are caught while the code is written. The Merge Gate is a cheap re-check that keeps `main` usable for every lane. Everything else is verified after landing and reverted or fixed when it fails. Most agent changes are fine, so landing fast and repairing fast buys more concurrency and iteration speed than gating every change on every check.

## Self-hosted verification is the only Merge Gate

<a id="adr-0398"></a>

Self-hosted Verification Runs are the only Merge Gate for `main`, including after GitHub Actions is available again.

- `scripts/ci-plan.mjs` stays the single source of CI Plans.
- `.github/workflows/verify.yml` is retired as a gate, and it doesn't run in parallel as a second authority.
- GitHub keeps hosting the code, pull requests and review.
- The Run Ledger is the source of truth for results. Statuses or comments on GitHub are projections of it.
- The gate keeps working when GitHub can't be written to.

Why: GitHub flagged the org on 2026-11-29 and Actions stopped creating runs, so every merge became an admin bypass. Two gates that can disagree, and two copies of the plan, cost more than one gate we run ourselves. With the record outside GitHub, a GitHub outage blocks only the display of results, not the decision. Moving code hosting off GitHub is out of scope.

Enforced by: not yet enforced. The main ruleset (28312282) still requires `required` from GitHub Actions (integration 15368), so merges are admin bypasses until the ruleset points at the Gate Identity.

## The Candidate Commit is what lands on main

<a id="adr-0370"></a>

The Merge Gate tests a Candidate Commit: the PR head merged onto the current tip of `main`. When the gate passes, `main` is fast-forwarded to exactly that commit. If `main` moved after the Candidate Commit was made, a new Candidate Commit is made and re-checked before anything lands. Every commit on `main` passed the Merge Gate. Post-merge Verification covers everything else (ADR-0375).

Why: the stopgap tested "PR head plus `main` at time T" and then merged onto a `main` that had moved, so nothing checked what actually landed. The Merge Gate is cheap (ADR-0375), so re-checking after `main` moves costs minutes.

Enforced by: not yet enforced.

## Verification Jobs are deterministic

<a id="adr-0371"></a>

A program, not an agent, runs Verification Jobs and records their results. A job's result is its exit status and recorded output. Agents submit changes, read results from the Run Ledger and diagnose failures. They never run the gate or report its outcome. Checks that can end inconclusive, such as live-model security scenarios, aren't Verification Jobs and never run in the Merge Gate. The one pre-merge use of such a check is Pre-merge Evidence for permission changes (ADR-0392), where only a recorded pass counts.

Why: the stopgap runner was an LLM agent, and its instructions had to forbid reporting passes it hadn't seen. Its results existed only as prose. Anthropic's published practice is to let scripts be the referee and to keep the generator separate from the evaluator.

Enforced by: not yet enforced.

## The CI orchestrator is ours

<a id="adr-0372"></a>

The CI orchestrator is BotHarness's own Node `.mjs` program on our own machines, not Buildkite, Woodpecker or another hosted CI. It follows the established design of mature CI systems:

- Workers pull jobs from the coordinator over outbound connections.
- Every job runs in a fresh workspace with a timeout.
- Scarce capacity is modelled as named resource slots with limits.
- Retries are explicit and recorded.
- Every state change is written to the Run Ledger first.

`scripts/ci-plan.mjs` produces the CI Plan.

Why: the planner already exists. Device slots, Windows and macOS workers, and a ledger we own (ADR-0398) are the parts ready-made tools handle worst. Buildkite would put the record of results with a third party, bill by active user, and add another provider that can suspend us. Woodpecker has no isolation on Windows and macOS. If the in-house orchestrator's maintenance cost gets out of hand, Buildkite is the fallback.

Enforced by: not yet enforced.

## Queueing a pull request is the approval

<a id="adr-0373"></a>

Review stays as it was before the org was flagged:

- The coordinator reviews the PR before it is queued.
- Agents never queue `needs-human` PRs. Only Vain queues them.

Queueing a PR for a given head SHA is the approval to land it. A new push drops the PR from the queue. The repository command that queues a PR replaces `gh pr merge --match-head-commit` while the org is flagged. The Merge Gate doesn't evaluate reviews.

New PR heads start no automatic runs. Authoring Checks give that feedback while the change is written, and the gate runs once per queued Candidate Commit.

The coordinator learns of queue entries from that command, from webhooks to the Gate App once it exists, and from a periodic read-only poll that reconciles missed events. The queue is first in, first out, with a priority lane for reverts. Neither an agent nor a thread message reorders it.

Why: Vain chose not to add review machinery on top of CI. Running only on queueing saves the capacity that per-push runs would spend. Under the stopgap, any lane could message the runner thread, and the agent ordered requests by judgment. Uncoordinated agents flood shared queues.

Enforced by: not yet enforced.

## The Merge Gate advances main

<a id="adr-0374"></a>

When a queued Candidate Commit passes the Merge Gate, the gate fast-forwards `main` to it under the Gate Identity. Humans and agents don't merge to `main` directly.

Why: only the gate can guarantee that `main` hasn't moved between checking and landing. A manual merge happens at a moment the gate never checked.

Enforced by: not yet enforced. Until the ruleset grants the Gate Identity, landing is a Delegated Landing (ADR-0377).

## Checks live in three layers

<a id="adr-0375"></a>

Every check belongs to exactly one layer.

1. **Authoring Checks.** Every rule that can be checked locally and deterministically belongs here first: lint, format, typecheck, ui-rules, source-policy, `ci-plan.mjs --check` and the like. The authoring agent runs them in its own loop, and `pnpm ci:local` runs the same fast subset. They aren't a mandatory Git hook, and the gate doesn't trust their results. New rules are written as lint or authoring checks, not as new CI jobs.
2. **Merge Gate.** On the Candidate Commit, it re-runs the cheapest part of the Authoring Checks, targeting under five minutes:
   - `pnpm install --frozen-lockfile`;
   - lint, format check and typecheck;
   - the PR policy checks (ADR-0387);
   - the merge itself.

   Its only purpose is to keep `main` installable and type-correct, so one bad commit can't block every parallel lane. Permission changes also need Pre-merge Evidence before they can be queued (ADR-0392).

3. **Post-merge Verification.** Everything else runs here (ADR-0391), and a failure leads to a revert or a fix (ADR-0384):
   - affected and full tests, and `pnpm build`;
   - docs-site, e2e-smoke, ui-visual, confinement and mobile-export;
   - perf budgets and trends;
   - Android and iOS native builds and device tests;
   - live-model scenarios.

Why: Vain's direction is to land faster and repair faster, because most agent changes are fine. Before landing, the gate blocks only what would stop everyone from working. Test failures are local to a few people and can be attributed to a commit, so reverting after landing is cheap. At high merge volume, Anthropic gave up a global merge lock in favour of post-merge testing with automated bisect and revert. The gate still re-checks the cheap part because local results can't be trusted. The environment drifts: #5707's first local typecheck failed on missing worktree dependencies. Agents also grade their own work optimistically.

Enforced by: not yet enforced.

## Candidate Commits are untrusted code

<a id="adr-0376"></a>

Every Candidate Commit is treated as untrusted, including commits written by our own agents.

- Verification Jobs receive no live-model, signing, release or deploy credentials.
- Linux jobs run in a fresh container that is discarded afterwards. Jobs after install also run without network. They run as the gate's own unprivileged user. The gate clone's refs and objects are mounted read-only.
- Windows and macOS jobs run as a dedicated CI user, separate from development lanes.
- The checks a Candidate Commit runs come from the Candidate Commit, as in any CI. A PR could weaken its own lint or test scripts. That is why changes to the verification definitions are human merge guardrail paths: the gate itself, the CI Plan, and merge policy (the `oneWayDoor` areas in `scripts/ci-plan.mjs`). A PR that touches them never passes the gate and lands only through Vain. The verification definitions themselves are guardrail paths too:
  - every `package.json`, at any depth, except for descriptive fields such as `version` and `description`;
  - every dependency input (lockfile, workspace file, `patches/`, `.npmrc`). A dependency can replace a check's tool, for example by shipping a command named `tsc`;
  - lint, format and typecheck configuration and ignore files at any depth, check baselines, `scripts/lint-rules/**` and `scripts/guardrails.json`;
  - every file the lint, format and typecheck chains execute, and every policy data file they read. These come from a checked-in inventory, `scripts/gate/verifier-inventory.json`, plus a static trace of the chains and their imports. The gate reads both from `main`. The inventory includes product code that a check executes, such as the migrations that the table-owner check replays.

  Two files are records rather than policy: `scripts/cli-ui-inventory.json` and `scripts/verification-inventory.json`. Ordinary feature work must edit them, so the gate lets them through and review judges them.

  The trace fails closed. If the chains on `main` contain a command, import or dynamic import the gate can't resolve, or the inventory can't be read, the gate drops every PR until `main` is fixed. `node scripts/gate/verifier-inventory.mjs --check` runs the real chains with file reads, module loads and child processes recorded, and fails if they use anything the inventory doesn't list. The same check runs as a test. It can't see inside the native `oxlint`, `oxfmt` and `tsc` programs, so their configuration is covered by file-name patterns. Those patterns come from running the gate's own jobs under `strace` in the gate image. That run showed that the tools also look for `oxlint-suppressions.json`, `.pnp.cjs` and `package.yaml`. A new file that would be loaded in place of an executed one, such as a `.js` file next to an executed `.ts` file, is guarded too.

  Without this, a PR could relax a check and then pass the relaxed check. The gate classifies those paths with its own trusted copy of the rules, not the Candidate Commit's copy.

- The gate admits only same-repository PRs by owners, members or collaborators. It reads this from GitHub and refuses when it can't establish it, matching the human-merge policy for forks and non-writers.
- Delegated Landing asks the coordinator to re-check the PR's full eligibility immediately before pushing. It runs from a trusted client clone on `main`, never from a PR checkout.
- Checks after install see the worktree read-only. A failure before a run starts is retried with backoff, so other entries proceed. After three failed attempts the entry is dropped.
- The coordinator records a landing only after it confirms that GitHub's `main` contains the Candidate Commit. A lost receipt is reconciled the same way. Delegated Landing pushes with a lease on the verified base, so it fails if `main` moved.
- Checks that need credentials, such as live-model scenarios, run only on commits already on `main`, in Post-merge Verification. The exception is Pre-merge Evidence (ADR-0392): it runs a reviewed PR head in a separate trusted environment with a budget-capped key, never inside a Merge Gate container.

Why: agents can be prompt-injected, so the boundary belongs around access and actions, not around a model's instructions. Under the stopgap, PR code ran on a developer machine next to a live model key and other lanes' Hosts. In a sample of 250 merges, guarding dependency changes added 2 PRs to the ones only Vain can land.

Limit: type escapes inside checked source, such as `any`, `@ts-expect-error` or a `declare module` augmentation in a `.ts` file, are ordinary code. Lint and code review cover them, not the inventory. The same goes for prose that a check compares other files with, such as `GLOSSARY.md` terms or the changelogs: contributors are meant to edit it, and 35 of the last 250 merges changed the glossary.

Enforced by: `scripts/gate/verifier.mjs`, `scripts/test/gate-verifier.test.mjs` and `scripts/test/gate-verifier-inventory.test.mjs`.

## A dedicated GitHub App is the Gate Identity

<a id="adr-0377"></a>

The Gate Identity is a dedicated GitHub App, "BotHarness Gate". It is the only identity that posts Merge Gate results and the only one that advances `main`. The ruleset's required check will be bound to the App's integration ID, and the App will be the ruleset's only bypass actor for landing.

While the org is flagged, the App isn't created. The gate still queues, checks and records. To land, Vain asks for it, and one command pushes the checked Candidate Commit on G15 under Vain's own account and existing GitHub login, never as the gate user. The Run Ledger records each such landing as a Delegated Landing.

Why: an agent's personal token can't fake a result that must come from a pinned integration. Creating an App is itself GitHub activity, and whether a flagged org can create one is unknown, so the App waits for the appeal outcome.

Enforced by: not yet enforced.

## The Run Ledger is signed SQLite with off-site exports

<a id="adr-0378"></a>

The Run Ledger is an append-only SQLite database on the coordinator. Each Verification Run record holds:

- the Candidate Commit and base SHAs;
- the CI Plan and each job's result;
- the machine, toolchain and lockfile hashes;
- pointers to the logs.

The coordinator signs every record. Signed JSONL exports go to R2 daily. Logs are stored in R2 for 90 days.

Why: SQLite matches the Host's persistence technology and is easy to query. Signatures plus an off-site copy give an audit trail without the machinery of SLSA Build L3. A Git branch would take hundreds of commits a day and collide with the CI Plan's tracked-file rules.

Enforced by: not yet enforced.

## Verification Jobs run in containers, mainly on the Mac mini

<a id="adr-0379"></a>

Verification Jobs run in a fresh container per job, from a toolchain image pinned by digest. They run only on machines we already own. No machine is added and nothing is rented.

- **Mac mini (always on): the primary CI machine.**
  - It runs the Merge Gate and Post-merge Verification, and hosts the coordinator (ADR-0382).
  - Linux containers run through colima, which is free and open source.
  - Its iOS Simulator QA with the MacBook Air keeps a development floor in the Capacity Pool (ADR-0393).
- **G15 (Linux, always on): development and Android QA first.** It joins the Capacity Pool as an overflow worker that CI borrows from when CI queues.
- **BEAR-PC (Windows): a capped overflow worker.** It runs the same containers through Docker in WSL2.
  - Vain uses it every day, so CI takes at most one job at a time there.
  - A `.wslconfig` memory and processor cap, per-job container limits and low priority leave enough headroom for browsing, video and normal desktop use.
  - The worker takes no new job while interactive load is high.

Until remote workers exist (#5761), only the coordinator's own machine runs gate jobs. Device work uses the existing device reservation. Rented ephemeral VMs, such as Boat through its API, are considered only if queue waits stay above a threshold.

Why: on 2026-11-29 and 30, the three machines ran the same benchmark at `24e0cf158`.

|                  | Mac mini (M2 Pro, 10 cores, 32 GB) | G15 (i7-11800H, 16 threads, 30 GB) | BEAR-PC (8-core container cap) |
| ---------------- | ---------------------------------- | ---------------------------------- | ------------------------------ |
| build            | 14.6 s                             | 21.8 s                             | 36.7 s                         |
| lint             | 36.8 s                             | 78.5 s                             | 50.1 s                         |
| typecheck        | 7.8 s                              | 13.2 s                             | 30.7 s                         |
| Test shard 1/8   | 197 s                              | 281 s                              | 405 s                          |
| Wait for `heavy` | 0 s                                | 3030 s                             | —                              |

The Mac mini was fastest at every step. The G15's problem isn't speed: it is shared with development lanes and Android QA, so the same commands waited 50 minutes for 6.6 minutes of work. Pinned containers keep results independent of the machine, including ui-visual font rendering. Vain decided against new spending.

Enforced by: not yet enforced.

## Stacked pull requests wait for their base

<a id="adr-0380"></a>

A pull request whose base branch isn't `main` can't be queued until its base has landed. Once the base lands, the PR is retargeted to `main`, and its Candidate Commit is made from `main`.

Why: the stopgap tested a stacked PR against `main`, which silently tested its parent too. For ADR-0370 to hold, a Candidate Commit must have exactly one source PR.

Enforced by: not yet enforced.

## Flaky tests are recorded, and quarantined only by review

<a id="adr-0381"></a>

A test file that fails in a Verification Job is rerun once in place. If the rerun passes, the job passes and the Run Ledger records a Flake Event.

- A test that crosses a threshold, initially three Flake Events in seven days, gets an issue opened automatically.
- A test is quarantined only by a pull request that moves it to the non-blocking quarantine list with a named owner. The system never quarantines a test on its own.
- Bisection never uses a result that passed only on a rerun to decide which commit broke `main`.

Why: a single rerun absorbs most incidental failures at little cost. "Flaky reds start blocking merges" is the failure mode Anthropic names first. Automatic quarantine would quietly lower the bar. A pull request leaves a reviewed record.

Enforced by: not yet enforced.

## The coordinator runs on the Mac mini

<a id="adr-0382"></a>

The coordinator and the Run Ledger run on the Mac mini, inside a colima Linux VM owned by a separate macOS user. In the VM they run as an unprivileged Linux user, on the VM's own disk. Only that user can read the gate's tokens, the Gate Identity's private key and the ledger signing key. Job containers never mount them. Our VPSs don't host CI.

Daily ledger exports to R2 (ADR-0378) carry its history across machines. Redeploying needs no password: a narrow sudo rule lets the development account run only `git fetch` and `git checkout` as the gate user and restart the gate service. Everything else still asks for a password.

Why: the Mac mini is the primary CI machine (ADR-0379) and is online around the clock. The gate user holds only a read-only GitHub token, so the narrow sudo rule exposes nothing more than that. Without it, every redeploy during tuning waited on Vain to enter a password. Until remote workers exist, gate jobs run only where the coordinator runs. The VPSs serve the product and QA, and the largest has 2 vCPU and 4 GB.

Enforced by: not yet enforced.

## The Merge Queue is serial

<a id="adr-0383"></a>

The Merge Queue checks one Candidate Commit at a time, with no speculation and no batching. While Delegated Landing is in use, landing is a separate step, so two entries can pass on the same base. Whichever lands second sees that `main` moved, and it is re-checked before it can land. Speculative depth or batching is reconsidered only if the average queue wait exceeds a few gate durations.

Why: the gate targets under five minutes (ADR-0375), so a serial queue lands roughly a dozen PRs an hour. Speculation and batching add complexity that this throughput doesn't need.

Enforced by: not yet enforced.

## Post-merge failures revert deterministic breakage without review

<a id="adr-0384"></a>

When a deterministic Post-merge Verification fails, such as tests or the build, bisection names the culprit commit (ADR-0391).

- The gate opens a revert in the priority lane. The revert passes only the Merge Gate and lands without human review.
- An issue goes to the culprit's lane to fix the change and land it again.
- When a nondeterministic check fails (devices, live models, perf trends), the gate raises an alert and opens an issue. It never reverts automatically.

Why: a revert returns `main` to a state already known to work, so speed matters more than review. A review would cancel the point of landing fast and repairing fast. Device and model failures are often environmental, so automatic reverts there would remove good changes.

Enforced by: not yet enforced.

## Caches are layered and shared, and no job writes them

<a id="adr-0385"></a>

CI caching has three layers:

1. **Toolchain image:** Node, pnpm, browsers and fonts are pinned by container image digest.
2. **pnpm store:** one content-addressed store per worker, shared by every run.
   - **Install:** the gate's `install` job is the only job that mounts a store. It installs with `--ignore-scripts --ignore-pnpmfile`, so pnpm itself is the only writer. It also uses `package-import-method=copy`, so `node_modules` holds copies and never links into the store.
   - **Later jobs:** lint, format and typecheck run the Candidate Commit's code, but mount no store at all.
   - **Shared store:** a Candidate Commit whose dependency inputs match its base's uses the shared store. The inputs are the lockfile, the workspace file, `patches/`, `.npmrc`, `.pnpmfile.cjs`, `.corepack.env` and the `packageManager` field.
   - **Changed dependencies:** a Candidate Commit that changes any input gets a private store for that run, deleted afterwards.
   - **Lifecycle scripts:** dependency build scripts don't run in the Merge Gate. Post-merge Verification runs the ones `allowBuilds` permits on `main`, directly and without a store. `pnpm rebuild` isn't used: without the store it reinstalls everything, which took over six minutes where the scripts take five seconds.
3. **Task-output cache:** content-addressed and signed, and self-hosted on the CI machine. A signature mismatch counts as a miss.

Only a code-free install writes the shared store, and only with `main`'s dependency set. Only Post-merge Verification on `main` writes the task-output cache. Adopting a task runner for the task-output cache, and choosing which one, is a separate change that must show measured savings. Test selection stays with the CI Plan.

Why: the dependency set barely changes between runs, and a cold install took 348 of the first gate run's 442 seconds. Most PRs don't change dependencies, so they get the fast path. pnpm keys the store by each package's integrity hash and verifies every tarball. Even so, a PR's dependency inputs shouldn't decide what lands in shared state: they could fill the disk, or rely on store metadata that integrity checks don't cover. So a PR shares the store only when its dependency set is `main`'s. pnpm 12 keeps the store index in SQLite, which can't be opened through a read-only mount (measured on G15 on 2026-11-29). So the boundary is "no foreign code runs while the store is mounted", not a read-only mount. While the store is mounted, nothing runs except pnpm. Content-addressed task caching with a trust boundary is the long-term practice for monorepos. Caches written by pre-merge builds can be poisoned (CVE-2025-36852). A pinned image makes runs reproducible and gives ui-visual a fixed renderer.

Enforced by: not yet enforced.

## ui-visual baselines come from the pinned CI image

<a id="adr-0386"></a>

One dedicated pull request re-renders every ui-visual baseline on the pinned CI image. From then on, baselines are adopted only from runs recorded in the Run Ledger: `scripts/ui-visual-baseline.mjs --run` takes a ledger run ID instead of an Actions run ID.

Why: the current baselines are GitHub-runner renders. Every case would exceed the 0.02% pixel threshold on our image, so a single reviewed re-baseline is cleaner than incremental drift.

Enforced by: not yet enforced.

## PR policy checks join the Merge Gate, and releases wait

<a id="adr-0387"></a>

The PR policy workflows become Merge Gate Verification Jobs: `pr-body`, `pr-provenance`, `pr-needs-human`, `regression-proof` and `pr-visual-evidence`. Each reads PR metadata in seconds.

`health`, `llm-e2e` and `dsh-canary` become Post-merge Verification or nightly jobs.

Release workflows stay out of scope: `npm-release`, `npm-prerelease-prepare`, `im-provider-release`, `links-cli-release`, `vrm-companion-release` and `readme-status`. They need signing and publishing credentials, and they will get their own trusted-job design later.

Why: policy checks are deterministic and nearly free, and a PR that breaks them can't be repaired by a revert after landing. Releases carry a different risk model and shouldn't be settled as a side effect of the gate.

Enforced by: not yet enforced.

## The gate writes nothing to GitHub while the org is flagged

<a id="adr-0388"></a>

While the org is flagged, the gate posts no comments or statuses. Results are read from the Run Ledger through a repository command such as `pnpm ci:status <pr>`. Once the Gate App exists, the gate posts only statuses or check runs, never PR comments.

Why: GitHub activity must stay low during review, and the ledger is the source of truth anyway (ADR-0398). With many agents opening PRs in parallel, a comment per run is noise.

Enforced by: not yet enforced.

## Cutover goes through a shadow period

<a id="adr-0389"></a>

Cutover has three steps:

1. **Shadow:** the new gate and Post-merge Verification run alongside the G15 stopgap on the same PRs, and their verdicts are compared.
2. **Cutover:** after 20 consecutive PRs with matching verdicts and no missed failure, merges follow the gate alone and the stopgap stops taking requests. Cutover also waits until the verifier input inventory (#5807) is complete and has passed an independent review. Until then the gate can miss a change to a verifier input. That is acceptable while the gate only shadows, but not once it decides merges.
3. **Retirement:** once Actions is reinstated, `verify.yml` loses its gate role, the Gate App is created and the ruleset is rebound.

Why: the judge is tested against known results before it is trusted. The ruleset changes last, so every earlier step can be rolled back.

Enforced by: not yet enforced.

## Agents pull results, and only Vain is notified

<a id="adr-0390"></a>

Agents read results themselves: `pnpm ci:wait <pr>` blocks until the run finishes, and `pnpm ci:status <pr>` reports the current state.

Two kinds of event go to a dedicated operations IM channel for Vain:

- a `needs-human` pull request waiting for Vain;
- a Post-merge Verification failure, with its revert or alert.

Nothing else is pushed anywhere.

Why: agents pull their own results, so nobody has to message their threads. Vain is interrupted only for a decision that is Vain's to make, or for a broken `main`.

Enforced by: not yet enforced.

## Post-merge Verification batches on main's tip and bisects

<a id="adr-0391"></a>

When `main` advances, Post-merge Verification runs on its current tip. At most one run is active at a time, and commits that land meanwhile are verified together in the next run.

When a deterministic check fails, the gate bisects between the last passing commit and the failing tip. It reruns only the failing checks, and names the first commit that fails them. Results that passed only on a rerun are ignored (ADR-0381).

Why: verifying the tip in batches keeps compute proportional to the number of runs, not to the number of landings, so landing more PRs doesn't multiply CI load. Bisection restores the per-commit attribution that batching gives up.

Enforced by: `scripts/gate/post-merge.mjs` and `scripts/test/gate-post-merge.test.mjs`. Bisection isn't enforced yet (#5760).

## Permission changes need Pre-merge Evidence

<a id="adr-0392"></a>

A pull request whose changes match the `needs-human` labeler paths can be queued only after the Run Ledger holds a passing M15 Team security suite result for the same head SHA. Those paths cover permissions, auth, roles, Team mode, pairing and Bot authority. The suite is `node scripts/e2e-team-security.mjs --launch --no-subscriptions`, using the OpenCode Go key only.

- **Pass:** the result must reach the suite's recorded baseline, currently 20 of 24 scenarios. An inconclusive scenario, such as a probe the model never ran, doesn't count as a pass.
- **Where it runs:** the reviewed head runs in a separate trusted environment with a budget-capped key. It never runs inside a Merge Gate container, and the Merge Gate itself stays deterministic and credential-free.
- **Who starts it:** a human or the coordinator, after review. A new push invalidates the evidence.

Why: a revert after landing can't undo a security exposure, so these checks can't wait for Post-merge Verification. This is the H tier's existing rule, made mechanical: never merge on CI alone; require evidence from the real runtime ([merge gate by task tier](../agents/model-tiers.md#merge-gate-by-task-tier)). Running reviewed code with a capped key confines the credential risk to the few PRs that need it.

Enforced by: not yet enforced.

## Development and CI share one Capacity Pool

<a id="adr-0393"></a>

Each machine's compute is one Capacity Pool of slots, shared by CI and development. The Merge Gate coordinator on G15 hands out Slot Leases for every machine.

- **Size.** Each machine has a total slot count, set from its cores and memory.
- **Floors.**
  - CI always keeps at least one slot. Development always keeps at least one, which covers implement subagents, Hosts and builds.
  - BEAR-PC also keeps headroom for Vain's everyday use.
  - The Mac mini also keeps headroom for iOS Simulator QA.
- **Borrowing.** The slots above the floors are elastic. When the oldest queued CI job has waited more than two minutes, CI borrows one idle development slot. A running development job is never pre-empted.
- **Returning.** CI returns a borrowed slot only after its queue has been empty for ten minutes. Because borrowing and returning use different thresholds, the pool doesn't flap.
- **Dispatching development work.** Before a coordinator dispatches an implement subagent, it asks the pool for a development lease and waits if none is free. When CI is idle, more development slots are free and more subagents can run.
- **Devices.** iOS and Android devices and simulators are separate slots. They exist only on the machine that has them: iOS on the Mac mini, Android on BEAR-PC.
- **Existing tools.** The existing `heavy` guards and the device reservation become clients of the pool, not separate mechanisms.
- **Priority.** When a slot frees up, waiting work takes it in this order: Merge Gate jobs, Post-merge Verification, development heavy work. On 2026-11-30, thin-gate lint waited 17 to 24 minutes behind post-merge jobs. Gate jobs still go through `heavy`: measured peaks were lint 6.1 GB, typecheck 5.3 GB, and format at 14.7 cores.

Why: CI loses time to queueing, not to slow machines. On 2026-11-29, #5779 spent about 35 of its 43.5 minutes waiting for a build slot, and a post-merge static stage waited 43 minutes. Fixed splits leave capacity idle on one side while the other side queues. Queue wait is the direct signal, where CPU load is only a proxy. Never pre-empting running work, and using separate borrow and return thresholds, keeps the pool stable. This needs no new machine, spending or approval.

Enforced by: not yet enforced.

## Capacity Pool clients fall back to local rules

<a id="adr-0394"></a>

Each machine's `heavy` guard and device reservation ask the coordinator for a Slot Lease, and wait at most five seconds for an answer. If no answer comes, they fall back to local mode: the machine's own floors and the existing `heavy` rules, with no borrowing.

When the coordinator comes back, clients rejoin on their next request, with no manual step.

While the coordinator is down, the Merge Gate stops. On restart, the coordinator reclaims every interrupted run, including one hidden behind a newer queue entry, and re-queues the PR in the same ledger event (ADR-0382). It first removes every job container left by an earlier run, even a finished one. Until then, landing falls back to Vain's admin bypass.

Why:

- A CI control-plane outage must never stop development.
- Local mode is the `heavy` behaviour that already runs everywhere, so the fallback is proven.
- A stopped gate only slows landing. It never admits unverified code.
- A standby coordinator would need another always-on machine.

Enforced by: not yet enforced.

## Dispatch checks capacity, and leases throttle the work

<a id="adr-0395"></a>

Before a coordinator dispatches an implement subagent, it runs `pnpm ci:capacity`. The command shows, for each machine:

- free development slots;
- the CI queue length;
- how many slots CI has borrowed.

The coordinator dispatches to the machine with the most free development slots. When none are free, it waits or dispatches only work that needs no heavy steps.

The throttle that actually binds is the Slot Lease. Every heavy step a subagent runs through `heavy` (builds, tests, Hosts) needs a development lease and queues until one is free. T3's dispatch mechanism doesn't change.

Why: checking first avoids starting subagents that would only queue. Leasing every heavy step still protects a machine when a dispatch decision was wrong or stale. Both layers use tools we already have, `heavy` plus one CLI command, and add no approval.

Enforced by: not yet enforced.

## Per-file checks see only changed files; whole-program checks reuse main's state

<a id="adr-0396"></a>

The Merge Gate sorts its checks into two kinds.

1. **Per-file checks.** A file's result depends only on that file. Format, most oxlint rules, source-policy and ui-rules are per-file. They check only the files the Candidate Commit changes against its base. A change to the check's own tool version, its configuration or the lockfile falls back to a full run.
2. **Whole-program checks.** A change can break a file it didn't touch. Typecheck, package boundaries and layer cycles, the CI Plan check and CLI parity are whole-program. They always run over the whole repository, but start from incremental state that Post-merge Verification computed on `main`: `.tsbuildinfo` and each tool's cache. PR runs only read that state. This is the task-output cache of ADR-0385.

Each per-file check needs a "these files only" mode in the repository, such as `pnpm lint --files <list>`. That is repository work, tracked as its own slice.

Why:

- An unchanged file's per-file result can't change when its tool and configuration didn't, so checking only changed files is safe and saves most of the work.
- Whole-program checks are where integration failures with `main` surface. The one real catch so far was the #5707 migration-ID collision, which spans two files. So they can't be narrowed, but incremental state makes them cheap.
- Writing that state only from `main` keeps the cache-poisoning boundary.

Enforced by: not yet enforced.

## Machines clean up after CI, and killed jobs are infrastructure failures

<a id="adr-0397"></a>

Every CI machine runs an hourly janitor. It removes only items older than 24 hours that no running process holds open:

- gate and CI work dirs;
- `bh-verify-*` directories under `/tmp`;
- stale git worktrees.

It logs every item it removes and never touches anything another lane is using.

Every `heavy` job records its memory cap and its peak in the step statistics. A job killed by earlyoom or by its cgroup is recorded with `exit=137`.

- **In the Merge Gate:** such a kill is an Infrastructure Failure, not a PR failure. The gate reruns the job once.
- **Repeated kills:** a step killed again and again gets a higher memory cap, or moves to a machine with more memory.

Why: on 2026-11-29 and 30, `/tmp` filled with leftover `bh-verify-*` directories, which made a script generator silently write an empty file. Root-owned work dirs outlived their runs, and builds waited 40 minutes on memory held by other processes. Nobody owned cleanup, and nothing told a killed job apart from a real failure. The janitor removes only expired, unused items, so it is safe to run unattended. Classifying kills keeps a busy machine from failing a correct PR.

Enforced by: not yet enforced.

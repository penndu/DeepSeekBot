# Delivery and verification decisions

These decisions cover how changes are verified and land on `main`: the Merge Gate, CI Plans, Verification Runs and the Run Ledger. The background research is in [self-hosted CI without GitHub Actions](../research/2026-11-29-self-hosted-ci.md).

## Self-hosted verification is the only Merge Gate

<a id="adr-0369"></a>

Self-hosted Verification Runs are the only Merge Gate for `main`, including after GitHub Actions is available again. `scripts/ci-plan.mjs` stays the single source of CI Plans. `.github/workflows/verify.yml` is retired as a gate and is not run in parallel as a second authority. GitHub keeps hosting the code, pull requests and review. The Run Ledger is the source of truth for results, and statuses or comments on GitHub are projections of it. The gate keeps working when GitHub cannot be written to.

Why: GitHub flagged the org on 2026-11-29 and Actions stopped creating runs, so every merge became an admin bypass. Two gates that can disagree, and two copies of the plan, cost more than one gate we run ourselves. Keeping the record outside GitHub means a GitHub outage blocks only the display of results, not the decision. Moving code hosting off GitHub is out of scope.

Enforced by: not yet enforced. The main ruleset (28312282) still requires `required` from GitHub Actions (integration 15368), so merges are admin bypasses until the ruleset points at the self-hosted reporter.

## The Candidate Commit is what lands on main

<a id="adr-0370"></a>

A Verification Run tests a Candidate Commit: the PR head merged onto the current tip of `main`. When the run passes, `main` is fast-forwarded to exactly that commit. If `main` moved after the Candidate Commit was made, a new Candidate Commit is made and verified before anything lands. `main` therefore only ever holds commits that passed their Verification Run.

Why: the stopgap tested "PR head plus `main` at time T" and merged later on a `main` that had moved, so nothing verified what actually landed. Our merge volume is far below the scale at which Anthropic gave up on a global merge lock in favour of post-merge testing and automated revert.

Enforced by: not yet enforced.

## Verification Jobs are deterministic

<a id="adr-0371"></a>

A program, not an agent, runs Verification Jobs and records their results. A job's result is its exit status and recorded output. Agents submit changes for verification, read results from the Run Ledger and diagnose failures. They never run the gate or report its outcome. Checks whose outcome can be inconclusive, such as live-model security scenarios, are not Verification Jobs and stay outside the Merge Gate.

Why: the stopgap runner was an LLM agent whose instructions had to forbid reporting passes it had not seen, and its results existed only as prose. Anthropic's published practice is to let scripts be the referee and to keep the generator separate from the evaluator.

Enforced by: not yet enforced.

## The CI orchestrator is ours

<a id="adr-0372"></a>

The CI orchestrator is BotHarness's own Node `.mjs` program on our own machines, not Buildkite, Woodpecker or another hosted CI. It keeps the established design of mature CI systems:

- Workers pull jobs from the coordinator over outbound connections.
- Every job runs in a fresh workspace with a timeout.
- Scarce capacity is modelled as named resource slots with limits.
- Retries are explicit and recorded.
- Every state change is written to the Run Ledger first.

`scripts/ci-plan.mjs` produces the CI Plan.

Why: the planner, the hardest part, already exists. Device slots, Windows and macOS workers, and a ledger we own (ADR-0369) are the parts ready-made tools handle worst. Buildkite would put the record of results with a third party, bill by active user, and add another provider that can suspend us. Woodpecker has no isolation on Windows and macOS. Buildkite stays the fallback if the in-house orchestrator's maintenance cost gets out of hand.

Enforced by: not yet enforced.

## PR events and an explicit command start Verification Runs

<a id="adr-0373"></a>

Every new head of an open pull request starts a PR Verification Run, which gives feedback before review. Approval puts the PR in the Merge Queue, which verifies and lands Candidate Commits (ADR-0370). Events reach the coordinator through webhooks to the reporter GitHub App. A periodic read-only poll of open pull requests reconciles missed events, and it is the only source while webhooks are unavailable. Agents and humans can also submit a PR with a repository command. The queue orders entries by rule: first in, first out, with a separate priority lane for reverts and hotfixes. Neither an agent nor a thread message reorders the queue.

Why: under the stopgap, any lane could message the runner thread, and the agent ordered requests by judgment. Uncoordinated agents flood shared queues. Webhooks can be dropped, so event-driven intake needs polling to reconcile.

Enforced by: not yet enforced.

## The Merge Gate advances main

<a id="adr-0374"></a>

When the Candidate Commit's Verification Run passes and the PR's tier review is satisfied, the Merge Gate fast-forwards `main` to that commit under its own dedicated identity. A `needs-human` PR additionally needs Vain's explicit approval, and agents can never give that approval. Humans and agents do not merge to `main` directly.

Why: only the gate can guarantee that `main` hasn't moved between verification and landing. A manual merge happens at a moment the gate never tested.

Enforced by: not yet enforced. Until the ruleset grants the gate identity, landing still needs an admin bypass.

## Scarce and nondeterministic checks run after merge

<a id="adr-0375"></a>

The Merge Gate runs the deterministic checks that fit in Linux containers within tens of minutes:

- static checks;
- affected tests;
- docs-site, e2e-smoke, ui-visual and confinement;
- mobile-export;
- the structural budgets of perf-budget.

Post-merge Verification runs on `main` after landing, and nightly:

- the full test suite;
- Android and iOS native builds and device tests;
- perf timing trends;
- live-model scenarios.

A failed Post-merge Verification opens a revert or raises an alert.

Why: devices and live models are scarce, and their outcomes can be noisy or inconclusive. Gating on them would stall the whole queue on one phone or one model call. This matches the existing defaults: iOS native tests are opt-in, and perf timing only warns.

Enforced by: not yet enforced.

## Candidate Commits are untrusted code

<a id="adr-0376"></a>

Every Candidate Commit is treated as untrusted, including commits written by our own agents.

- Verification Jobs receive no live-model, signing, release or deploy credentials.
- Linux jobs run in a fresh container that is discarded afterwards.
- Windows and macOS jobs run as a dedicated CI user, separate from development lanes.
- Checks that need credentials run only on commits already on `main`, outside the Merge Gate.

Why: agents can be prompt-injected, so the boundary belongs around access and actions, not around a model's instructions. Under the stopgap, PR code ran on a developer machine next to a live model key and other lanes' Hosts.

Enforced by: not yet enforced.

## A dedicated GitHub App is the Gate Identity

<a id="adr-0377"></a>

The Gate Identity is a dedicated GitHub App, "BotHarness Gate". It is the only identity that posts Merge Gate results and the only one that advances `main`. The ruleset's required check will be bound to the App's integration ID, and the App will be the ruleset's only bypass actor for landing.

While the org is flagged, the App is not created. The gate still queues, verifies and records. To land, Vain runs one command on Vain's own machine that pushes the verified Candidate Commit with Vain's admin token. The Run Ledger records each such landing as delegated.

Why: only a result from a pinned integration can't be faked by an agent's personal token. Creating an App is itself GitHub activity, and whether a flagged org can create one is unknown, so the App waits for the appeal outcome.

Enforced by: not yet enforced.

## The Run Ledger is signed SQLite with off-site exports

<a id="adr-0378"></a>

The Run Ledger is an append-only SQLite database on the coordinator. Each Verification Run record holds:

- the Candidate Commit and base SHAs;
- the CI Plan and each job's result;
- the machine, toolchain and lockfile hashes;
- pointers to the logs.

The coordinator signs every record. Signed JSONL exports go to R2 regularly. Logs are stored in R2 for 90 days.

Why: SQLite matches the Host's persistence technology and is easy to query. Signatures plus an off-site copy give the audit trail without SLSA L3 machinery. A Git branch would take hundreds of commits a day and collide with the CI Plan's tracked-file rules.

Enforced by: not yet enforced.

## Merge Gate jobs run in containers on our existing machines

<a id="adr-0379"></a>

Merge Gate jobs run in a fresh container per job, from a toolchain image pinned by digest, on machines we already own. No machine is added and nothing is rented.

- **G15:** the primary worker. CI has its own fixed slots there, separate from development lanes' `heavy` slots.
- **BEAR-PC (Windows):** a second worker that runs the same containers through Docker in WSL2.
- **Mac mini:** runs only the iOS work of Post-merge Verification.

Device work uses the existing device reservation. Rented ephemeral VMs, such as Boat through its API, are considered only if queue waits stay above a threshold.

Why: Vain decided against new spending. Pinned containers make results independent of the machine, including ui-visual font rendering. Pull-based workers (ADR-0372) make adding a machine a matter of starting a worker. Under the stopgap, the queue stalled because CI competed with development lanes for the same `heavy` slots, which fixed CI slots prevent.

Enforced by: not yet enforced.

## Stacked pull requests wait for their base

<a id="adr-0380"></a>

A pull request whose base branch is not `main` can't enter the Merge Queue until its base has landed. Until then, its PR Verification Run tests it merged onto its base branch. Once the base lands, the PR is retargeted to `main` and tested on `main`.

Why: the stopgap tested a stacked PR against `main`, which silently tested its parent too. A Candidate Commit must have exactly one source PR for ADR-0370 to hold.

Enforced by: not yet enforced.

## Flaky tests are recorded, and quarantined only by review

<a id="adr-0381"></a>

A test file that fails in a Merge Gate job is rerun once in place. If the rerun passes, the job passes and the Run Ledger records a Flake Event.

- A test that crosses a threshold, initially three Flake Events in seven days, gets an issue opened automatically.
- A test is quarantined only by a pull request that moves it to the non-gating quarantine list with a named owner. The system never quarantines a test on its own.
- Runs that passed only on a rerun are never used to decide which commit broke `main`.

Why: a single rerun absorbs most incidental failures at little cost, and "flaky reds start blocking merges" is the failure mode Anthropic names first. Automatic quarantine would quietly lower the gate. A pull request leaves a reviewed record.

Enforced by: not yet enforced.

## The coordinator runs on the CI machine

<a id="adr-0382"></a>

The coordinator and the Run Ledger run on the dedicated Linux CI machine, as a separate system user on the host. Only that user can read the Gate Identity's private key and the ledger signing key. Job containers never mount them. Our VPSs don't host CI.

Why: the CI machine is always on, and the coordinator is light, so it doesn't need a machine of its own. The VPSs serve the product and QA, and the largest is 2 vCPU / 4 GB. Isolation between keys and jobs comes from containers not seeing host files.

Enforced by: not yet enforced.

## The Merge Queue starts at speculative depth two

<a id="adr-0383"></a>

While the Candidate Commit at the head of the Merge Queue is verified, the next entry is verified speculatively on top of `main` plus the head entry. If the head entry fails, the second is re-verified on the new base. The queue doesn't batch. Depth or batching with bisection is revisited when the average queue wait exceeds one Verification Run's duration.

Why: a strictly serial queue lands at most one PR per run duration. Depth two roughly doubles throughput, and the logic stays simple. Batching with bisection adds the most complexity and waits for measured need.

Enforced by: not yet enforced.

## Post-merge failures revert deterministic breakage

<a id="adr-0384"></a>

When a deterministic Post-merge Verification fails, such as the full test suite, the gate opens a revert pull request in the priority lane. The revert goes through the Merge Gate and is reviewed as tier S. When a nondeterministic Post-merge Verification fails (devices, live models, perf trends), the gate raises an alert and opens an issue, and never reverts automatically.

Why: deterministic failures point to a commit, and reverting is the fastest way to restore `main`. Device and model failures are often environmental, so automatic reverts would remove good changes. A review still decides whether a revert lands.

Enforced by: not yet enforced.

## Caches are layered and only main writes them

<a id="adr-0385"></a>

CI caching has three layers:

1. **Toolchain image:** Node, pnpm, browsers and fonts are pinned by container image digest.
2. **pnpm store:** one per lockfile hash, mounted read-only into jobs.
3. **Task-output cache:** content-addressed and signed. It is self-hosted on the CI machine. A signature mismatch counts as a miss.

PR and Merge Queue jobs read the caches. Only Post-merge Verification on `main` writes them. Adopting a task runner for the task-output cache, and choosing which one, is a separate change that must show measured savings. Test selection stays with the CI Plan.

Why: content-addressed task caching with a trust boundary is the long-term practice for monorepos. Caches written by PR builds can be poisoned (CVE-2025-36852). Pinning the image makes runs reproducible and gives ui-visual a fixed renderer.

Enforced by: not yet enforced.

## ui-visual baselines come from the Merge Gate's image

<a id="adr-0386"></a>

One dedicated pull request re-renders every ui-visual baseline on the pinned CI image. From then on, baselines are adopted only from Verification Runs recorded in the Run Ledger: `scripts/ui-visual-baseline.mjs --run` takes a ledger run ID instead of an Actions run ID.

Why: the current baselines are GitHub-runner renders. Every case would exceed the 0.02% pixel threshold on our image, so a single reviewed re-baseline is cleaner than incremental drift.

Enforced by: not yet enforced.

## PR policy checks join the Merge Gate, and releases wait

<a id="adr-0387"></a>

The PR policy workflows become Verification Jobs in the Merge Gate: `pr-body`, `pr-provenance`, `pr-needs-human`, `regression-proof` and `pr-visual-evidence`. `health`, `llm-e2e` and `dsh-canary` become Post-merge or nightly verification. Release workflows (`npm-release`, `npm-prerelease-prepare`, `im-provider-release`, `links-cli-release`, `vrm-companion-release`, `readme-status`) stay out of scope. They need signing and publishing credentials and get their own trusted-job design later.

Why: policy checks read PR metadata deterministically, which is the same kind of verdict as tests. Releases carry a different risk model and shouldn't be settled as a side effect of the gate.

Enforced by: not yet enforced.

## The gate writes nothing to GitHub while the org is flagged

<a id="adr-0388"></a>

While the org is flagged, the gate posts no comments or statuses. Results are read from the Run Ledger through a repository command such as `pnpm ci:status <pr>`. Once the Gate App exists, the gate posts only statuses or check runs, never PR comments.

Why: GitHub activity must stay low during review, and the ledger is the source of truth anyway (ADR-0369). With many agents opening PRs in parallel, a comment per run is noise.

Enforced by: not yet enforced.

## Cutover goes through a shadow period

<a id="adr-0389"></a>

Cutover has three steps:

1. **Shadow:** the new gate and the G15 stopgap run on the same PRs, and their verdicts are compared.
2. **Cutover:** after 20 consecutive PRs with matching verdicts and no missed failure, merges follow the gate alone and the stopgap stops taking requests.
3. **Retirement:** once Actions is reinstated, `verify.yml` loses its gate role, the Gate App is created and the ruleset is rebound.

Why: the judge is tested against known results before it is trusted. The ruleset changes last, so every earlier step can be rolled back.

Enforced by: not yet enforced.

## Agents pull results, and only Vain is notified

<a id="adr-0390"></a>

Agents read results themselves: `pnpm ci:wait <pr>` blocks until the Verification Run finishes, and `pnpm ci:status <pr>` reports the current state. Two kinds of event go to a dedicated operations IM channel for Vain: a `needs-human` pull request waiting for Vain, and a Post-merge Verification failure with its revert or alert. Nothing else is pushed anywhere.

Why: when agents pull their own results, nobody has to message their threads. Vain should be interrupted only for a decision that is Vain's, or for a broken `main`.

Enforced by: not yet enforced.

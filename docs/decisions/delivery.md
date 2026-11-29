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

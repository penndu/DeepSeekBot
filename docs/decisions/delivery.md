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

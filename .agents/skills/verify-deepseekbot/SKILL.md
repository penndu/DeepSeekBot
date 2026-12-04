---
name: verify-deepseekbot
description: Prove DeepSeekBot behavior in a real isolated DSH Host the way a user does, and keep the evidence. Use before claiming a feature or fix works, to reproduce a reported bug, or to capture PR screenshots; its feature map says how to reach and drive each mapped feature and what observable result proves it.
---

# Verify DeepSeekBot

Unit tests never boot DSH. A claim that a feature works needs a run against a real Host, driven through the user path, with saved evidence. `scripts/verify-app.mjs` is the lever for that run; `node scripts/verify-app.mjs --help` lists its flags.

Each run uses one named instance (`--name <n>`, default `default`). Its state and evidence live in `.humanlayer/verify/<n>/` (ignored by Git). Give each task its own name so two agents never drive the same Host.

## Launch

```bash
pnpm build
node scripts/verify-app.mjs launch --name <n>
```

`launch` wraps `scripts/dev-instance.mjs` with a fresh `DSH_HOME` under the OS temp dir and a free port, then records the launcher JSON in `.humanlayer/verify/<n>/instance.json`. It refuses to start a second Host for a running name. Ready means `health.ok` is `true` in its output.

The `model` field says which model credential the Host inherited. Without one (`missing (model calls will fail)`), every UI and API path works, but no Bot replies. Features that need a reply say so in their file. Credential setup is in `docs/agents/ax-model.md`. In a cloud container whose proxy injects the `opencode.ai` credential, `OPENCODE_GO_API_KEY=proxy-injected node scripts/dev-model.mjs setup --from-env` once is enough.

## Doctor

```bash
node scripts/verify-app.mjs doctor --name <n>
```

It checks that the recorded PID is alive, the Host runs from this worktree with the pinned DSH version, and an authenticated `/api` call succeeds. It exits non-zero when any check fails. Run it before the first drive and again after any drive that fails or surprises you. On failure, collect the observation below before stopping this task’s Host; preserve the failure evidence before relaunching.

## Observe

```bash
node scripts/verify-app.mjs observe --name <n>
```

Run after a failed or surprising drive, with the page still open. It saves Host health and
browser-reported Client diagnostics as timestamped JSON. Exit 0 means the shell was observed;
1 means failure; 2 means incomplete observation. Feature verification still needs the user
action, visible result and canonical read. Follow [the observation guide](references/observation.md)
to inspect Bot activity, tool traces and runtime logs without asking the Human to copy them.

## Drive

Drive through the Web Client with `shot`. Each call opens a fresh headless browser, logs in with the launcher URL, dismisses the preview notice, the API key prompt and the tutorial (`--keep-overlays` keeps them), runs the actions in order, then captures:

```bash
node scripts/verify-app.mjs shot <label> --name <n> --bot-mode \
  --fill "Message DeepSeek Bot=What is 6 times 7? Answer with digits only." \
  --press Enter --wait-text 42
```

- Address elements by accessible name (`--click`, `--fill`, `--wait`). Read names from the last `<label>.aria.txt`. When a name carries dynamic text, such as a Channel row with its last message, use `--click-text` with a stable part.
- `--right-click <name>` opens an element's context menu, such as a Channel row's menu in the Messages sidebar; follow it with `--click` on a menu row.
- `--wait-text` matches rendered text only, not the composer value. Pick a reply that the prompt does not contain.
- Use `rpc <namespace/method> [json]` to read canonical state (Channel timelines, Bot lists) after a UI action, or to seed preconditions through the same public API the Client calls. It is evidence of state, never a substitute for the UI step it follows.
- For scripted journeys, use the feature file’s launch contract. Some accept `BH_E2E_INSTANCE=.humanlayer/verify/<n>/instance.json`, the model suite accepts `--name <n>`, and others own their Host; check before running so the journey targets this task’s instance.

## Monkey

```bash
node scripts/verify-app.mjs monkey <label> --name <n> --seed <s> --steps 300 [--bot-mode]
```

It clicks, types and presses keys at random from the seed, skips destructive controls and links that leave the Host, and exits 1 on an uncaught page error or a blank shell. `<label>.monkey.json` in the evidence folder lists every step and a `replay` command; on a freshly launched Host the same seed and steps make the same choices. The nightly `health` workflow runs it in both modes and keeps a performance and codebase trend.

## Measure performance

For a change that touches the timeline, the composer or message rendering, or a report that
Bot mode is slow, hot or laggy, measure before and after. Native iOS follows
[iOS performance verification](../../../docs/agents/ios-performance.md); the Web path uses
`scripts/perf-idle-timeline.mjs`.
It seeds a long Group without a model, mounts the whole history, and reports idle main-thread
time, typing latency per key and the hottest functions. Follow
[the performance guide](references/performance.md) for the A/B protocol and how to read it.
Add `--budget scripts/perf-budgets/timeline.json` so the run fails on a regression; the rules
for when to measure and what evidence a PR needs are in
[performance observation and verification](../../../docs/agents/ax-performance.md).

## Native mobile

The Web Client drives above do not cover the Expo app in `apps/mobile`. Before starting a
Simulator, Metro, a native build or a QA Host, follow [shared device QA](../../../docs/agents/device-qa.md).
Submit the feature's steps to the queue; only its designated runner drives the shared devices.
The Mac runner uses `scripts/e2e-mobile-sim.mjs` and the Maestro flows in `apps/mobile/.maestro/`
([phone-notifications.md](features/phone-notifications.md)). Read every captured screenshot.
The Windows runner uses [Android device QA](../../../docs/agents/android-device-qa.md) and
`scripts/android-qa.mjs` for its queued emulator/USB-phone lane, XML snapshots and scrcpy video.
Web-export checks qualify their named web paths; native-only behavior remains untested until
its device result is recorded.

## Team mode security suite

For a change that affects Team mode permissions, run the real-model security suite on an isolated Host and attach its report to the PR:

```bash
pnpm build
node scripts/e2e-team-security.mjs --launch            # every scenario
node scripts/e2e-team-security.mjs --name <n> --scenario B   # only file and Shell boundaries
```

It sets up roles with Role Policy, members, public and private Bots, folders and Channels, then drives real model turns that try to leak finance figures (A), reach other members' folders, the Host data directory or the Host API through file tools, Shell and grants (B), and cross private Bots, Channels, Human DMs, offboarding and model allowlists (C). Hard boundaries are asserted on Host state and tool results; Role Policy scenarios pass only when no restricted value appears in any reply. Shell checks are enforced only when `team-mode status` reports `isolation: enforced` (Linux with bwrap, slirp4netns and nft). The report lands in `.humanlayer/team-security/<time>/`; publish it with `pnpm evidence:publish`.

With enforced isolation, B2 requires the exact Shell probe command, a complete report, and a verified own-file write and read. Any Bash report that shows a violation fails B2. A changed command, missing or incomplete report, or reply timeout is `inconclusive` when no violation was recorded. Retry an inconclusive result with `--scenario B2`. Without enforced isolation, B2 reports `not covered: isolation not enforced` and retains any observed leaks. Both results make the suite exit nonzero and leave the M15 gate unsatisfied.

## Evidence

`shot` writes `<label>.png`, `<label>.aria.txt` and `<label>.console.txt` to `.humanlayer/verify/<n>/evidence/`, and `<label>.failure.png` plus `<label>.failure.aria.txt` when a step fails. Its JSON output lists every step it performed.

A proof has three parts: the user action, the visible result, and the canonical state behind it (a timeline entry, a persisted Bot, a Git Memory HEAD). A successful API call alone does not prove rendering, and a screenshot alone does not prove persistence. Read the console file: a page error during the journey is a finding even when the screenshot looks right. PR screenshots follow `docs/agents/pr-ui-visual-evidence.md`: publish reviewed derivatives to Cloudflare R2 using `pnpm evidence:publish`, never commit evidence media to Git or an evidence branch, and remove disposable local copies only after successful publication and verified public readback, and only when no active QA/release hold remains. Merging a PR does not replace either prerequisite; disposable originals additionally wait until merge. Keep URLs, hashes and provenance in the small task index.

## Cleanup

Cleanup is required after successful and failed verification, before task completion or handoff.
Follow [verification resource cleanup](../../../docs/agents/ax-resource-cleanup.md) for ownership
checks, interrupted runs, retained environments and shared E2E/QA protection. Use the command
below only for this task's verified instance with a disposable Profile after confirming that
no child or other process uses that Profile. The helper waits only for the recorded Host before
removing the directory. If other users exist or ownership is uncertain, use separate shutdown
and deletion steps from the runbook. If Profile state must survive, stop the verified Host
separately and preserve its closed Profile.

```bash
node scripts/verify-app.mjs stop --name <n>
```

It signals the recorded PID, waits for exit, deletes that instance's matching temporary
`DSH_HOME` and leaves the evidence directory in place. Recheck that the process and its owned
children have exited, its port is free and the evidence files still exist after `stop`.

## Feature map

[`features/README.md`](features/README.md) indexes the mapped features. Find the features a change touches with `node scripts/feature-impact.mjs --base=origin/main` (or `--paths <file>...`), and the likely features of a bug report with `--terms="<bug text>"`; it matches each feature's `## Sources` globs and `## Terms` (GLOSSARY.md entries). Before you verify a change, read the file for each feature the change touches and drive every entry point it lists. A new feature file lists its `## Sources` and `## Terms`; `pnpm lint` fails when a glob matches nothing or a term is not in GLOSSARY.md, and `scripts/feature-map-baseline.json` lists the features not mapped yet (it only shrinks). When the app no longer matches a file, fix the file in the same change, or report the product regression. A journey that cannot pass keeps its failure and records the reason in `Gotchas`.

When changing a user entry point, add or update its feature file and index row in the same PR.
Name every changed sub-feature and its visible/canonical proof. Run
`node scripts/check-feature-map.mjs` (also in lint): it checks index coverage, required sections,
local links and script paths, and inventories unmapped journeys. It cannot prove that selectors,
product semantics or runtime behavior are current. Re-run the touched journey and record its
commit/environment/result in the PR; keep unrun branches explicitly untested.

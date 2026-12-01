# Self-hosted Merge Gate

The Merge Gate checks a queued pull request's Candidate Commit and records the result in the Run Ledger. While the org is flagged, Vain lands each passing PR with a Delegated Landing. See [delivery decisions](../decisions/delivery.md) for why it works this way.

## Trusted client

Run the gate client from a dedicated clone that tracks `main`, never from a PR checkout. A PR checkout's own `package.json` and `scripts/` would run with your gate token and, when landing, with Vain's push rights, before the gate has checked anything.

```bash
git clone https://github.com/BotHarness/DeepSeekBot.git ~/.local/share/botharness-gate/client
git -C ~/.local/share/botharness-gate/client checkout --detach origin/main
alias gate='node ~/.local/share/botharness-gate/client/scripts/gate/cli.mjs'
```

Update that clone only to commits already on `main`. `gate land` rebuilds the Candidate Commit inside this clone, not in your current directory.

## Agents and coordinators

Set `BOTHARNESS_GATE_URL` to the coordinator's URL and `BOTHARNESS_GATE_TOKEN` to its token. The token can also go in `~/.config/botharness-gate/token`.

```bash
gate queue <pr> --sha <full head sha>   # after review; agents never queue needs-human PRs
gate wait <pr>                             # exits 0 when the Candidate Commit passed
gate status <pr> [--json]
```

- **Queueing is the approval.** Queue only a reviewed head. A new push drops the entry.
- **The PR must target `main`.** A stacked PR waits until its base has landed.
- **Reverts go first.** `--lane priority` is reserved for reverts.
- **Only same-repository writers.** The gate refuses PRs from forks, PRs whose author isn't an owner, member or collaborator, and PRs whose origin it can't establish. Those go through Vain.
- **Verifier changes go through Vain.** The gate drops PRs that change:
  - a `package.json` field that could change which tool a check runs, including scripts and dependencies;
  - the lockfile, workspace file, `patches/` or `.npmrc`;
  - lint, format or typecheck configuration or ignore files;
  - a TypeScript declaration file (`.d.ts`, `.d.mts`, `.d.cts`), because `skipLibCheck` leaves it unchecked while it decides how other files check;
  - check baselines;
  - any file listed in `scripts/gate/verifier-inventory.json`, or imported by one.

  The gate reads all of these rules from `main`, not from the PR.

- **`unresolved verifier input` drops every PR.** A drop reason that starts this way means the gate can't trace a check on `main`. Fix `main`. Requeueing doesn't help.
- **Keep the inventory current.** A script that a check imports with a static path needs no entry: the gate traces it. If the inventory test reports an unlisted file, run `node scripts/gate/verifier-inventory.mjs --write` and then `--check`, with an up-to-date `origin/main`. Add new policy data files to `inputs` by hand. Add to `records` only with Vain's approval.
- **After upgrading oxlint, oxfmt, TypeScript or pnpm:** run `pnpm lint`, `pnpm format:check` and `pnpm typecheck`, each with its own log, under `strace -f -qq -y -s 4096 -e trace=%file,%process,fchdir -o <log>` in the gate image, in a checkout at `/w/repo`. Run `git status` there first, or git rereads files it just checked out and the audit lists them. Then run `node scripts/gate/verifier-inventory.mjs --strace /w/repo <log>...`. It fails on any configuration lookup that no rule guards, and on a relative lookup whose directory the log doesn't show.
- **Guardrail paths go through Vain.** The gate drops a PR that touches human merge guardrail paths (the `oneWayDoor` areas in `scripts/ci-plan.mjs`, including the gate itself) or carries `needs-human`. Pre-merge Evidence (#5772) will let permission changes through once it exists. Until then, Vain lands them the existing way.

The gate runs `pnpm install --frozen-lockfile`, lint, format check and typecheck. It stops at the first failure, and `ci:status` prints that job's last lines. Tests, build and the rest of the CI Plan aren't part of the gate; they run in [Post-merge Verification](#post-merge-verification).

## Landing (Vain)

Land from a clean checkout on any of Vain's machines, as Vain's own account and never the gate user, with `BOTHARNESS_GATE_URL=http://100.109.214.2:7468`. Vain's existing GitHub login supplies the push rights. Run the command only when Vain asks for that PR to land:

```bash
gate land <pr>
```

1. The command rebuilds the Candidate Commit locally from the recorded base, head and date.
2. It refuses to push if the rebuilt commit's SHA differs from the verified one.
3. It asks the coordinator to re-check eligibility right before pushing. The PR must still be open, target `main`, have the same head, come from a writer, and carry no `needs-human` label. A window of seconds remains between that check and the push. Then it pushes the commit to `main` with `--force-with-lease` on the verified base, so the push fails if `main` moved. Then it asks the coordinator to record the Delegated Landing. The coordinator records it only after confirming that GitHub's `main` contains the commit. A lost receipt is reconciled within a minute.
4. If the client's fetch shows that `main` moved after the check, it re-queues the PR, waits for the new run, and lands that one. If `main` moves after that fetch, the push lease is rejected and `land` exits with an error. Run `gate land <pr>` again.

## Coordinator (Mac mini)

The coordinator runs inside a colima Linux VM on the Mac mini. The VM belongs to the macOS user `botharness-gate`. Inside it, the coordinator is the systemd unit `botharness-gate.service`, running as the Linux user `gate`. The gate's files are in `/srv/botharness-gate`: the clone, work dirs, pnpm store, ledger and tokens. That path is a bind mount, by the systemd unit `srv-botharness-gate.mount`, of the VM's 100 GB data disk (`/mnt/lima-colima/botharness-gate`). The gate service waits for that mount. Keep them off the virtiofs mount: with the worktree and store on virtiofs, the same run took 178 s instead of 64 s.

- **Listening.** The VM service listens on `127.0.0.1:7468`. The LaunchDaemon `ai.botharness.gate.forward` forwards the Mac mini's Tailscale address, `100.109.214.2:7468`, to it. Never bind the VM service to `0.0.0.0`: colima would then publish the port on every host interface, including the LAN.
- **Redeploy.** Run `sudo -u botharness-gate /usr/local/libexec/botharness-gate-redeploy <40-hex sha>`. It needs no password. The script fetches with the gate's read-only token inside the VM, checks out the SHA and restarts the service. Nothing else in the gate setup is password-free.
- **New machine.**
  1. Build the job image with `docker build -t botharness-gate:local scripts/gate`.
  2. Copy [`gate.example.json`](../../scripts/gate/gate.example.json) and point `repo` at a clone the gate owns.
  3. Run `node scripts/gate/cli.mjs serve --config <file>` as an unprivileged user in the `docker` group.
  4. Expose the service over Tailscale only.

## Shared dependency cache

Every run on a worker shares one pnpm store: the host directory `pnpmStoreDir`, which defaults to `pnpm-store` next to `workDir`. The gate user owns it. It is a plain directory, not a Docker named volume, because Docker creates named volumes owned by root and the unprivileged job user couldn't write into one. The dependency inputs are `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `patches/`, `.npmrc`, `.pnpmfile.cjs`, `.corepack.env` and the `packageManager` field of `package.json`. Jobs always use the pnpm baked into the image: Corepack is disabled and `pnpm_config_manage_package_manager_versions=false`, so a PR's `packageManager` can't select another executable.

1. **Install, code-free.** `install` is the only job that mounts a store. It runs `pnpm install --frozen-lockfile --prefer-offline --ignore-scripts --ignore-pnpmfile --config.package-import-method=copy --config.side-effects-cache=false`. No project or dependency code runs, so pnpm is the only process that writes the store. `node_modules` gets copies, not links into the store. After the first run on a lockfile, the store already has every tarball. When the dependency set matches main, install also passes --config.minimum-release-age=0: main already passed the release-age check for exactly these versions, and re-asking the registry cost 21 to 45 seconds per run.
2. **Later jobs mount no store.** lint, format and typecheck run the Candidate Commit's code without the store.
3. **PRs that change dependencies.** If a PR changes any dependency input, that run gets a private store directory, deleted after the run. Only `main`'s dependency set goes into the shared store.

Dependency lifecycle scripts (node-pty, esbuild, puppeteer and others) don't run in the gate. lint, format and typecheck don't need them. Post-merge Verification runs them on `main`.

Why not a read-only mount: pnpm 12 keeps the store index in SQLite (`v11/index.db`). SQLite can't open it through a `:ro` bind mount, so pnpm treats the store as empty and downloads again.

Why sharing is safe:

- While the store is mounted, nothing runs except pnpm.
- A PR shares the store only when its dependency set is `main`'s.
- pnpm keys and verifies every tarball by its integrity hash.

Job containers run as the gate's own user, with the toolchain baked into the image (`COREPACK_HOME=/opt/corepack`), so files in the checkout stay removable by the gate.

To reset a corrupted store, delete the directory as the gate user. The next run refills it:

```bash
rm -rf /srv/botharness-gate/pnpm-store
```

To warm a new worker, start any run.

Every job runs in a fresh container with only `CI=1` in its environment. Lint, format and typecheck also mount the worktree and its git metadata read-only, so parallel checks can't change the tree another check is reading, and every result describes the recorded Candidate Commit. Lint, format and typecheck containers also run with `--network none`: they have nothing to download, so an accidental reinstall fails at once instead of running lifecycle scripts, and PR code in those jobs can't reach the network. No model keys, tokens or ledger files are mounted.

The gate reads PR state and fetches the repository with a read-only fine-grained token (`githubTokenFile`, Contents and Pull requests read-only, this repository only). git receives it through `GIT_CONFIG_*` environment variables, never argv. Without a token it reads anonymously, which works only while GitHub serves the repository publicly. The gate writes nothing to GitHub.

## Post-merge Verification

When the config has a `postMerge` section, the coordinator fetches `main` every minute and verifies its tip. At most one run is active. Commits that land during a run are verified together in the next one. The range starts at the last commit that passed, so a failing job stays selected until it passes.

```bash
gate status main   # last verified commit, failing jobs and the latest run; exits 1 while jobs fail
```

```json
"postMerge": {
  "image": "botharness-post-merge:local",
  "jobs": ["build", "tests", "docs-site", "e2e-smoke", "mobile-export"],
  "limits": { "cpus": 4, "memory": "8g", "cpu-shares": 256 },
  "opsAlert": { "kind": "discord", "urlFile": "/srv/botharness-gate/ops-webhook" }
}
```

- **Jobs.** The run installs dependencies, runs the build scripts that `allowBuilds` permits, and writes the CI Plan for the range with `scripts/gate/post-merge-plan.mjs`, taken from the tested commit. Every selected job gets a ledger record. A selected job that isn't in `jobs`, or that the gate has no command for (`android-native` and `private-relay`), is recorded as skipped. **A pass says nothing about a skipped job.** `gate status main` lists the jobs a pass covers and the selected ones that weren't run. Enabling another job verifies the whole tree again.
- **Image.** Build it after the gate image: `docker build -t botharness-post-merge:local -f scripts/gate/Dockerfile.post-merge scripts/gate`. It adds Chromium, which tests with a real browser need. Both images use the Node version in `.node-version`, pinned by digest: on Node 24.22.3 27 tests failed because `fs.cp` changed.
- **Enable a job only where it works.** The five jobs above passed in this image. `ui-visual` waits for re-rendered baselines (#5764). `confinement` fails because a container can't create the namespaces it needs. `perf-budget` hasn't been tried.
- **Limits.** `limits` becomes `docker run` flags. Keep `cpu-shares` low so that Merge Gate jobs win when both run.
- **Failures.** A failing job sends one alert. The same job alerts again only after a pass. A failed install, a killed job (exit 125 or 137) or a gate error isn't a failure of `main`: the run retries after 5 and 10 minutes and alerts after the third time on the same commit.
- **Alerts.** `kind` is `discord`, `slack` or `lark`. Keep the webhook URL in a file only the gate user can read. Without `opsAlert`, alerts go to the service log. An alert that fails to send is retried every minute, even after a later commit passes. A crash between sending and recording an alert sends it twice. Nothing is posted to GitHub. A failed fetch of `main` only goes to the service log.

Post-merge jobs run merged code with network access and a writable worktree. They mount no store, tokens or ledger. Their only environment is `CI=1` and the values in `POST_MERGE_JOBS`.

# Self-hosted Merge Gate

The Merge Gate checks a queued pull request's Candidate Commit and records the result in the Run Ledger. While the org is flagged, Vain lands each passing PR with a Delegated Landing. See [delivery decisions](../decisions/delivery.md) for why it works this way.

## Agents and coordinators

Set `BOTHARNESS_GATE_URL` to the coordinator's URL and `BOTHARNESS_GATE_TOKEN` to its token. The token can also go in `~/.config/botharness-gate/token`.

```bash
pnpm ci:queue <pr> --sha <full head sha>   # after review; agents never queue needs-human PRs
pnpm ci:wait <pr>                          # exits 0 when the Candidate Commit passed
pnpm ci:status <pr> [--json]
```

- **Queueing is the approval.** Queue only a reviewed head. A new push drops the entry.
- **The PR must target `main`.** A stacked PR waits until its base has landed.
- **Reverts go first.** `--lane priority` is reserved for reverts.

The gate runs `pnpm install --frozen-lockfile`, lint, format check and typecheck. It stops at the first failure, and `ci:status` prints that job's last lines. Tests, build and the rest of the CI Plan aren't part of the gate; they run in Post-merge Verification.

## Landing (Vain)

Land on G15, as Vain's own account and never the gate user, from a clean checkout. Vain's existing GitHub login supplies the push rights. Run the command only when Vain asks for that PR to land:

```bash
pnpm ci:land <pr>
```

1. The command rebuilds the Candidate Commit locally from the recorded base, head and date.
2. It refuses to push if the rebuilt commit's SHA differs from the verified one.
3. It fast-forward pushes the commit to `main` and records the Delegated Landing.
4. If `main` moved after the check, it re-queues the PR, waits for the new run, and lands that one.

## Coordinator (G15)

The coordinator runs as its own system user. Only that user can read the token file and the ledger.

1. Build the job image: `docker build -t botharness-gate:local scripts/gate`.
2. Copy [`gate.example.json`](../../scripts/gate/gate.example.json) and point `repo` at a clone the gate owns.
3. Start the coordinator: `node scripts/gate/cli.mjs serve --config <file>`.
4. Expose it to the other machines over Tailscale only, never on a public interface.

## Shared dependency cache

Every run on a worker shares one pnpm store, the Docker volume `pnpmStoreVolume`. The volume defaults to `botharness-gate-pnpm-store`.

1. **Prefetch, writable.** Before the jobs, the coordinator copies only `pnpm-lock.yaml`, `pnpm-workspace.yaml` and `patches/` from the Candidate Commit into a scratch directory. It runs `pnpm fetch --ignore-pnpmfile` there with the store writable. That step downloads only the packages the store doesn't have, and it runs no project code.
2. **Install, read-only.** The `install` job mounts the store read-only and runs `pnpm install --frozen-lockfile --offline`, so it never touches the network or the store.

Why sharing is safe:

- pnpm keys every package by its integrity hash and verifies each tarball against it. A PR's lockfile can add packages to the store, but it can't change what an existing hash resolves to.
- PR code never runs with the store writable.

To reset a corrupted store, remove the volume. The next run refills it:

```bash
docker volume rm botharness-gate-pnpm-store
```

To warm a new worker, start any run.

Every job runs in a fresh container with only `CI=1` in its environment. No model keys, tokens or ledger files are mounted.

The gate reads PR state and fetches the repository with a read-only fine-grained token (`githubTokenFile`, Contents and Pull requests read-only, this repository only). git receives it through `GIT_CONFIG_*` environment variables, never argv. Without a token it reads anonymously, which works only while GitHub serves the repository publicly. The gate writes nothing to GitHub.

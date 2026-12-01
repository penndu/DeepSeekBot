import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir, hostname, userInfo } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { delegatedLanding, gateClient, GateClientError, waitFor } from './client.mjs';
import { classify } from '../ci-plan.mjs';
import { webhookAlert } from './alert.mjs';
import { createGate } from './coordinator.mjs';
import { readOnlyGitHub } from './github.mjs';
import { removeStrayContainers } from './jobs.mjs';
import { openLedger } from './ledger.mjs';
import { createPostMerge } from './post-merge.mjs';
import { latestRun } from './queue.mjs';
import { createGateServer, workLoop } from './server.mjs';

const CLIENT_REPO = resolve(import.meta.dirname, '..', '..');

const USAGE = `Usage: node scripts/gate/cli.mjs <command>
  queue <pr> --sha <head> [--lane priority]   Put a reviewed PR in the Merge Queue
  status <pr> [--json]                          Show the PR's queue entry and latest run
  status main [--json]                          Show Post-merge Verification of main
  wait <pr> [--timeout <minutes>] [--json]      Block until the PR's run settles
  land <pr>                                     Delegated Landing of a passed Candidate Commit
  serve --config <file>                         Run the coordinator and its worker loop
Client settings: BOTHARNESS_GATE_URL and BOTHARNESS_GATE_TOKEN (or ~/.config/botharness-gate/token).`;

function tokenFrom(file) {
  return readFileSync(file, 'utf8').trim();
}

function clientFromEnv() {
  const url = process.env.BOTHARNESS_GATE_URL;
  if (!url) throw new GateClientError('config', 'Set BOTHARNESS_GATE_URL to the coordinator URL');
  const token =
    process.env.BOTHARNESS_GATE_TOKEN ??
    tokenFrom(join(homedir(), '.config', 'botharness-gate', 'token'));
  return gateClient({ url, token });
}

function identity() {
  return process.env.BOTHARNESS_GATE_CLIENT ?? `${userInfo().username}@${hostname()}`;
}

export function describe(entry) {
  if (!entry) return 'Not queued.';
  const run = latestRun(entry);
  const lines = [`PR #${entry.pr} ${entry.status} (head ${entry.sha.slice(0, 12)}, ${entry.lane})`];
  if (entry.reason) lines.push(`Reason: ${entry.reason}`);
  if (entry.paths?.length) lines.push(`Paths: ${entry.paths.join(', ')}`);
  if (run) {
    lines.push(`Run ${run.runId}: candidate ${run.candidate ?? 'none'} on main ${run.base}`);
    for (const job of run.jobs) {
      lines.push(
        `  ${job.exit === 0 ? 'pass' : 'FAIL'}  ${job.name}  ${Math.round(job.ms / 1000)}s`,
      );
    }
    const failed = run.jobs.find((job) => job.exit !== 0);
    if (failed) lines.push('', `First lines from ${failed.name}:`, failed.excerpt);
  }
  return lines.join('\n');
}

export function describeMain(state) {
  if (!state?.run) return 'Post-merge Verification has not run.';
  const { run } = state;
  const lines = [
    `main last verified ${state.lastVerified ?? 'never'}`,
    `Verified jobs: ${state.verifiedJobs.join(', ') || 'none'}; selected but not run: ${state.notRun.join(', ') || 'none'}`,
    `main last checked ${state.lastChecked ?? 'never'}`,
    state.failing.length > 0 ? `Failing: ${state.failing.join(', ')}` : 'Failing: none',
    `Run ${run.runId}: ${run.verdict ?? 'running'} on ${run.head} since ${run.base ?? 'the beginning'}`,
  ];
  if (run.reason) lines.push(`Reason: ${run.reason}`);
  if (run.plan) lines.push(`Plan: ${run.plan.tests} tests; ${run.plan.reason}`);
  for (const job of run.jobs) {
    const result = job.skipped ? 'skip' : job.exit === 0 ? 'pass' : 'FAIL';
    const detail = job.skipped ?? `${Math.round(job.ms / 1000)}s`;
    lines.push(`  ${result}  ${job.name}  ${detail}`);
  }
  for (const job of run.jobs.filter(({ exit }) => exit))
    lines.push('', `Last lines from ${job.name}:`, job.excerpt);
  return lines.join('\n');
}

function postMergeFrom(config, shared, onError) {
  if (!config) return undefined;
  const { kind, urlFile } = config.opsAlert ?? {};
  return createPostMerge({
    ...shared,
    image: config.image ?? shared.image,
    enabled: config.jobs ?? [],
    limits: config.limits,
    onError,
    alert: kind
      ? webhookAlert({ kind, url: tokenFrom(urlFile) })
      : async (text) => process.stdout.write(`Ops alert: ${text}\n`),
  });
}

async function serve(configFile) {
  const config = JSON.parse(readFileSync(configFile, 'utf8'));
  const repo = resolve(config.repo);
  const ledger = openLedger(resolve(config.ledger));
  const githubToken = config.githubTokenFile ? tokenFrom(config.githubTokenFile) : undefined;
  const shared = {
    ledger,
    repo,
    fetchToken: githubToken,
    storeDir: resolve(config.pnpmStoreDir ?? join(dirname(resolve(config.workDir)), 'pnpm-store')),
    runner: config.runner ?? 'docker',
    image: config.image,
    workDir: resolve(config.workDir),
    logDir: resolve(config.logDir),
  };
  const gate = createGate({
    ...shared,
    github: readOnlyGitHub({ repository: config.repository, token: githubToken }),
    humanArea: (path) => classify(path)?.oneWayDoor,
  });
  const report = (error) => process.stderr.write(`${error.stack}\n`);
  if ((config.runner ?? 'docker') === 'docker') removeStrayContainers();
  const postMerge = postMergeFrom(config.postMerge, shared, report);
  postMerge?.recoverInterrupted();
  const recovered = gate.recoverInterrupted();
  if (recovered.length > 0)
    process.stdout.write(`Re-queued interrupted runs: ${recovered.join(', ')}\n`);
  setInterval(() => {
    try {
      gate.reconcileLandings();
    } catch (error) {
      report(error);
    }
  }, 60_000).unref();
  const server = createGateServer({ gate, token: tokenFrom(config.tokenFile), postMerge });
  server.listen(config.listen.port, config.listen.host);
  process.stdout.write(`Merge Gate listening on ${config.listen.host}:${config.listen.port}\n`);
  await Promise.all([
    workLoop(gate, { onError: report }),
    postMerge && workLoop(postMerge, { idleMs: 60_000, onError: report }),
  ]);
}

async function main(argv) {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      sha: { type: 'string' },
      lane: { type: 'string', default: 'normal' },
      json: { type: 'boolean', default: false },
      timeout: { type: 'string', default: '60' },
      config: { type: 'string' },
    },
  });
  const [command, prText] = positionals;
  const pr = Number(prText);
  const print = (entry) =>
    process.stdout.write(`${values.json ? JSON.stringify(entry, null, 2) : describe(entry)}\n`);
  if (command === 'serve') return serve(values.config);
  if (command === 'status' && prText === 'main') {
    const state = await clientFromEnv().main();
    process.stdout.write(`${values.json ? JSON.stringify(state, null, 2) : describeMain(state)}\n`);
    return state?.failing.length > 0 ? 1 : 0;
  }
  if (!['queue', 'status', 'wait', 'land'].includes(command) || !Number.isInteger(pr)) {
    process.stdout.write(`${USAGE}\n`);
    return 2;
  }
  const client = clientFromEnv();
  if (command === 'queue')
    print(await client.queue({ pr, sha: values.sha, lane: values.lane, by: identity() }));
  if (command === 'status') print(await client.status(pr));
  if (command === 'wait') {
    const entry = await waitFor(client, pr, { timeoutMs: Number(values.timeout) * 60_000 });
    print(entry);
    return entry?.status === 'passed' || entry?.status === 'landed' ? 0 : 1;
  }
  if (command === 'land') {
    const push = (sha, base) =>
      execFileSync(
        'git',
        ['push', `--force-with-lease=refs/heads/main:${base}`, 'origin', `${sha}:refs/heads/main`],
        {
          cwd: CLIENT_REPO,
          stdio: 'inherit',
          windowsHide: true,
        },
      );
    print(await delegatedLanding({ client, repo: CLIENT_REPO, pr, by: identity(), push }));
  }
  return 0;
}

if (resolve(process.argv[1] ?? '') === import.meta.filename) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      process.stderr.write(`${error.code ? `${error.code}: ` : ''}${error.message}\n`);
      process.exitCode = 1;
    },
  );
}

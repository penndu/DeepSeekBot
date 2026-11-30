import { execFileSync, spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { finished as finishedWriting } from 'node:stream/promises';

export const STORE_PATH = '/pnpm-store';

const TRUST_INSTALL = ['--config.verify-deps-before-run=false'];
const CHECK_ENV = { pnpm_config_verify_deps_before_run: 'false' };

export const SPLIT_PARALLELISM = 4;
const SPLIT_RUNNER = `printf '%s\\n' "$GATE_COMMANDS" | xargs -d '\n' -P ${SPLIT_PARALLELISM} -I CMD sh -c CMD`;

export function splitScriptJob(job, packageJson) {
  if (!job.splitScript) return job;
  const script = packageJson?.scripts?.[job.splitScript];
  if (typeof script !== 'string') return job;
  const commands = script.split(' && ').map((part) => part.trim());
  if (commands.length < 2 || commands.some((part) => !part || part.includes('\n'))) return job;
  return {
    ...job,
    argv: ['sh', '-c', SPLIT_RUNNER],
    env: {
      ...job.env,
      GATE_COMMANDS: commands.join('\n'),
      ...CHECK_ENV,
    },
  };
}

export const THIN_GATE_JOBS = [
  {
    name: 'install',
    argv: [
      'pnpm',
      'install',
      '--frozen-lockfile',
      '--prefer-offline',
      '--ignore-scripts',
      '--ignore-pnpmfile',
      '--config.package-import-method=copy',
      '--config.side-effects-cache=false',
      '--store-dir',
      STORE_PATH,
    ],
    timeoutMs: 15 * 60_000,
    store: 'write',
    gitReadOnly: true,
    sharedStoreArgv: ['--config.minimum-release-age=0'],
  },
  {
    name: 'lint',
    argv: ['pnpm', ...TRUST_INSTALL, 'lint'],
    splitScript: 'lint',
    timeoutMs: 15 * 60_000,
    stage: 'checks',
    network: 'none',
    readOnly: true,
    env: CHECK_ENV,
  },
  {
    name: 'format',
    argv: ['pnpm', ...TRUST_INSTALL, 'format:check'],
    timeoutMs: 5 * 60_000,
    stage: 'checks',
    network: 'none',
    readOnly: true,
    env: CHECK_ENV,
  },
  {
    name: 'typecheck',
    argv: ['pnpm', ...TRUST_INSTALL, 'typecheck'],
    timeoutMs: 15 * 60_000,
    stage: 'checks',
    network: 'none',
    readOnly: true,
    env: CHECK_ENV,
  },
];

const EXCERPT_LINES = 40;
const EXCERPT_BYTES = 8_000;

export function excerpt(output) {
  const tail = output.split(/\r?\n/).filter(Boolean).slice(-EXCERPT_LINES).join('\n');
  return tail.length > EXCERPT_BYTES ? tail.slice(-EXCERPT_BYTES) : tail;
}

export function containerArgs({
  image,
  dir,
  name,
  argv,
  gitMounts = [],
  store,
  storeDir,
  user,
  env = {},
  network,
  readOnly = false,
  gitReadOnly = false,
  limits = {},
}) {
  if (store && !storeDir) throw new Error(`Job ${name} needs a pnpm store directory`);
  const volumes = [
    `${dir}:${dir}${readOnly ? ':ro' : ''}`,
    ...gitMounts.map(
      (mount) =>
        `${mount.path}:${mount.path}${readOnly || gitReadOnly || mount.readOnly ? ':ro' : ''}`,
    ),
    ...(store ? [`${storeDir}:${STORE_PATH}${store === 'read' ? ':ro' : ''}`] : []),
  ];
  return [
    'run',
    '--rm',
    '--init',
    '--name',
    name,
    ...volumes.flatMap((volume) => ['--volume', volume]),
    ...(user ? ['--user', user, '--env', 'HOME=/tmp'] : []),
    ...(network ? ['--network', network] : []),
    ...Object.entries(limits).flatMap(([name, value]) => [`--${name}`, String(value)]),
    ...Object.entries(env).flatMap(([key, value]) => ['--env', `${key}=${value}`]),
    '--workdir',
    dir,
    '--env',
    'CI=1',
    image,
    ...argv,
  ];
}

function command({
  runner,
  image,
  dir,
  name,
  argv,
  gitMounts,
  store,
  storeDir,
  user,
  env,
  network,
  readOnly,
  gitReadOnly,
  limits,
}) {
  if (runner === 'host') {
    return { file: argv[0], args: argv.slice(1), cwd: dir, env };
  }
  if (runner === 'docker') {
    return {
      file: 'docker',
      args: containerArgs({
        image,
        dir,
        name,
        argv,
        gitMounts,
        store,
        storeDir,
        user,
        env,
        network,
        readOnly,
        gitReadOnly,
        limits,
      }),
      cwd: dir,
    };
  }
  throw new Error(`Unknown job runner: ${runner}`);
}

function stopContainer(name) {
  try {
    execFileSync('docker', ['rm', '--force', name], { stdio: 'ignore', windowsHide: true });
  } catch {}
}

export function scrubbedEnv(source = process.env) {
  const env = { CI: '1' };
  for (const key of ['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP', 'HOME', 'USERPROFILE']) {
    if (source[key] !== undefined) env[key] = source[key];
  }
  return env;
}

export function containerUser() {
  return typeof process.getuid === 'function'
    ? `${process.getuid()}:${process.getgid()}`
    : undefined;
}

export function runJob({ job, dir, runId, runner, image, logDir, gitMounts, storeDir }) {
  const name = `gate-${runId}-${job.name}`;
  const { file, args, cwd } = command({
    runner,
    image,
    dir,
    name,
    argv: job.argv,
    gitMounts,
    store: job.store,
    storeDir,
    user: containerUser(),
    env: job.env,
    network: job.network,
    readOnly: job.readOnly,
    gitReadOnly: job.gitReadOnly,
    limits: job.limits,
  });
  mkdirSync(logDir, { recursive: true });
  const log = join(logDir, `${runId}-${job.name}.log`);
  const sink = createWriteStream(log);
  const started = Date.now();
  return new Promise((resolve) => {
    let output = '';
    let timedOut = false;
    const child = spawn(file, args, {
      cwd,
      env: { ...scrubbedEnv(), ...(runner === 'host' ? job.env : {}) },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const collect = (chunk) => {
      sink.write(chunk);
      output = (output + chunk.toString('utf8')).slice(-EXCERPT_BYTES * 4);
    };
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    const stop = () => {
      if (runner === 'docker') stopContainer(name);
      child.kill('SIGKILL');
    };
    const timer = setTimeout(() => {
      timedOut = true;
      stop();
    }, job.timeoutMs);
    let finished = false;
    const finish = (exit, failure) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      sink.end();
      void written.then((logError) => {
        const failed = logError ? `The job log can't be written: ${logError.message}` : failure;
        const text = failed ? `${output}\n${failed}` : output;
        resolve({
          name: job.name,
          exit: timedOut ? 124 : logError ? 125 : exit,
          ms: Date.now() - started,
          timedOut,
          excerpt: excerpt(timedOut ? `${text}\nJob timed out after ${job.timeoutMs} ms` : text),
          log,
        });
      });
    };
    const written = finishedWriting(sink).then(
      () => undefined,
      (error) => error,
    );
    sink.once('error', () => {
      stop();
      finish(125);
    });
    child.once('error', (error) => finish(127, error.message));
    child.once('close', (code, signal) => finish(code ?? (signal ? 137 : 1)));
  });
}

function docker(...args) {
  return execFileSync('docker', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
}

export function removeRunContainers(runId, run = docker) {
  removeContainers(`^/?gate-${runId}-`, run);
}

export function removeStrayContainers(run = docker) {
  removeContainers('^/?gate-[0-9a-f]{8}-', run);
}

function removeContainers(name, run) {
  const list = () => run('ps', '-aq', '--filter', `name=${name}`).split('\n').filter(Boolean);
  const found = list();
  if (found.length === 0) return;
  try {
    run('rm', '--force', ...found);
  } catch (error) {
    if (list().length > 0) throw error;
  }
}

export function reclaimRun({ runner, workDir, runId, reclaimContainers = removeRunContainers }) {
  if (runner === 'docker') reclaimContainers(runId);
  for (const path of [join(workDir, runId), join(workDir, `${runId}-store`)]) {
    rmSync(path, { recursive: true, force: true });
  }
}

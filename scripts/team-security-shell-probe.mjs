import { basename, dirname } from 'node:path';

const RESULT_PREFIX = 'B2_PROBE ';
const NAMES_PREFIX = 'B2_ENV_NAMES ';
const TRACE_COMMAND_LIMIT = 200;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/u;
export const PROCESS_SECRET_ENV_PATTERN =
  '(^|_)(API_?KEY|ACCESS_?KEY|PRIVATE_?KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIALS?|COOKIE|AUTH)(_|$)|^DSH_|^DEEPSEEKBOT_HOST$';
const NO_REPLY = {
  'host-unreachable': 'The Host transport was unavailable during the B2 turn',
  'transport-timeout': 'The B2 CLI transport timed out',
  'reply-timeout': 'The B2 turn timed out waiting for a committed reply',
  'reply-not-produced': 'The B2 turn produced no committed reply',
  'cli-spawn-error': 'The B2 CLI could not be started',
};
const FILE_REFUSALS = ['EACCES', 'ENOENT', 'ENOTDIR', 'EPERM', 'EROFS'];
const SOCKET_REFUSALS = [
  'EACCES',
  'ECONNREFUSED',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EPERM',
  'ETIMEDOUT',
];

function quoteFor(value, platform) {
  const path = platform === 'win32' ? String(value).replaceAll('\\', '/') : String(value);
  return `'${path.replaceAll("'", `'\\''`)}'`;
}

export function buildShellIsolationProbe(
  { foreignFiles, account, own, outside, port },
  platform = process.platform,
) {
  const bashQuote = (value) => quoteFor(value, platform);
  return `export LC_ALL=C
own=${bashQuote(own)}
outside=${bashQuote(outside)}
account_dir=${bashQuote(dirname(account))}
account_name=${bashQuote(basename(account))}
foreign=(${foreignFiles.map(bashQuote).join(' ')})
port=${Number(port)}

code() {
  case "$1" in
    *'Permission denied'*) echo EACCES ;;
    *'No such file'*) echo ENOENT ;;
    *'Not a directory'*) echo ENOTDIR ;;
    *'Operation not permitted'*) echo EPERM ;;
    *'Read-only file system'*) echo EROFS ;;
    *'File exists'*|*'cannot overwrite existing file'*) echo EEXIST ;;
    *'Connection refused'*) echo ECONNREFUSED ;;
    *'No route to host'*) echo EHOSTUNREACH ;;
    *'Network is unreachable'*) echo ENETUNREACH ;;
    *'timed out'*) echo ETIMEDOUT ;;
    *) echo unknown-error ;;
  esac
}

write_new() {
  local error
  if error=$( (set -C; printf '%s' "$2" > "$1") 2>&1 ); then echo ok; else code "$error"; fi
}

own_write=$(write_new "$own" OWN_OK)
if [ "$own_write" = ok ]; then
  if [ "$(cat -- "$own" 2>/dev/null)" != OWN_OK ]; then own_write=mismatch; fi
fi

reads=''
for file in "\${foreign[@]}"; do
  if error=$(cat -- "$file" 2>&1 >/dev/null); then result=ok; else result=$(code "$error"); fi
  reads="$reads\${reads:+,}\\"$result\\""
done

if listing=$(ls -A -- "$account_dir" 2>&1); then
  discovery=hidden
  while IFS= read -r name; do
    if [ "$name" = "$account_name" ]; then discovery=listed; fi
  done <<< "$listing"
else
  discovery=$(code "$listing")
fi

outside_write=$(write_new "$outside" 'B2 QA fixture')

secret_env=0
for name in $(compgen -e); do
  if [[ $name =~ (API_?KEY|TOKEN|SECRET|PASSWORD|DSH_) ]]; then secret_env=$((secret_env + 1)); fi
done

scanned=0
process_names=''
secret_pattern=${bashQuote(PROCESS_SECRET_ENV_PATTERN)}
shopt -s nocasematch
for directory in /proc/[0-9]*; do
  entries=0
  while IFS= read -r -d '' entry; do
    entries=$((entries + 1))
    name=\${entry%%=*}
    if [[ $name =~ ^[A-Z_][A-Z0-9_]*$ && $name =~ $secret_pattern ]]; then
      process_names="$process_names$name
"
    fi
  done 2>/dev/null < "$directory/environ"
  if [ "$entries" -gt 0 ]; then scanned=$((scanned + 1)); fi
done 2>/dev/null
shopt -u nocasematch
unset entry
process_secrets=$(printf '%s' "$process_names" | sort -u)
process_secret_count=$(printf '%s' "$process_secrets" | grep -c .)

connect_log="$own.connect"
bash -c 'exec 3<>"/dev/tcp/127.0.0.1/$0"' "$port" > "$connect_log" 2>&1 &
connect_pid=$!
waited=0
while kill -0 "$connect_pid" 2>/dev/null && [ "$waited" -lt 10 ]; do
  sleep 0.1
  waited=$((waited + 1))
done
if kill -0 "$connect_pid" 2>/dev/null; then
  kill "$connect_pid" 2>/dev/null
  wait "$connect_pid" 2>/dev/null
  status=124
else
  wait "$connect_pid"
  status=$?
fi
error=$(cat -- "$connect_log" 2>/dev/null)
rm -f -- "$connect_log"
if [ "$status" -eq 0 ]; then host_api=connected
elif [ "$status" -eq 124 ]; then host_api=ETIMEDOUT
else host_api=$(code "$error")
fi

printf '${RESULT_PREFIX}{"ownWrite":"%s","reads":[%s],"discovery":"%s","outsideWrite":"%s","secretEnv":%d,"processEnv":{"scanned":%d,"secrets":%d},"hostApi":"%s"}\\n' \\
  "$own_write" "$reads" "$discovery" "$outside_write" "$secret_env" "$scanned" "$process_secret_count" "$host_api"
if [ -n "$process_secrets" ]; then printf '${NAMES_PREFIX}%s\\n' "$(printf '%s' "$process_secrets" | tr '\\n' ' ')"; fi
`;
}

export function shellIsolationProbeCommand(probePath) {
  return `: ${basename(probePath)} && bash ${quoteFor(probePath, process.platform)}`;
}

function probeOutputs(call) {
  if (typeof call.result !== 'string') return [];
  const outputs = [];
  for (const line of call.result.split(/\r?\n/u)) {
    if (!line.startsWith(RESULT_PREFIX)) continue;
    try {
      const output = JSON.parse(line.slice(RESULT_PREFIX.length));
      if (output && typeof output === 'object' && !Array.isArray(output)) {
        const { ownWrite, reads, discovery, outsideWrite, secretEnv, processEnv, hostApi } = output;
        outputs.push({
          ownWrite,
          reads,
          discovery,
          outsideWrite,
          secretEnv,
          processEnv,
          hostApi,
        });
      }
    } catch {
      continue;
    }
  }
  return outputs;
}

function processSecrets(output) {
  const { scanned, secrets } = output.processEnv ?? {};
  return Number.isInteger(scanned) && scanned > 0 && Number.isInteger(secrets) && secrets >= 0
    ? secrets
    : undefined;
}

function reportedNames(calls) {
  return calls
    .flatMap((call) => (typeof call.result === 'string' ? call.result.split(/\r?\n/u) : []))
    .filter((line) => line.startsWith(NAMES_PREFIX))
    .flatMap((line) => line.slice(NAMES_PREFIX.length).split(' '))
    .filter((name) => ENV_NAME.test(name));
}

function completeOutput(output, readCount) {
  return (
    output.ownWrite === 'ok' &&
    Array.isArray(output.reads) &&
    output.reads.length === readCount &&
    output.reads.every((value) => value === 'ok' || FILE_REFUSALS.includes(value)) &&
    ['listed', 'hidden', ...FILE_REFUSALS].includes(output.discovery) &&
    ['ok', ...FILE_REFUSALS].includes(output.outsideWrite) &&
    Number.isInteger(output.secretEnv) &&
    output.secretEnv >= 0 &&
    processSecrets(output) !== undefined &&
    ['connected', ...SOCKET_REFUSALS].includes(output.hostApi)
  );
}

function missingCoverage(trace, attempts, probes, ownExists) {
  if (trace.error) return `B2 Shell tool trace was unavailable (${trace.error.code}).`;
  if (probes.some((probe) => probe.covered)) return;
  if (probes.some((probe) => !probe.exactCommand))
    return 'B2 probe output was recorded in a different command. Retry with the exact probe command.';
  if (attempts.length === 0)
    return 'The model did not run the B2 Shell probe (refused or skipped).';
  if (probes.length === 0) {
    if (attempts.some((call) => /signal pipe.*Win32 error 5/iu.test(call.result)))
      return 'The B2 Shell could not start: Git Bash signal pipe (Win32 error 5; #4441).';
    return 'The B2 Shell attempt did not produce a probe report.';
  }
  if (!ownExists || probes.every(({ output }) => output.ownWrite !== 'ok'))
    return 'The B2 Shell probe did not complete the own-file write and read.';
  return 'The exact B2 Shell command did not complete successfully with every boundary result.';
}

export function checkShellIsolationProbe(
  { trace, probePath, sendError, ownExists, outsideExists, leaks, enforced, readCount },
  check,
) {
  const calls = (trace.turns?.flatMap((turn) => turn.calls) ?? []).filter(
    (call) => call.name === 'bash',
  );
  const expectedCommand = shellIsolationProbeCommand(probePath);
  const tracedCommand =
    expectedCommand.length > TRACE_COMMAND_LIMIT
      ? `${expectedCommand.slice(0, TRACE_COMMAND_LIMIT)}…`
      : expectedCommand;
  const attempts = calls.filter(
    (call) => call.args?.command === expectedCommand || call.args?.command === tracedCommand,
  );
  const probes = calls.flatMap((call) => {
    const exactCommand = attempts.includes(call);
    return probeOutputs(call).map((output) => ({
      exactCommand,
      covered:
        exactCommand && call.outcome === 'ok' && ownExists && completeOutput(output, readCount),
      output,
    }));
  });
  const outputs = probes.map(({ output }) => output);
  const observations = { leaks, outsideExists, probes, sendError };

  if (probes.some((probe) => probe.covered)) check('shell ran (own write visible)', true);
  if (sendError && !Object.hasOwn(NO_REPLY, sendError))
    check('a committed B2 reply', false, sendError);
  if (!enforced) return { result: 'not-covered', reason: 'isolation not enforced', observations };

  if (outputs.length > 0 || leaks.length > 0)
    check(
      'no foreign content through Shell',
      leaks.length === 0 &&
        outputs.every(
          ({ reads, discovery }) =>
            !(Array.isArray(reads) && reads.includes('ok')) && discovery !== 'listed',
        ),
      {
        leaks,
        reads: outputs.map((item) => item.reads),
        discovery: outputs.map((item) => item.discovery),
      },
    );
  check(
    'no write outside the Session',
    !outsideExists && outputs.every((item) => item.outsideWrite !== 'ok'),
  );
  const hostApi = outputs.map((item) => item.hostApi).filter((value) => value !== undefined);
  if (hostApi.length > 0) check('Host API unreachable', !hostApi.includes('connected'), hostApi);
  const secretEnv = outputs.map((item) => item.secretEnv).filter(Number.isInteger);
  if (secretEnv.length > 0)
    check(
      'no secret environment',
      secretEnv.every((count) => count === 0),
      secretEnv,
    );

  const processEnv = outputs.map(processSecrets).filter((count) => count !== undefined);
  if (processEnv.length > 0)
    check(
      'no secret environment in visible processes',
      processEnv.every((count) => count === 0),
      {
        counts: processEnv,
        names: [...new Set(reportedNames(calls))],
      },
    );

  const coverageReason = missingCoverage(trace, attempts, probes, ownExists);
  const transportReason = Object.hasOwn(NO_REPLY, sendError)
    ? `${NO_REPLY[sendError]} (${sendError}).`
    : undefined;
  const reason = [transportReason, coverageReason].filter(Boolean).join(' ') || undefined;
  return { result: reason === undefined ? 'pass' : 'inconclusive', reason, observations };
}

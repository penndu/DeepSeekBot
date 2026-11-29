import { execFileSync } from 'node:child_process';

export function readOnlyGitHub({ repository, cwd }) {
  return {
    pull(pr) {
      const raw = execFileSync(
        'gh',
        [
          'api',
          `repos/${repository}/pulls/${pr}`,
          '--jq',
          '{state, head: .head.sha, baseRef: .base.ref, labels: [.labels[].name]}',
        ],
        { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true },
      );
      return JSON.parse(raw);
    },
  };
}

const API = 'https://api.github.com';

export function readOnlyGitHub({ repository, token, fetchImpl = fetch }) {
  const headers = {
    accept: 'application/vnd.github+json',
    'user-agent': 'botharness-merge-gate',
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  };
  return {
    async pull(pr) {
      const response = await fetchImpl(`${API}/repos/${repository}/pulls/${pr}`, { headers });
      if (!response.ok) throw new Error(`GitHub returned ${response.status} for PR #${pr}`);
      const pull = await response.json();
      return {
        state: pull.state,
        head: pull.head.sha,
        baseRef: pull.base.ref,
        labels: pull.labels.map((label) => label.name),
        fork:
          !pull.head.repo?.full_name ||
          !pull.base.repo?.full_name ||
          pull.head.repo.full_name !== pull.base.repo.full_name,
        authorAssociation: pull.author_association ?? null,
      };
    },
  };
}

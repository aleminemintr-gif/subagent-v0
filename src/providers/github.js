import { toProject } from './normalize.js';

/**
 * Lists an account's repositories and reports them as projects. Read-only.
 * A token is optional for public repositories and raises the rate limit.
 */
export function githubProvider(options = {}, { name = 'github' } = {}) {
  const owner = options.owner;
  if (!owner) throw new Error(`provider "${name}": github provider needs options.owner`);
  const token = options.token || null;
  const limit = Math.min(Number(options.limit || 100), 100);
  const base = options.apiBase || 'https://api.github.com';

  return {
    name,
    type: 'github',
    async collect({ timeoutMs }) {
      const headers = {
        accept: 'application/vnd.github+json',
        'user-agent': 'subagent-v0',
        'x-github-api-version': '2022-11-28',
      };
      if (token) headers.authorization = `Bearer ${token}`;
      const url = `${base}/users/${encodeURIComponent(owner)}/repos?per_page=${limit}&sort=pushed`;
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) throw new Error(`GitHub returned ${res.status} for ${owner}`);
      const repos = await res.json();
      if (!Array.isArray(repos)) throw new Error('GitHub response was not a list');
      return repos.map((repo) =>
        toProject(
          {
            name: repo.name,
            status: repo.archived ? 'degraded' : 'ok',
            url: repo.html_url,
            updated_at: repo.pushed_at,
            detail: repo.description || null,
            private: repo.private,
            language: repo.language,
            stars: repo.stargazers_count,
          },
          { source: name },
        ),
      );
    },
  };
}

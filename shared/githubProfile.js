// =============================================================================
// Shared GitHub profile fetcher — Express backend + Cloudflare Worker
// =============================================================================

const getUtcDateKey = (value) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
};

const shiftUtcDate = (date, days) => {
  const shifted = new Date(date);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted;
};

const calculateCurrentActivityStreak = (repos) => {
  const activeDates = new Set(
    repos
      .map((repo) => getUtcDateKey(repo.pushed_at || repo.updated_at))
      .filter(Boolean)
  );

  if (activeDates.size === 0) return 0;

  let cursor = new Date();
  let cursorKey = getUtcDateKey(cursor);

  if (!activeDates.has(cursorKey)) {
    cursor = shiftUtcDate(cursor, -1);
    cursorKey = getUtcDateKey(cursor);
  }

  let streak = 0;
  while (activeDates.has(cursorKey)) {
    streak += 1;
    cursor = shiftUtcDate(cursor, -1);
    cursorKey = getUtcDateKey(cursor);
  }

  return streak;
};

/**
 * Accepts a username, @handle, or full github.com URL and returns the login.
 */
export const cleanGitHubUsername = (input) => {
  if (typeof input !== 'string') return '';
  return input
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/^@/, '')
    .split('/')[0]
    .trim();
};

/**
 * Fetches user profile and repository data from the GitHub public API.
 * Works in Node 22+ and in Cloudflare Workers (global fetch).
 *
 * @param {string} username - GitHub username
 * @param {string|null} [token] - Optional BYOK token
 */
export const fetchGitHubProfile = async (username, token = null) => {
  const headers = {
    'User-Agent': 'Career-Pilot-App',
    Accept: 'application/vnd.github.v3+json',
  };

  const envToken = typeof process !== 'undefined' ? process.env?.GITHUB_TOKEN : null;
  const effectiveToken = token || envToken;
  if (effectiveToken && typeof effectiveToken === 'string' && effectiveToken.trim()) {
    const cleanToken = effectiveToken.trim();
    headers.Authorization =
      cleanToken.startsWith('Bearer ') || cleanToken.startsWith('token ')
        ? cleanToken
        : `Bearer ${cleanToken}`;
  }

  const profileResponse = await fetch(`https://api.github.com/users/${username}`, { headers });
  if (!profileResponse.ok) {
    if (profileResponse.status === 404) {
      const err = new Error('GitHub user not found. Check the username and try again.');
      err.status = 404;
      throw err;
    }
    if (profileResponse.status === 403 || profileResponse.status === 429) {
      const err = new Error(
        'GitHub API rate limit exceeded. Please try again later or add a GitHub Personal Access Token in Settings.'
      );
      err.status = 429;
      throw err;
    }
    if (profileResponse.status === 401) {
      const err = new Error('Invalid or expired GitHub token. Please verify your GitHub token.');
      err.status = 401;
      throw err;
    }
    const err = new Error(
      `GitHub API error (${profileResponse.status}): ${profileResponse.statusText}`
    );
    err.status = profileResponse.status;
    throw err;
  }
  const profile = await profileResponse.json();

  const reposResponse = await fetch(
    `https://api.github.com/users/${username}/repos?sort=updated&per_page=100`,
    { headers }
  );
  let repos = [];
  if (reposResponse.ok) {
    const repoData = await reposResponse.json();
    if (Array.isArray(repoData)) repos = repoData;
  }

  const sourceRepos = repos.filter((repo) => repo && !repo.fork);

  const processedRepos = [...sourceRepos]
    .sort((a, b) => (b.stargazers_count || 0) - (a.stargazers_count || 0))
    .slice(0, 6)
    .map((repo) => ({
      name: repo.name || '',
      description: repo.description || '',
      url: repo.html_url || '',
      language: repo.language || null,
      stars: repo.stargazers_count || 0,
      updatedAt: repo.updated_at || null,
    }));

  const languages = {};
  sourceRepos.forEach((repo) => {
    if (repo.language) languages[repo.language] = (languages[repo.language] || 0) + 1;
  });

  const topLanguages = Object.entries(languages)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([lang]) => lang);

  const totalStars = sourceRepos.reduce((sum, repo) => sum + (repo.stargazers_count || 0), 0);

  return {
    username: profile.login,
    name: profile.name || profile.login,
    bio: profile.bio || '',
    company: profile.company || '',
    location: profile.location || '',
    email: profile.email || '',
    blog: profile.blog || '',
    avatar_url: profile.avatar_url,
    public_repos: profile.public_repos || 0,
    followers: profile.followers || 0,
    url: profile.html_url,
    totalRepos: profile.public_repos || 0,
    totalStars,
    currentStreak: calculateCurrentActivityStreak(sourceRepos),
    topRepositories: processedRepos,
    topLanguages,
  };
};

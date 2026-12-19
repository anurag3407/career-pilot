import axios from 'axios';
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';

const GITHUB_API_BASE = 'https://api.github.com';
const DEFAULT_CONCURRENCY = 5;
const MAX_REQUEST_ATTEMPTS = 2;
const DEFAULT_RETRY_MS = 60_000;
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_TIMER_MS = 2_147_483_647;

const getGitHubHeaders = (token) => {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28'
  };

  if (token) {
    headers.Authorization = `token ${token}`;
  }

  return headers;
};

const getHeader = (headers, name) => {
  if (!headers) return undefined;
  if (typeof headers.get === 'function') return headers.get(name);
  const key = Object.keys(headers).find((key) => key.toLowerCase() === name);
  return key === undefined ? undefined : headers[key];
};

const quotaExhausted = (headers) =>
  String(getHeader(headers, 'x-ratelimit-remaining')).trim() === '0';

const parseRetryAfter = (headers, now) => {
  const value = getHeader(headers, 'retry-after');
  if (value == null || String(value).trim() === '') return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - now) : null;
};

const getRetryDelay = (headers, now = Date.now()) => {
  const delays = [];
  const retryAfter = parseRetryAfter(headers, now);
  if (retryAfter !== null) delays.push(retryAfter);

  if (quotaExhausted(headers)) {
    const reset = Number(getHeader(headers, 'x-ratelimit-reset'));
    if (Number.isFinite(reset) && reset > 0) {
      delays.push(Math.max(1000, reset * 1000 - now));
    } else {
      delays.push(DEFAULT_RETRY_MS);
    }
  }

  return delays.length ? Math.max(...delays) : DEFAULT_RETRY_MS;
};

const isRateLimitResponse = (response) => {
  if (response?.status === 429) return true;
  if (response?.status !== 403) return false;
  return quotaExhausted(response.headers) ||
    parseRetryAfter(response.headers, Date.now()) !== null ||
    /secondary rate limit|rate limit exceeded|abuse detection/i.test(response.data?.message || '');
};

// Keep the five-request cap global, while isolating rate-limit pauses by credential.
class RequestQueue {
  constructor(concurrency = DEFAULT_CONCURRENCY) {
    this.concurrency = concurrency;
    this.activeCount = 0;
    this.queue = [];
    this.pausedUntil = new Map();
    this.resumeTimer = null;
  }

  enqueue(key, task) {
    return new Promise((resolve, reject) => {
      this.queue.push({ key, task, resolve, reject });
      this.dequeue();
    });
  }

  dequeue() {
    if (this.resumeTimer !== null) {
      clearTimeout(this.resumeTimer);
      this.resumeTimer = null;
    }

    const now = Date.now();
    for (const [key, resetAt] of this.pausedUntil) {
      if (resetAt <= now) this.pausedUntil.delete(key);
    }

    while (this.activeCount < this.concurrency && this.queue.length) {
      const index = this.queue.findIndex(({ key }) => !this.pausedUntil.has(key));
      if (index === -1) break;

      const [{ task, resolve, reject }] = this.queue.splice(index, 1);
      this.activeCount += 1;

      Promise.resolve()
        .then(task)
        .then(resolve, reject)
        .finally(() => {
          this.activeCount -= 1;
          this.dequeue();
        });
    }

    // Only wait for the earliest queued credential to become eligible.
    if (this.activeCount < this.concurrency && this.queue.length) {
      const nextReset = this.queue.reduce(
        (earliest, { key }) => Math.min(earliest, this.pausedUntil.get(key) ?? now),
        Infinity
      );
      this.resumeTimer = setTimeout(() => {
        this.resumeTimer = null;
        this.dequeue();
      }, Math.min(Math.max(0, nextReset - Date.now()), MAX_TIMER_MS));
    }
  }

  pauseUntil(key, resetTimestampMs) {
    const previous = this.pausedUntil.get(key) || 0;
    this.pausedUntil.set(key, Math.max(previous, resetTimestampMs));
    this.dequeue();
  }
}

export class RateLimitError extends Error {
  constructor(retryAfter, cause) {
    super(`GitHub rate limit hit. Retry after ${retryAfter}s`, { cause });
    this.name = 'RateLimitError';
    this.retryAfter = retryAfter;
    this.response = cause?.response;
    this.config = cause?.config;
  }
}

const requestQueue = new RequestQueue(DEFAULT_CONCURRENCY);

const executeRequestWithRetry = async (key, requestFn) => {
  for (let attempt = 1; attempt <= MAX_REQUEST_ATTEMPTS; attempt += 1) {
    try {
      // Retries enter the same queue, rather than bypassing a credential's pause.
      return await requestQueue.enqueue(key, async () => {
        try {
          const response = await requestFn();
          if (quotaExhausted(response.headers)) {
            const now = Date.now();
            requestQueue.pauseUntil(key, now + getRetryDelay(response.headers, now));
          }
          return response;
        } catch (error) {
          if (!isRateLimitResponse(error?.response)) throw error;
          const now = Date.now();
          const waitMs = getRetryDelay(error.response.headers, now);
          requestQueue.pauseUntil(key, now + waitMs);
          throw new RateLimitError(Math.ceil(waitMs / 1000), error);
        }
      });
    } catch (error) {
      if (!(error instanceof RateLimitError) || attempt === MAX_REQUEST_ATTEMPTS) {
        throw error;
      }
    }
  }
};

const fetchGitHubResource = async (path, token, options = {}) => {
  const { headers: customHeaders, auth, ...restOptions } = options;
  const headers = axios.AxiosHeaders.concat(getGitHubHeaders(token), customHeaders);
  // Axios auth takes precedence. Resolve it once for both the queue and the request.
  if (auth) {
    const credentials = `${auth.username || ''}:${auth.password || ''}`;
    headers.set('Authorization', `Basic ${Buffer.from(credentials).toString('base64')}`, true);
  }

  // Do not retain raw credentials in the rate-limit state.
  const key = createHash('sha256')
    .update(String(headers.get('Authorization') || 'anonymous'))
    .digest('hex');
  const timeout = Number.isFinite(restOptions.timeout) && restOptions.timeout >= 1
    ? restOptions.timeout
    : REQUEST_TIMEOUT_MS;

  const requestFn = async () => {
    const url = `${GITHUB_API_BASE}${path}`;
    const response = await axios.get(url, {
      ...restOptions,
      headers,
      timeout
    });

    return {
      status: response.status,
      data: response.data,
      headers: response.headers
    };
  };

  return executeRequestWithRetry(key, requestFn);
};

const groupRepoRequests = async (owner, repo, token) => {
  const repoPath = `/repos/${owner}/${repo}`;
  const languagesPath = `/repos/${owner}/${repo}/languages`;
  const readmePath = `/repos/${owner}/${repo}/readme`;

  const requests = [
    fetchGitHubResource(repoPath, token),
    fetchGitHubResource(languagesPath, token),
    fetchGitHubResource(readmePath, token, { headers: { Accept: 'application/vnd.github.v3.raw' } })
  ];

  const [repoResult, languagesResult, readmeResult] = await Promise.allSettled(requests);

  return {
    owner,
    repo,
    repoData: repoResult.status === 'fulfilled' ? repoResult.value.data : null,
    languages: languagesResult.status === 'fulfilled' ? languagesResult.value.data : null,
    readme: readmeResult.status === 'fulfilled' ? readmeResult.value.data : null,
    errors: [repoResult, languagesResult, readmeResult]
      .filter((result) => result.status === 'rejected')
      .map((result) => {
        const error = result.reason;
        return {
          message: error?.message || 'Unknown GitHub error',
          status: error?.response?.status,
          path: error?.config?.url
        };
      })
  };
};

const batchRepoScans = async (repos = [], token) => {
  const scans = repos.map(({ owner, repo }) => groupRepoRequests(owner, repo, token));
  const results = await Promise.allSettled(scans);

  return results.map((result, index) => {
    if (result.status === 'fulfilled') {
      return result.value;
    }

    const { owner, repo } = repos[index] || {};
    return {
      owner,
      repo,
      repoData: null,
      languages: null,
      readme: null,
      errors: [{ message: result.reason?.message || 'Batch failure', status: result.reason?.response?.status, path: null }]
    };
  });
};

export default {
  fetchGitHubResource,
  groupRepoRequests,
  batchRepoScans,
  RateLimitError
};

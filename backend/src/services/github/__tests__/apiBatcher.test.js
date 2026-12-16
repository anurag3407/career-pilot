import assert from 'node:assert/strict';
import { test } from 'node:test';
import axios from 'axios';

const load = (name) => import('../apiBatcher.js?' + name);
const ok = (data = {}, headers = {}) => ({ status: 200, data, headers });
const failure = (status, headers = {}, message = 'Request failed') =>
  Object.assign(new Error(message), {
    response: { status, headers, data: { message } },
    config: { url: 'https://api.github.com/test' }
  });

test('limits concurrent GitHub requests to five and drains the queue', async (t) => {
  const { default: api } = await load('concurrency');
  let active = 0;
  let peak = 0;
  t.mock.method(axios, 'get', async () => {
    peak = Math.max(peak, ++active);
    await new Promise((resolve) => setImmediate(resolve));
    active--;
    return ok();
  });
  await Promise.all(Array.from({ length: 15 }, (_, i) => api.fetchGitHubResource('/' + i)));
  assert.equal(peak, 5);
});

test('resumes a paused queue automatically and respects Retry-After', { timeout: 5000 }, async (t) => {
  const { default: api } = await load('retry');
  let calls = 0;
  const start = Date.now();
  t.mock.method(axios, 'get', async () => {
    if (++calls === 1) throw failure(429, { 'retry-after': '0.05' });
    return ok();
  });
  await api.fetchGitHubResource('/retry');
  assert.equal(calls, 2);
  assert.ok(Date.now() - start >= 45);
});

test('pauses dispatch after a successful response exhausts quota', { timeout: 5000 }, async (t) => {
  const { default: api } = await load('quota');
  let calls = 0;
  t.mock.method(axios, 'get', async () => {
    if (++calls === 1) return ok({}, {
      'x-ratelimit-remaining': '0',
      'x-ratelimit-reset': String(Math.ceil(Date.now() / 1000))
    });
    return ok();
  });
  await api.fetchGitHubResource('/first');
  const start = Date.now();
  const pending = api.fetchGitHubResource('/second');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls, 1);
  await pending;
  assert.equal(calls, 2);
  assert.ok(Date.now() - start >= 900);
});

test('does not retry ordinary permission or authentication errors', async (t) => {
  const { default: api, RateLimitError } = await load('permission');
  let calls = 0;
  t.mock.method(axios, 'get', async () => {
    calls++;
    throw failure(403, {
      'x-ratelimit-remaining': '10',
      'x-ratelimit-reset': String(Math.floor(Date.now() / 1000) + 3600)
    }, 'Forbidden');
  });
  await assert.rejects(api.fetchGitHubResource('/forbidden'),
    (error) => error.response.status === 403 && !(error instanceof RateLimitError));
  assert.equal(calls, 1);
});

test('preserves auth headers and returns partial results for a missing README', async (t) => {
  const { default: api } = await load('partial');
  let readmeHeaders;
  let readmeCalls = 0;
  t.mock.method(axios, 'get', async (url, options) => {
    if (url.endsWith('/readme')) {
      readmeHeaders = options.headers;
      readmeCalls++;
      throw failure(404, { 'x-ratelimit-reset': '9999999999' });
    }
    return ok({ found: true });
  });
  const result = await api.groupRepoRequests('owner', 'repo', 'test-token');
  assert.equal(readmeHeaders.Authorization, 'token test-token');
  assert.equal(readmeHeaders['X-GitHub-Api-Version'], '2022-11-28');
  assert.equal(readmeHeaders.Accept, 'application/vnd.github.v3.raw');
  assert.equal(readmeCalls, 1);
  assert.deepEqual(result.repoData, { found: true });
  assert.deepEqual(result.languages, { found: true });
  assert.equal(result.readme, null);
  assert.equal(result.errors[0].status, 404);
});

test('bounds retries and preserves rate-limit error metadata', { timeout: 5000 }, async (t) => {
  const { default: api, RateLimitError } = await load('bounded');
  let calls = 0;
  t.mock.method(axios, 'get', async () => {
    calls++;
    throw failure(429, { 'retry-after': '0.01' });
  });
  await assert.rejects(api.fetchGitHubResource('/limited'),
    (error) => error instanceof RateLimitError &&
      error.response.status === 429 && error.retryAfter === 1);
  assert.equal(calls, 2);
});

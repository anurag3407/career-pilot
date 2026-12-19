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

test('does not retry ordinary permission errors', async (t) => {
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

test('keeps a global concurrency cap across credentials', async (t) => {
  const { default: api } = await load('mixed-concurrency');
  let active = 0;
  let peak = 0;
  t.mock.method(axios, 'get', async () => {
    peak = Math.max(peak, ++active);
    await new Promise((resolve) => setImmediate(resolve));
    active--;
    return ok();
  });
  await Promise.all(Array.from({ length: 15 }, (_, i) =>
    api.fetchGitHubResource('/' + i, 'token-' + (i % 3))));
  assert.equal(peak, 5);
});

test('only pauses requests with the exhausted credential', { timeout: 5000 }, async (t) => {
  const { default: api } = await load('isolated-quota');
  const calls = [];
  t.mock.method(axios, 'get', async (url, options) => {
    calls.push(url.split('/').pop());
    if (url.endsWith('/exhaust')) {
      assert.equal(options.headers.Authorization, 'token token-a');
      return ok({}, { 'x-ratelimit-remaining': '0', 'retry-after': '0.08',
        'x-ratelimit-reset': String(Math.ceil(Date.now() / 1000)) });
    }
    return ok();
  });
  await api.fetchGitHubResource('/exhaust', 'token-a');
  const paused = api.fetchGitHubResource('/paused', 'token-a');
  await api.fetchGitHubResource('/other', 'token-b');
  assert.deepEqual(calls, ['exhaust', 'other']);
  await paused;
  assert.deepEqual(calls, ['exhaust', 'other', 'paused']);
});

test('sets a finite timeout and releases slots after a timeout error', async (t) => {
  const { default: api } = await load('timeout');
  const timeouts = [];
  t.mock.method(axios, 'get', async (url, options) => {
    timeouts.push(options.timeout);
    if (url.includes('/stalled')) {
      throw Object.assign(new Error('timeout'), { code: 'ECONNABORTED' });
    }
    return ok();
  });
  const results = await Promise.allSettled(
    Array.from({ length: 5 }, () => api.fetchGitHubResource('/stalled'))
  );
  assert.ok(results.every((result) => result.status === 'rejected'));
  await api.fetchGitHubResource('/healthy');
  await api.fetchGitHubResource('/custom', undefined, { timeout: 250 });
  await api.fetchGitHubResource('/invalid', undefined, { timeout: 0 });
  assert.deepEqual(timeouts, [15000, 15000, 15000, 15000, 15000, 15000, 250, 15000]);
});

test('does not retry HTTP 401 even with a reset header', async (t) => {
  const { default: api } = await load('auth-failure');
  let calls = 0;
  t.mock.method(axios, 'get', async () => {
    calls++;
    throw failure(401, { 'x-ratelimit-reset': '9999999999' });
  });
  await assert.rejects(api.fetchGitHubResource('/user'), (error) => error.response.status === 401);
  assert.equal(calls, 1);
});

test('uses the default timeout below 1 ms and preserves valid values', async (t) => {
  const { default: api } = await load('timeout-boundary');
  const timeouts = [];
  t.mock.method(axios, 'get', async (url, options) => {
    timeouts.push(options.timeout);
    return ok();
  });
  for (const timeout of [0.5, 1, 250, NaN, Infinity, -1]) {
    await api.fetchGitHubResource('/test', undefined, { timeout });
  }
  assert.deepEqual(timeouts, [15000, 1, 250, 15000, 15000, 15000]);
});

test('Basic auth overrides token and custom headers for rate limiting', { timeout: 5000 }, async (t) => {
  const { default: api } = await load('basic-auth');
  const calls = [];
  const auth = { username: 'user', password: 'example' };
  const headers = { authorization: 'token ignored' };
  const basic = 'Basic dXNlcjpleGFtcGxl';
  t.mock.method(axios, 'get', async (url, options) => {
    calls.push(url.split('/').pop());
    if (url.endsWith('/first')) {
      assert.equal(options.headers.get('Authorization'), basic);
      assert.equal(options.auth, undefined);
      return ok({}, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1' });
    }
    return ok();
  });

  await api.fetchGitHubResource('/first', 'fallback', { auth, headers });
  const paused = api.fetchGitHubResource('/same', 'different', { auth });
  const explicit = api.fetchGitHubResource('/explicit', undefined, { headers: { Authorization: basic } });
  await api.fetchGitHubResource('/other', 'fallback', {
    headers, auth: { ...auth, password: 'other' }
  });
  await Promise.all([paused, explicit]);
  assert.deepEqual(calls, ['first', 'other', 'same', 'explicit']);
});

test('native Headers overrides use the same quota as the outgoing token', { timeout: 5000 }, async (t) => {
  const { default: api } = await load('native-headers');
  const calls = [];
  t.mock.method(axios, 'get', async (url, options) => {
    const sent = axios.AxiosHeaders.from(options.headers);
    calls.push([url.split('/').pop(), sent.get('Authorization')]);
    if (url.endsWith('/first')) {
      assert.equal(sent.get('Accept'), 'text/plain');
      return ok({}, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1' });
    }
    return ok();
  });

  const headers = new Headers({ authorization: 'token override', accept: 'text/plain' });
  await api.fetchGitHubResource('/first', 'fallback', { headers });
  const paused = api.fetchGitHubResource('/same', 'override');
  await api.fetchGitHubResource('/other', 'fallback');
  await paused;
  assert.deepEqual(calls, [
    ['first', 'token override'], ['other', 'token fallback'], ['same', 'token override']
  ]);
});

test('shares pauses across token and Bearer without changing the header', { timeout: 5000 }, async (t) => {
  const { default: api } = await load('auth-scheme');
  const calls = [];
  t.mock.method(axios, 'get', async (url, options) => {
    calls.push(options.headers.get('Authorization'));
    if (url.endsWith('/first')) {
      return ok({}, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1' });
    }
    return ok();
  });
  await api.fetchGitHubResource('/first', 'abc');
  const paused = api.fetchGitHubResource('/same', undefined, {
    headers: { authorization: 'Bearer abc' }
  });
  await api.fetchGitHubResource('/other', 'ABC');
  await paused;
  assert.deepEqual(calls, ['token abc', 'token ABC', 'Bearer abc']);
});

test('cancels waiting requests before dispatch and frees queue capacity', { timeout: 5000 }, async (t) => {
  const { default: api } = await load('cancel-pending');
  const controller = new AbortController();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let calls = 0;
  t.mock.method(axios, 'get', async () => {
    calls++;
    await gate;
    return ok();
  });
  const work = Array.from({ length: 5 }, () => api.fetchGitHubResource('/active'));
  const options = { signal: controller.signal };
  const pending = api.fetchGitHubResource('/cancel', undefined, options);
  for (let i = 0; i < 299; i++) work.push(api.fetchGitHubResource('/queued'));
  try {
    await assert.rejects(api.fetchGitHubResource('/overflow'), /queue is full/);
    controller.abort();
    await assert.rejects(pending, axios.isCancel);
    await assert.rejects(api.fetchGitHubResource('/aborted', undefined, options), axios.isCancel);
    work.push(api.fetchGitHubResource('/replacement'));
    assert.equal(calls, 5);
  } finally {
    release();
    await Promise.all(work);
  }
  assert.equal(calls, 305);
});

test('large batches preserve order and partial results across groups', async (t) => {
  const { default: api } = await load('large-batch');
  const repos = Array.from({ length: 110 }, (_, i) => ({ owner: 'org', repo: String(i) }));
  t.mock.method(axios, 'get', async (url) => {
    if (url.endsWith('/103/readme')) throw failure(404);
    return ok(url.split('/').pop());
  });
  const results = await api.batchRepoScans(repos, 'test');
  assert.deepEqual(results.map((result) => result.repoData), repos.map(({ repo }) => repo));
  assert.deepEqual(results.flatMap((result) => result.errors.map((e) => e.status)), [404]);
  assert.equal(results[103].readme, null);
  assert.equal(results[109].readme, 'readme');
});

import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function createD1Adapter(sqlite) {
  const wrapStmt = (sql, params = []) => ({
    bind(...args) {
      return wrapStmt(sql, args);
    },
    async first() {
      const stmt = sqlite.prepare(sql);
      const row = stmt.get(...params);
      return row ?? null;
    },
    async all() {
      const stmt = sqlite.prepare(sql);
      return { results: stmt.all(...params) };
    },
    async run() {
      const stmt = sqlite.prepare(sql);
      const info = stmt.run(...params);
      return { success: true, meta: { changes: info.changes } };
    },
  });

  return {
    prepare(sql) {
      return wrapStmt(sql);
    },
  };
}

function setupEnv() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(fs.readFileSync(path.join(__dirname, '../migrations/0001_initial_schema.sql'), 'utf8'));
  sqlite.exec(fs.readFileSync(path.join(__dirname, '../migrations/0002_unified_d1_platform.sql'), 'utf8'));
  return {
    DB: createD1Adapter(sqlite),
    AUTH_SECRET: 'test-auth-secret-123456',
    ADMIN_EMAILS: 'admin@careerpilot.test',
    ALLOWED_ORIGINS: '*',
    DEFAULT_AI_PROVIDER: 'cloudflare',
    AI: {
      run: async () => ({
        response: '```markdown\n# Octo README\n\nGenerated content.\n```',
        usage: { prompt_tokens: 12, completion_tokens: 8 },
      }),
    },
  };
}

async function call(env, routePath, { method = 'GET', body, token, headers: extraHeaders = {} } = {}) {
  const headers = { 'CF-Connecting-IP': '127.0.0.1', ...extraHeaders };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const req = new Request(`https://gateway.test/gateway${routePath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const res = await worker.fetch(req, env);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, headers: res.headers };
}

const realFetch = globalThis.fetch;

function mockGitHubApi() {
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url === 'https://api.github.com/users/octocat') {
      return Response.json({
        login: 'octocat',
        name: 'The Octocat',
        bio: 'GitHub mascot',
        company: '@github',
        location: 'San Francisco',
        email: 'octo@example.com',
        blog: 'https://github.blog',
        avatar_url: 'https://avatars.example/octocat.png',
        public_repos: 8,
        followers: 1234,
        html_url: 'https://github.com/octocat',
      });
    }
    if (url.startsWith('https://api.github.com/users/octocat/repos')) {
      return Response.json([
        {
          name: 'hello-world',
          description: 'My first repository',
          html_url: 'https://github.com/octocat/hello-world',
          language: 'JavaScript',
          stargazers_count: 42,
          updated_at: new Date().toISOString(),
          pushed_at: new Date().toISOString(),
          fork: false,
        },
        {
          name: 'forked-repo',
          description: 'Not counted',
          html_url: 'https://github.com/octocat/forked-repo',
          language: 'Go',
          stargazers_count: 999,
          updated_at: new Date().toISOString(),
          pushed_at: new Date().toISOString(),
          fork: true,
        },
      ]);
    }
    throw new Error(`Unexpected fetch: ${url}`);
  };
}

describe('README generator gateway', () => {
  let env;
  let token;

  before(async () => {
    env = setupEnv();
    const signup = await call(env, '/v1/auth/signup', {
      method: 'POST',
      body: { email: 'readme@careerpilot.test', password: 'password123', fullName: 'Readme Tester' },
    });
    assert.equal(signup.status, 201);
    token = signup.data.session.access_token;
  });

  after(() => {
    globalThis.fetch = realFetch;
  });

  test('GET /v1/readme/templates is public and lists all templates', async () => {
    const res = await call(env, '/v1/readme/templates');
    assert.equal(res.status, 200);
    assert.equal(res.data.success, true);
    assert.equal(res.data.templates.length, 26);
    const ids = res.data.templates.map((t) => t.id);
    for (const id of ['student', 'jobseeker', 'dashboard', 'codemode', 'maintainer', 'retro']) {
      assert.ok(ids.includes(id), `missing template ${id}`);
    }
  });

  test('POST /v1/readme/fetch-profile requires authentication', async () => {
    const res = await call(env, '/v1/readme/fetch-profile', {
      method: 'POST',
      body: { username: 'octocat' },
    });
    assert.equal(res.status, 401);
    assert.equal(res.data.success, false);
  });

  test('POST /v1/readme/fetch-profile returns GitHub data', async () => {
    mockGitHubApi();
    try {
      const res = await call(env, '/v1/readme/fetch-profile', {
        method: 'POST',
        token,
        body: { username: 'https://github.com/octocat/' },
      });
      assert.equal(res.status, 200);
      assert.equal(res.data.success, true);
      assert.equal(res.data.profile.username, 'octocat');
      assert.equal(res.data.profile.totalStars, 42);
      assert.deepEqual(res.data.profile.topLanguages, ['JavaScript']);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test('POST /v1/readme/generate builds a README through the AI router', async () => {
    mockGitHubApi();
    try {
      const res = await call(env, '/v1/readme/generate', {
        method: 'POST',
        token,
        body: { username: 'octocat', templateId: 'developer', customInstructions: 'Mention the blog.' },
      });
      assert.equal(res.status, 200);
      assert.equal(res.data.success, true);
      assert.equal(res.data.readme, '# Octo README\n\nGenerated content.');
      assert.equal(res.data.template.id, 'developer');
      assert.equal(res.data.profile.username, 'octocat');
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  test('POST /v1/readme/generate rejects unknown templates', async () => {
    const res = await call(env, '/v1/readme/generate', {
      method: 'POST',
      token,
      body: { username: 'octocat', templateId: 'does-not-exist' },
    });
    assert.equal(res.status, 400);
    assert.equal(res.data.success, false);
  });

  test('CORS preflight allows the GitHub token header', async () => {
    const req = new Request('https://gateway.test/gateway/v1/readme/generate', {
      method: 'OPTIONS',
      headers: { Origin: 'https://careerpilot-20i.pages.dev' },
    });
    const res = await worker.fetch(req, env);
    assert.equal(res.status, 204);
    assert.match(res.headers.get('Access-Control-Allow-Headers'), /X-GitHub-Token/);
  });
});

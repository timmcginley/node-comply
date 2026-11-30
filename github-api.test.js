import test from 'node:test';
import assert from 'node:assert/strict';
import { createGithubApi } from './github-api.js';

const api = 'https://api.github.com/repos/example/team';
const metadata = { private: false, default_branch: 'main' };

test('GitHub credential stays in server API headers and cannot follow redirects or reach other hosts', async () => {
  let calls = 0;
  const client = createGithubApi({ token: 'fixture-only', fetchImpl: async (url, options) => {
    ++calls;
    assert.equal(url, api);
    assert.equal(options.headers.Authorization, 'Bearer fixture-only');
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    return Response.json(metadata);
  } });
  assert.deepEqual(await client.read(api), metadata);
  for (const url of ['https://other.test/repos/example/team', 'http://api.github.com/repos/example/team',
    'https://user:password@api.github.com/repos/example/team']) {
    await assert.rejects(client.read(url), /Only GitHub repository API/);
  }
  assert.equal(calls, 1);
});

test('public GitHub requests work without a token and private metadata is never cached as public', async () => {
  let calls = 0;
  const client = createGithubApi({ token: '', fetchImpl: async (_url, options) => {
    assert.equal(options.headers.Authorization, undefined);
    return Response.json(++calls === 1 ? { ...metadata, private: true } : metadata);
  } });
  await assert.rejects(client.read(api), /public GitHub/);
  assert.deepEqual(await client.read(api), metadata);
  assert.equal(calls, 2);
});

test('GitHub reads coalesce simultaneous requests, cache for 60 seconds and support explicit refresh', async () => {
  let calls = 0, clock = 0;
  const client = createGithubApi({ token: '', now: () => clock, fetchImpl: async () => {
    ++calls;
    return Response.json({ ...metadata, generation: calls });
  } });
  const [first, second] = await Promise.all([client.read(api), client.read(api, { refresh: true })]);
  assert.deepEqual(first, second);
  assert.equal(calls, 1);
  clock = 59999;
  assert.equal((await client.read(api)).generation, 1);
  assert.equal((await client.read(api, { refresh: true })).generation, 2);
  clock += 60000;
  assert.equal((await client.read(api)).generation, 3);
});

test('GitHub exhausted quota reports reset time and suppresses retries across endpoints until reset', async () => {
  let clock = 100000, calls = 0;
  const client = createGithubApi({ token: '', now: () => clock, fetchImpl: async () => {
    if (++calls === 1) return new Response('upstream body is not exposed', {
      status: 403, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '120' }
    });
    return Response.json(metadata);
  } });
  await assert.rejects(client.read(api), /rate limit.*1970-01-01T00:02:00.000Z.*GITHUB_TOKEN/);
  await assert.rejects(client.read(`${api}/branches/main`, { refresh: true }), /rate limit/);
  assert.equal(calls, 1);
  clock = 120000;
  assert.deepEqual(await client.read(api), metadata);
});

test('GitHub secondary limits respect Retry-After and invalid credentials/access errors remain distinct', async () => {
  for (const [status, headers, pattern] of [
    [403, { 'retry-after': '90', 'x-ratelimit-remaining': '20', 'x-ratelimit-reset': '999' },
      /rate limit.*1970-01-01T00:01:40.000Z/],
    [401, {}, /rejected the server credential/],
    [403, {}, /denied access.*secondary rate limit/]
  ]) {
    const client = createGithubApi({ token: 'fixture-only', now: () => 10000,
      fetchImpl: async () => new Response('fixture-only', { status, headers }) });
    await assert.rejects(client.read(api), error => pattern.test(error.message) && !error.message.includes('fixture-only'));
  }
  const client = createGithubApi({ token: 'fixture-only', fetchImpl: async () => {
    throw new Error('network details fixture-only');
  } });
  await assert.rejects(client.read(api), error => /failed or timed out/.test(error.message) && !error.message.includes('fixture-only'));
});

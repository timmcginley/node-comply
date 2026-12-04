import test from 'node:test';
import assert from 'node:assert/strict';
import { githubRepositoryUrl, validateAnalysisLink, discoverAnalyses, discoveredResultMetadata } from './github-analysis-data.js';
import { inspectGithubAnalyses } from '../github-analysis-server.js';
import { workspacePayload, createWorkspaceRepository } from './workspace-store.js';
import { focusPayload } from './focus-data.js';
import { makeBlock } from './toolbench-data.js';
import { createAnalysisBrowser } from './github-analysis-ui.js';

const repository = 'https://github.com/example/team';
const commit = 'a'.repeat(40);
const tree = {
  truncated: false, sha: 'b'.repeat(40),
  tree: [
    'A4/walls/src/main.py', 'A4/walls/results/run-20261125T120000Z-old/result.json',
    'A4/walls/results/model-v2/run-20261126T120000Z-new/result.json',
    'A4/walls/results/undated/result.json', 'A4/cost/src/main.py',
    'A4/cost/results/run-20261126T120000Z-new/result.json',
    'A4/walls/src/helper.py', 'A4A/other/src/main.py', 'A4/walls/results/debug.json',
    'A4/walls/results/archived/src/main.py', 'A4/.venv/package/src/main.py'
  ].map(path => ({ type: 'blob', path }))
};

test('analysis browser renders unlinked and uncached functions before any repository discovery', () => {
  const host = { innerHTML: '', addEventListener() {} };
  const browser = createAnalysisBrowser({ openJsonResult() {} });
  for (const node of [{ title: 'Unlinked' }, { title: 'Linked', analysisLink: { repositoryUrl: repository, path: 'A4/walls' } }]) {
    browser.mount(host, { node, repositoryUrl: repository, canEdit: () => true });
    assert.match(host.innerHTML, /Find A4 analyses/);
    assert.doesNotMatch(host.innerHTML, /Committed JSON results/);
  }
  browser.clear();
});

test('clearing the analysis browser aborts requests and prevents late responses from populating another account cache', async () => {
  let click, finish, signal, calls = 0;
  const originalFetch = globalThis.fetch;
  const host = { innerHTML: '', addEventListener(_event, handler) { click = handler; } };
  const browser = createAnalysisBrowser({ openJsonResult() {} });
  const options = { node: { title: 'Walls' }, repositoryUrl: repository, canEdit: () => true };
  const event = { target: { closest: () => ({ hasAttribute: name => name === 'data-analysis-browse' }) } };
  try {
    globalThis.fetch = (_url, options) => {
      ++calls; signal = options.signal;
      return new Promise(resolve => { finish = resolve; });
    };
    browser.mount(host, options);
    const pending = click(event);
    browser.clear();
    assert.equal(signal.aborted, true);
    browser.mount(host, options);
    finish(Response.json(discoverAnalyses(repository, 'main', commit, tree)));
    await pending;
    assert.doesNotMatch(host.innerHTML, /A4 analysis<select/);
    globalThis.fetch = async () => { ++calls; return Response.json(discoverAnalyses(repository, 'main', commit, tree)); };
    await click(event);
    assert.equal(calls, 2);
    assert.match(host.innerHTML, /A4 analysis<select/);
  } finally { globalThis.fetch = originalFetch; browser.clear(); }
});

test('direct linking action discovers without editing the block and retains visible failure details for retry', async () => {
  const originalFetch = globalThis.fetch;
  const host = { innerHTML: '', addEventListener() {} };
  const browser = createAnalysisBrowser({ openJsonResult() {} });
  const node = { title: 'Walls' };
  let refreshes = 0, calls = 0;
  try {
    globalThis.fetch = async () => {
      ++calls;
      return calls === 1 ? Response.json({ error: 'GitHub rate limit reached. Try later.' }, { status: 502 })
        : Response.json(discoverAnalyses(repository, 'main', commit, tree));
    };
    browser.mount(host, { node, repositoryUrl: repository, canEdit: () => true,
      onResultsChange: () => { ++refreshes; } });
    await browser.browse();
    assert.match(host.innerHTML, /role="status" class="error">GitHub rate limit reached/);
    await browser.browse();
    assert.match(host.innerHTML, /A4 analysis<select/);
    assert.doesNotMatch(host.innerHTML, /GitHub rate limit reached/);
    assert.deepEqual(node, { title: 'Walls' });
    assert.equal(refreshes, 2);
  } finally { globalThis.fetch = originalFetch; browser.clear(); }
});

test('late discovery does not redraw a different function and read-only direct linking does not fetch', async () => {
  const originalFetch = globalThis.fetch;
  const browser = createAnalysisBrowser({ openJsonResult() {} });
  const host = () => ({ innerHTML: '', addEventListener() {} });
  let finish, calls = 0, refreshes = 0;
  try {
    globalThis.fetch = () => { ++calls; return new Promise(resolve => { finish = resolve; }); };
    browser.mount(host(), { node: { title: 'First' }, repositoryUrl: repository, canEdit: () => true,
      onResultsChange: () => { ++refreshes; } });
    const pending = browser.browse();
    const next = host();
    browser.mount(next, { node: { title: 'Second' }, repositoryUrl: repository, canEdit: () => false });
    finish(Response.json(discoverAnalyses(repository, 'main', commit, tree)));
    await pending;
    await browser.browse();
    assert.equal(calls, 1);
    assert.equal(refreshes, 0);
    assert.doesNotMatch(next.innerHTML, /A4 analysis<select/);
  } finally { globalThis.fetch = originalFetch; browser.clear(); }
});

test('repository and analysis links accept canonical public GitHub paths and reject unsafe or unrelated targets', () => {
  assert.equal(githubRepositoryUrl(`${repository}.git/`), repository);
  for (const value of ['http://github.com/example/team', `${repository}/tree/main/A4`,
    'https://github.com:444/example/team', 'https://user:secret@github.com/example/team',
    `${repository}?token=x`, 'https://other.test/example/team', 'https://github.com/example/%2e%2e']) {
    assert.throws(() => githubRepositoryUrl(value));
  }
  assert.deepEqual(validateAnalysisLink({ repositoryUrl: repository, path: 'A4/walls' }), { repositoryUrl: repository, path: 'A4/walls' });
  for (const path of ['A1/walls', 'A4/../walls', 'A4//walls', 'A4/walls\\bad']) {
    assert.throws(() => validateAnalysisLink({ repositoryUrl: repository, path }));
  }
});

test('discovery associates only sibling analysis results, sorts timestamped runs and pins files to the commit, not the tree SHA', () => {
  const discovery = discoverAnalyses(repository, 'feature/work', commit, tree);
  assert.deepEqual(discovery.analyses.map(item => item.path), ['A4/cost', 'A4/walls']);
  const walls = discovery.analyses[1];
  assert.match(walls.codeUrl, /blob\/feature%2Fwork\/A4\/walls\/src\/main.py$/);
  assert.deepEqual(walls.results.map(item => item.runAt), ['2026-11-26T12:00:00Z', '2026-11-25T12:00:00Z', null]);
  assert.equal(walls.results.length, 3);
  assert.ok(walls.results.every(result => result.url.includes(`/blob/${commit}/A4/walls/results/`)));
  assert.throws(() => discoverAnalyses(repository, 'main', commit, { ...tree, truncated: true }), /incomplete/);
  assert.throws(() => discoverAnalyses(repository, 'main', commit, { tree: [] }), /incomplete/);
  assert.throws(() => discoverAnalyses(repository, 'main', 'tree-not-a-commit', tree));
  assert.throws(() => discoverAnalyses(repository, 'main', commit, { truncated: false,
    tree: Array.from({ length: 201 }, (_, index) => ({ type: 'blob', path: `A4/analysis${index}/src/main.py` }))
  }), /200 A4 analyses/);
});

test('analysis links round-trip in both canvas scopes while discovery never populates shared declarations or invents run provenance', () => {
  const node = { ...makeBlock('walls', 'suggestion', 'Wall GWP'), category: 'Calculate', owner: 'MAT-35',
    analysisLink: { repositoryUrl: repository, path: 'A4/walls' } };
  const original = structuredClone(node);
  const discovery = discoverAnalyses(repository, 'main', commit, tree);
  const metadata = discoveredResultMetadata(node, discovery, discovery.analyses[1].results[0], 'MAT-35');
  assert.match(metadata.codeRevision, /Execution code revision is not inferred/);
  assert.equal(metadata.readyForReview, undefined);
  assert.equal(node.sharedResults, undefined);
  assert.deepEqual(node, original);
  assert.deepEqual(workspacePayload('MAT-35', { toolbenchNodes: [node] }, { general: null, scoped: null }).records.toolbenchNodes[0], node);
  assert.deepEqual(focusPayload('materials', { toolbenchNodes: [node] }).records.toolbenchNodes[0], node);
  const bad = { ...node, analysisLink: { repositoryUrl: repository, path: 'A4/..' } };
  assert.throws(() => workspacePayload('MAT-35', { toolbenchNodes: [bad] }, { general: null, scoped: null }));
  assert.throws(() => focusPayload('materials', { toolbenchNodes: [bad] }));
});

test('GitHub inspection resolves the default branch commit without credentials, fetching or executing Python/results', async () => {
  const requested = [];
  const responses = [{ default_branch: 'main', private: false }, { commit: { sha: commit } }, tree];
  const discovery = await inspectGithubAnalyses(repository, { fetchImpl: async (url, options) => {
    requested.push(url);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, undefined);
    return Response.json(responses.shift());
  } });
  assert.equal(discovery.commit, commit);
  assert.equal(requested.length, 3);
  assert.match(requested[2], new RegExp(`/git/trees/${commit}\\?recursive=1$`));
  assert.ok(!requested.some(url => /main\.py|result\.json/.test(url)));
});

test('GitHub discovery reports access, rate-limit, private, incomplete and oversized responses explicitly', async () => {
  for (const [response, message] of [
    [new Response('', { status: 404 }), /unavailable/],
    [new Response('', { status: 429 }), /rate limit/],
    [Response.json({ default_branch: 'main', private: true }), /public GitHub/],
    [new Response('x', { headers: { 'content-length': String(8 * 1024 * 1024 + 1) } }), /8 MiB/],
    [new Response('x'.repeat(8 * 1024 * 1024 + 1)), /8 MiB/]
  ]) {
    await assert.rejects(inspectGithubAnalyses(repository, { fetchImpl: async () => response }), message);
  }
  let calls = 0;
  await assert.rejects(inspectGithubAnalyses('https://other.test/owner/repo', {
    fetchImpl: async () => { ++calls; return Response.json({}); }
  }));
  assert.equal(calls, 0);
});

test('repository client canonicalises updates, checks server confirmation and surfaces migration/conflict errors', async () => {
  let args;
  const client = { rpc: async (_name, input) => {
    args = input;
    return { data: { team_id: 'MAT-35', repository_url: repository, revision: 2 }, error: null };
  } };
  await createWorkspaceRepository(client).saveTeamRepository('MAT-35', 1, `${repository}.git`);
  assert.equal(args.p_repository_url, repository);
  client.rpc = async () => ({ data: { team_id: 'MAT-35', repository_url: repository, revision: 99 }, error: null });
  await assert.rejects(createWorkspaceRepository(client).saveTeamRepository('MAT-35', 1, repository), /did not confirm/);
  client.rpc = async () => ({ error: { message: 'REPOSITORY_CONFLICT' } });
  await assert.rejects(createWorkspaceRepository(client).saveTeamRepository('MAT-35', 1, repository), /Refresh/);
  client.from = () => ({ select: async () => ({ error: { message: 'missing table' } }) });
  await assert.rejects(createWorkspaceRepository(client).teamRepositories(), /migration/);
});

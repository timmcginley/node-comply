import { githubRepositoryUrl, discoverAnalyses } from './src/github-analysis-data.js';

export async function inspectGithubAnalyses(value, { fetchImpl = fetch } = {}) {
  const repositoryUrl = githubRepositoryUrl(value);
  const [owner, name] = new URL(repositoryUrl).pathname.split('/').slice(1);
  const api = `https://api.github.com/repos/${owner}/${name}`;
  const signal = AbortSignal.timeout(15000);
  async function read(url) {
    const response = await fetchImpl(url, {
      signal, credentials: 'omit', redirect: 'error',
      headers: { 'User-Agent': 'node-comply/0.1', Accept: 'application/vnd.github+json' }
    });
    if (!response.ok) {
      throw new Error([403, 429].includes(response.status)
        ? 'GitHub rate limit or access restriction. Try again later or use a manual link.'
        : `GitHub repository unavailable (${response.status}). Check the URL and that it is public.`);
    }
    const max = 8 * 1024 * 1024;
    if (Number(response.headers.get('content-length')) > max) throw new Error('GitHub discovery exceeds the 8 MiB response limit.');
    const reader = response.body?.getReader();
    if (!reader) throw new Error('GitHub returned no response body.');
    const chunks = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value: chunk } = await reader.read();
        if (done) break;
        size += chunk.byteLength;
        if (size > max) throw new Error('GitHub discovery exceeds the 8 MiB response limit.');
        chunks.push(chunk);
      }
    } finally { await reader.cancel(); }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  }
  const info = await read(api);
  if (info.private || typeof info.default_branch !== 'string' || !info.default_branch) {
    throw new Error('A public GitHub repository with a default branch is required.');
  }
  const branch = await read(`${api}/branches/${encodeURIComponent(info.default_branch)}`);
  const commit = branch.commit?.sha;
  if (typeof commit !== 'string' || !/^[a-f0-9]{40}$/i.test(commit)) throw new Error('GitHub did not confirm the branch commit.');
  const tree = await read(`${api}/git/trees/${commit}?recursive=1`);
  const discovery = discoverAnalyses(repositoryUrl, info.default_branch, commit, tree);
  if (new TextEncoder().encode(JSON.stringify(discovery)).length > 8 * 1024 * 1024) {
    throw new Error('Discovered analysis listing exceeds 8 MiB. Link the intended analysis manually.');
  }
  return discovery;
}

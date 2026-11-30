import { githubRepositoryUrl, discoverAnalyses } from './src/github-analysis-data.js';
import { createGithubApi, githubApi } from './github-api.js';

export async function inspectGithubAnalyses(value, { fetchImpl, read = fetchImpl
  ? createGithubApi({ fetchImpl, token: '' }).read : githubApi.read } = {}) {
  const repositoryUrl = githubRepositoryUrl(value);
  const [owner, name] = new URL(repositoryUrl).pathname.split('/').slice(1);
  const api = `https://api.github.com/repos/${owner}/${name}`;
  const signal = AbortSignal.timeout(15000);
  const info = await read(api, { signal });
  if (info.private || typeof info.default_branch !== 'string' || !info.default_branch) {
    throw new Error('A public GitHub repository with a default branch is required.');
  }
  const branch = await read(`${api}/branches/${encodeURIComponent(info.default_branch)}`, { signal });
  const commit = branch.commit?.sha;
  if (typeof commit !== 'string' || !/^[a-f0-9]{40}$/i.test(commit)) throw new Error('GitHub did not confirm the branch commit.');
  const tree = await read(`${api}/git/trees/${commit}?recursive=1`, { signal });
  const discovery = discoverAnalyses(repositoryUrl, info.default_branch, commit, tree);
  if (new TextEncoder().encode(JSON.stringify(discovery)).length > 8 * 1024 * 1024) {
    throw new Error('Discovered analysis listing exceeds 8 MiB. Link the intended analysis manually.');
  }
  return discovery;
}

export function createGithubApi({ fetchImpl = fetch, token = process.env.GITHUB_TOKEN?.trim() || '', now = Date.now } = {}) {
  const cache = new Map();
  const pending = new Map();
  let blockedUntil = 0;
  let blockedMessage = '';

  async function request(url, signal) {
    const headers = { 'User-Agent': 'node-comply/0.1', Accept: 'application/vnd.github+json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    let response;
    try {
      response = await fetchImpl(url, { signal, credentials: 'omit', redirect: 'error', headers });
    } catch {
      throw new Error('GitHub request failed or timed out. Try again later.');
    }
    if (!response.ok) {
      const remaining = response.headers.get('x-ratelimit-remaining');
      const retryAfter = response.headers.get('retry-after');
      if (response.status === 429 || (response.status === 403 && (remaining === '0' || retryAfter !== null))) {
        const reset = remaining === '0' ? Number(response.headers.get('x-ratelimit-reset')) * 1000 : 0;
        const retry = retryAfter === null ? 0 : /^\d+$/.test(retryAfter)
          ? now() + Number(retryAfter) * 1000 : Date.parse(retryAfter);
        blockedUntil = Math.max(now() + 1000, Number.isFinite(reset) ? reset : 0,
          Number.isFinite(retry) ? retry : 0, reset > now() || retry > now() ? 0 : now() + 60000);
        blockedMessage = `GitHub rate limit reached. Try again after ${new Date(blockedUntil).toISOString()}. ${
          token ? 'The configured server credential is also subject to GitHub limits.'
            : 'The server is using unauthenticated requests; an administrator can configure GITHUB_TOKEN in Render for a higher limit.'}`;
        throw new Error(blockedMessage);
      }
      if (response.status === 401) throw new Error('GitHub rejected the server credential (401). An administrator should check or replace GITHUB_TOKEN in Render.');
      if (response.status === 403) throw new Error('GitHub denied access (403). This may be an access restriction or secondary rate limit. Try later; an administrator should check GitHub access and the server credential in Render.');
      throw new Error(`GitHub repository unavailable (${response.status}). Check the URL and that it is public.`);
    }
    const max = 8 * 1024 * 1024;
    if (Number(response.headers.get('content-length')) > max) throw new Error('GitHub discovery exceeds the 8 MiB response limit.');
    const reader = response.body?.getReader();
    if (!reader) throw new Error('GitHub returned no response body.');
    const chunks = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > max) throw new Error('GitHub discovery exceeds the 8 MiB response limit.');
        chunks.push(value);
      }
    } finally { await reader.cancel(); }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (/^\/repos\/[^/]+\/[^/]+$/.test(new URL(url).pathname) &&
      (data.private !== false || typeof data.default_branch !== 'string' || !data.default_branch)) {
      throw new Error('A public GitHub repository with a default branch is required.');
    }
    return data;
  }

  async function read(value, { signal = AbortSignal.timeout(15000), refresh = false } = {}) {
    const url = new URL(value);
    if (url.origin !== 'https://api.github.com' || url.username || url.password ||
      !/^\/repos\/[^/]+\/[^/]+(?:\/|$)/.test(url.pathname)) {
      throw new Error('Only GitHub repository API requests are supported.');
    }
    const key = url.href;
    const cached = cache.get(key);
    if (!refresh && cached && cached.expires > now()) return cached.data;
    if (pending.has(key)) return pending.get(key);
    if (now() < blockedUntil) throw new Error(blockedMessage);
    const operation = request(key, signal).then(data => {
      cache.delete(key);
      if (cache.size >= 128) cache.delete(cache.keys().next().value);
      cache.set(key, { data, expires: now() + 60000 });
      return data;
    });
    pending.set(key, operation);
    try { return await operation; }
    finally { pending.delete(key); }
  }
  return { read };
}

export const githubApi = createGithubApi();

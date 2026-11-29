export function githubRepositoryUrl(value) {
  if (typeof value !== 'string') throw new Error('Enter a public HTTPS GitHub repository URL.');
  let url;
  try { url = new URL(value.trim()); }
  catch { throw new Error('Enter a public HTTPS GitHub repository URL.'); }
  const parts = url.pathname.replace(/\/$/, '').split('/').slice(1);
  if (url.protocol !== 'https:' || url.hostname !== 'github.com' || url.port ||
      url.username || url.password || url.search || url.hash || parts.length !== 2 ||
      !/^[A-Za-z0-9-]{1,39}$/.test(parts[0])) {
    throw new Error('Use https://github.com/owner/repository, without credentials, a branch or a file path.');
  }
  const name = parts[1].replace(/\.git$/, '');
  if (!/^[A-Za-z0-9_.-]{1,100}$/.test(name) || /^\.+$/.test(name)) {
    throw new Error('The GitHub repository name is invalid.');
  }
  return `https://github.com/${parts[0]}/${name}`;
}

export function validateAnalysisLink(link) {
  if (!link || githubRepositoryUrl(link.repositoryUrl) !== link.repositoryUrl ||
      typeof link.path !== 'string' || !/^A4(?:\/[^/]+)*$/i.test(link.path) ||
      link.path.split('/').some(part => ['.', '..'].includes(part) || /[\\\x00-\x1f\x7f]/.test(part))) {
    throw new Error('Invalid A4 analysis link. Choose an analysis from the repository.');
  }
  return link;
}

export function githubFileUrl(repositoryUrl, ref, path) {
  return `${repositoryUrl}/blob/${encodeURIComponent(ref)}/${path.split('/').map(encodeURIComponent).join('/')}`;
}

export function discoverAnalyses(repositoryUrl, branch, commit, tree) {
  repositoryUrl = githubRepositoryUrl(repositoryUrl);
  if (typeof branch !== 'string' || !branch || !/^[a-f0-9]{40}$/i.test(commit) ||
      tree?.truncated !== false || !Array.isArray(tree.tree) || tree.tree.length > 100000) {
    throw new Error('GitHub did not return a complete repository tree and commit. Discovery is incomplete; try again or link manually.');
  }
  const files = tree.tree.filter(file => file.type === 'blob' && typeof file.path === 'string');
  const entryPoints = files.filter(file => /^A4(?:\/[^/]+)*\/src\/main\.py$/i.test(file.path) &&
    !/(^|\/)(results|\.venv|venv|__pycache__)(\/|$)/i.test(file.path));
  if (entryPoints.length > 200) throw new Error('More than 200 A4 analyses. Link the intended analysis manually.');
  const analyses = entryPoints.map(file => {
    const path = file.path.slice(0, -'/src/main.py'.length);
    validateAnalysisLink({ repositoryUrl, path });
    const results = files.filter(result => result.path.startsWith(`${path}/results/`) && /\/result\.json$/i.test(result.path))
      .map(result => {
        const stamp = result.path.match(/\/run-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z-[^/]+\/result\.json$/i);
        const date = stamp ? `${stamp[1]}-${stamp[2]}-${stamp[3]}T${stamp[4]}:${stamp[5]}:${stamp[6]}Z` : null;
        return { path: result.path, url: githubFileUrl(repositoryUrl, commit, result.path),
          runAt: date && Number.isFinite(Date.parse(date)) ? date : null };
      });
    results.sort((a, b) => (b.runAt || '').localeCompare(a.runAt || '') || a.path.localeCompare(b.path));
    if (results.length > 2000) throw new Error('More than 2,000 result files in an analysis. Link the intended result manually.');
    return { path, entryPath: file.path, codeUrl: githubFileUrl(repositoryUrl, branch, file.path), results };
  });
  analyses.sort((a, b) => a.path.localeCompare(b.path));
  return { repositoryUrl, branch, commit, analyses };
}

export function discoveredResultMetadata(node, discovery, result, providerTeamId) {
  return {
    title: `${node.title} - ${result.runAt || result.path}`,
    providerTeamId, url: result.url,
    model: 'Not recorded in discovery - inspect the JSON and confirm before sharing',
    codeRevision: `Result file snapshot: ${discovery.commit}. Execution code revision is not inferred.`,
    settings: 'Not recorded in discovery',
    description: 'Discovered committed JSON. A run folder timestamp is not proof of execution provenance or correctness.'
  };
}

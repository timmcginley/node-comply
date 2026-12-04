import { escapeHtml as html } from './workshop-data.js';
import { githubRepositoryUrl, validateAnalysisLink, discoveredResultMetadata } from './github-analysis-data.js';

export function createAnalysisBrowser({ openJsonResult }) {
  const cache = new Map(), requests = new Set();
  let current = null, generation = 0;
  function mount(host, options) {
    const { node, repositoryUrl, providerTeamId, canEdit, onLink, onPrepareResult } = options;
    const state = { host, repositoryUrl: node.analysisLink?.repositoryUrl || repositoryUrl, busy: false, error: '' };
    current = state;
    function paint() {
      if (current !== state) return;
      const discovery = cache.get(state.repositoryUrl);
      const linked = discovery && node.analysisLink && discovery.repositoryUrl === node.analysisLink.repositoryUrl
        ? discovery.analyses.find(analysis => analysis.path === node.analysisLink.path) : null;
      host.innerHTML = `<p>${node.analysisLink ? `Linked analysis: ${html(node.analysisLink.path)}` : 'Connect this block to an A4 analysis entry point (src/main.py).'}</p>
        ${node.analysisLink && repositoryUrl && node.analysisLink.repositoryUrl !== repositoryUrl ? '<p>The team repository has changed. This link is retained; explicitly link another analysis to change it.</p>' : ''}
        <button type="button" class="button" data-analysis-browse ${!canEdit() || !repositoryUrl || state.busy ? 'disabled' : ''}>Find A4 analyses</button>
        ${node.analysisLink || discovery ? `<button type="button" class="button" data-analysis-refresh ${state.busy ? 'disabled' : ''}>Refresh from GitHub</button>` : ''}
        <p role="status" class="${state.error ? 'error' : ''}">${html(state.busy ? 'Searching public GitHub...' : state.error)}</p>
        ${discovery ? `<p>Repository: ${html(discovery.repositoryUrl)}. Default branch: ${html(discovery.branch)}.</p>
          ${discovery.analyses.length ? `<label>A4 analysis<select data-analysis-choice ${canEdit() ? '' : 'disabled'}>${discovery.analyses.map(analysis => `<option value="${html(analysis.path)}" ${node.analysisLink?.path === analysis.path ? 'selected' : ''}>${html(analysis.path)}</option>`).join('')}</select></label>
          <button type="button" class="button" data-analysis-link ${canEdit() ? '' : 'disabled'}>Link analysis</button>` : '<p>No A4 analysis with src/main.py found. Use a manual code link for other layouts.</p>'}` : ''}
        ${linked ? `<h4>Committed JSON results (${linked.results.length})</h4>
          ${linked.results.length ? `<label>Available run<select data-analysis-result>${linked.results.map(result => `<option value="${html(result.path)}">${html(result.runAt || 'Timestamp unknown')} - ${html(result.path.slice(linked.path.length + 1))}</option>`).join('')}</select></label>
          <button type="button" class="button" data-analysis-preview>Preview JSON</button>
          <button type="button" class="button" data-analysis-prepare ${canEdit() ? '' : 'disabled'}>Use this result</button>
          <p>Timestamped run folders are listed newest first; undated runs follow. Discovery does not select a shared result or mark it ready. Confirm model, execution code revision, settings and limitations before sharing.</p>` : '<p>No committed results/**/result.json files found for this analysis. Local or ignored results are not available here.</p>'}` : ''}
        <p>Read-only discovery, not Python execution or verification. Existing shared results and receiver histories stay unchanged.</p>`;
    }
    async function load(force) {
      const epoch = generation;
      let controller;
      let timer;
      try {
        const url = githubRepositoryUrl(state.repositoryUrl);
        if (!force && cache.has(url)) { paint(); return; }
        cache.delete(url);
        state.busy = true; state.error = ''; paint();
        controller = new AbortController();
        requests.add(controller);
        timer = setTimeout(() => controller.abort(new Error('GitHub discovery timed out. Try again or use a manual link.')), 20000);
        const response = await fetch(`/api/github/analyses?repository=${encodeURIComponent(url)}`, { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || `GitHub discovery failed (${response.status}).`);
        if (data.repositoryUrl !== url || !Array.isArray(data.analyses) || !/^[a-f0-9]{40}$/i.test(data.commit)) {
          throw new Error('Invalid GitHub discovery response.');
        }
        for (const analysis of data.analyses) {
          validateAnalysisLink({ repositoryUrl: url, path: analysis.path });
          if (!Array.isArray(analysis.results)) throw new Error('Invalid discovered result list.');
        }
        if (generation === epoch) {
          if (cache.size >= 20) cache.delete(cache.keys().next().value);
          cache.set(url, data);
        }
      } catch (error) {
        if (generation === epoch) {
          console.error('GitHub discovery failed:', error);
          state.error = controller?.signal.aborted ? controller.signal.reason.message : error.message;
        }
      } finally {
        clearTimeout(timer);
        if (controller) requests.delete(controller);
        state.busy = false;
        paint();
        if (generation === epoch && current === state) options.onResultsChange?.();
      }
    }
    state.browse = () => {
      if (!canEdit() || state.busy) return;
      state.repositoryUrl = repositoryUrl;
      return load(false);
    };
    host.addEventListener('click', event => {
      const button = event.target.closest('button');
      if (!button || current !== state) return;
      if (button.hasAttribute('data-analysis-browse')) {
        if (!repositoryUrl) return;
        return state.browse();
      }
      if (button.hasAttribute('data-analysis-refresh')) return load(true);
      const discovery = cache.get(state.repositoryUrl);
      if (!discovery) return;
      if (button.hasAttribute('data-analysis-link') && canEdit()) {
        const analysis = discovery.analyses.find(item => item.path === host.querySelector('[data-analysis-choice]')?.value);
        if (analysis) onLink({ repositoryUrl: discovery.repositoryUrl, path: analysis.path }, analysis.codeUrl);
        return;
      }
      const analysis = discovery.analyses.find(item => discovery.repositoryUrl === node.analysisLink?.repositoryUrl && item.path === node.analysisLink.path);
      const result = analysis?.results.find(item => item.path === host.querySelector('[data-analysis-result]')?.value);
      if (!result) return;
      const metadata = discoveredResultMetadata(node, discovery, result, providerTeamId);
      if (button.hasAttribute('data-analysis-preview')) openJsonResult(metadata);
      if (button.hasAttribute('data-analysis-prepare') && canEdit()) onPrepareResult(metadata);
    });
    paint();
  }
  return {
    mount,
    browse() {
      if (!current) throw new Error('Choose a function before linking a GitHub analysis.');
      return current.browse();
    },
    availableResults(node) {
      const discovery = node.analysisLink && cache.get(node.analysisLink.repositoryUrl);
      const analysis = discovery?.analyses.find(item => item.path === node.analysisLink.path);
      return analysis?.results.map(result => ({ key: `github:${result.path}`,
        result: discoveredResultMetadata(node, discovery, result, node.owner) })) || [];
    },
    unmount() { current = null; },
    clear() {
      ++generation; current = null; cache.clear();
      for (const request of requests) request.abort();
      requests.clear();
    }
  };
}

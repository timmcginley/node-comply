import { escapeHtml as html } from './workshop-data.js';

export const MAX_JSON_BYTES = 2 * 1024 * 1024;
const MAX_ITEMS = 50;

export function jsonResultSource(value) {
  let url;
  try { url = new URL(value); }
  catch { throw new Error('Use a public HTTPS GitHub JSON file link.'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !url.pathname.toLowerCase().endsWith('.json')) {
    throw new Error('Use a public HTTPS GitHub JSON file link ending in .json.');
  }
  const parts = url.pathname.split('/').filter(Boolean);
  if (url.hostname === 'github.com' && parts.length >= 5 && parts[2] === 'blob') {
    parts.splice(2, 1);
  } else if (url.hostname !== 'raw.githubusercontent.com' || parts.length < 4) {
    throw new Error('Preview supports GitHub file links and raw.githubusercontent.com JSON links. Use Open exact result for other sources.');
  }
  return {
    url: `https://raw.githubusercontent.com/${parts.join('/')}`,
    pinned: /^[0-9a-f]{40}$/i.test(parts[2])
  };
}

export async function loadJsonResult(url, { signal, fetchImpl = fetch } = {}) {
  const source = jsonResultSource(url);
  const response = await fetchImpl(source.url, {
    signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer'
  });
  if (!response.ok) throw new Error(`GitHub file unavailable (${response.status}). Check the link and that the repository is public.`);
  if (!response.body) throw new Error('The JSON file has no readable content.');
  if (Number(response.headers.get('content-length')) > MAX_JSON_BYTES) {
    await response.body.cancel();
    throw new Error('JSON preview is limited to 2 MiB. Open the original file for larger results.');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let text = '', bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_JSON_BYTES) throw new Error('JSON preview is limited to 2 MiB. Open the original file for larger results.');
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
  let data;
  try { data = JSON.parse(text); }
  catch { throw new Error('This file is not valid JSON. Open the original file to inspect it.'); }
  return { data, text, pinned: source.pinned };
}

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const notice = (shown, total) => shown < total
  ? `<p class="json-notice">Showing ${shown} of ${total} items. Raw JSON contains the complete file.</p>` : '';

export function renderJsonValue(value, depth = 0) {
  if (value === null) return '<span class="json-null">null</span>';
  if (typeof value !== 'object') return `<span class="json-scalar">${html(String(value))}</span>`;
  if (depth >= 6) return '<p class="json-notice">Further nesting is available in Raw JSON.</p>';
  if (Array.isArray(value)) {
    if (!value.length) return '<span>[] (empty list)</span>';
    const shown = value.slice(0, MAX_ITEMS);
    const columns = value.every(object) ? [...new Set(value.flatMap(row => Object.keys(row)))] : [];
    if (columns.length && columns.length <= 40) {
      return `<div class="json-table-wrap"><table><thead><tr>${columns.map(key => `<th scope="col">${html(key)}</th>`).join('')}</tr></thead>
        <tbody>${shown.map(row => `<tr>${columns.map(key => `<td>${Object.hasOwn(row, key) ? renderJsonValue(row[key], depth + 1) : '<span class="json-null">Not provided</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${notice(shown.length, value.length)}`;
    }
    return `<ol class="json-list">${shown.map((item, index) => `<li>${typeof item === 'object' && item !== null
      ? `<details><summary>Item ${index + 1}</summary>${renderJsonValue(item, depth + 1)}</details>`
      : renderJsonValue(item, depth + 1)}</li>`).join('')}</ol>${notice(shown.length, value.length)}`;
  }
  const entries = Object.entries(value);
  if (!entries.length) return '<span>{} (empty object)</span>';
  return `<dl class="json-object">${entries.slice(0, MAX_ITEMS).map(([key, item]) => `<dt>${html(key)}</dt>
    <dd class="${/warning|problem|complete|limitation|check/i.test(key) ? 'json-attention' : ''}">${item !== null && typeof item === 'object'
      ? `<details ${depth === 0 ? 'open' : ''}><summary>${Array.isArray(item) ? `${item.length} items` : `${Object.keys(item).length} fields`}</summary>${renderJsonValue(item, depth + 1)}</details>`
      : renderJsonValue(item, depth + 1)}</dd>`).join('')}</dl>${notice(Math.min(entries.length, MAX_ITEMS), entries.length)}`;
}

export function mountJsonPreview() {
  const dialog = document.createElement('dialog');
  dialog.id = 'jsonPreviewDialog';
  dialog.setAttribute('aria-labelledby', 'jsonPreviewTitle');
  dialog.innerHTML = `<div class="profile-heading"><h2 id="jsonPreviewTitle">JSON result</h2><button class="button" data-json-close autofocus>Close</button></div>
    <p data-json-metadata></p><p data-json-description></p>
    <p><a data-json-source target="_blank" rel="noopener noreferrer">Open original file</a></p>
    <p data-json-status role="status"></p>
    <div class="json-view-buttons" hidden><button class="button" data-json-view="pretty" aria-pressed="true">Pretty view</button>
      <button class="button" data-json-view="raw" aria-pressed="false">Raw JSON</button></div>
    <div data-json-pretty></div><pre data-json-raw hidden></pre>`;
  document.body.append(dialog);
  const $ = selector => dialog.querySelector(selector);
  let request = null, generation = 0;
  function clear() {
    ++generation;
    request?.abort();
    request = null;
    $('[data-json-pretty]').replaceChildren();
    $('[data-json-raw]').textContent = '';
    $('[data-json-metadata]').textContent = '';
    $('[data-json-description]').textContent = '';
    $('[data-json-source]').removeAttribute('href');
    $('[data-json-status]').textContent = '';
  }
  dialog.addEventListener('close', () => { if (!dialog.open) clear(); });
  $('[data-json-close]').addEventListener('click', () => dialog.close());
  for (const button of dialog.querySelectorAll('[data-json-view]')) {
    button.addEventListener('click', () => {
      const raw = button.dataset.jsonView === 'raw';
      $('[data-json-pretty]').hidden = raw;
      $('[data-json-raw]').hidden = !raw;
      for (const control of dialog.querySelectorAll('[data-json-view]')) {
        control.setAttribute('aria-pressed', String(control === button));
      }
    });
  }
  return {
    close() { if (dialog.open) dialog.close(); clear(); },
    async open(result) {
      clear();
      const started = generation;
      const controller = new AbortController();
      request = controller;
      $('#jsonPreviewTitle').textContent = result.title;
      $('[data-json-metadata]').textContent = `${result.providerTeamId} | Model/version: ${result.model} | Code revision: ${result.codeRevision} | Settings: ${result.settings}`;
      $('[data-json-description]').textContent = result.description;
      $('[data-json-pretty]').hidden = false;
      $('[data-json-raw]').hidden = true;
      $('.json-view-buttons').hidden = true;
      $('[data-json-view="pretty"]').setAttribute('aria-pressed', 'true');
      $('[data-json-view="raw"]').setAttribute('aria-pressed', 'false');
      $('[data-json-status]').classList.remove('error');
      $('[data-json-status]').textContent = 'Loading JSON from public GitHub...';
      if (!dialog.open) dialog.showModal();
      const timer = setTimeout(() => controller.abort(new Error('JSON preview timed out. Try again or open the original file.')), 15000);
      try {
        jsonResultSource(result.url);
        $('[data-json-source]').href = result.url;
        const loaded = await loadJsonResult(result.url, { signal: controller.signal });
        if (generation !== started || !dialog.open) return;
        $('[data-json-pretty]').innerHTML = renderJsonValue(loaded.data);
        $('[data-json-raw]').textContent = loaded.text;
        $('.json-view-buttons').hidden = false;
        $('[data-json-status]').textContent = loaded.pinned
          ? 'Read-only preview of a commit-pinned file. This does not verify its contents or the recorded model/code revision.'
          : 'Read-only preview of a branch/tag link: its contents can change. Use a full commit link for reviewed results.';
      } catch (error) {
        if (generation !== started || !dialog.open) return;
        console.error('JSON preview failed:', error);
        $('[data-json-status]').textContent = `Unable to preview JSON: ${(controller.signal.aborted ? controller.signal.reason : error).message}`;
        $('[data-json-status]').classList.add('error');
      } finally {
        clearTimeout(timer);
        if (request === controller) request = null;
      }
    }
  };
}

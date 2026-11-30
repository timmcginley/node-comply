import { escapeHtml as html } from './workshop-data.js';
import { createInformationRepository, requestJsonEligible, stageInformationRequest } from './information-requests.js';

const option = (value, label, selected = '') => `<option value="${html(value)}" ${value === selected ? 'selected' : ''}>${html(label)}</option>`;
const link = (url, title) => `<a href="${html(url)}" target="_blank" rel="noopener noreferrer">${html(title)}</a>`;
const terminal = row => ['Result returned', 'Cancelled'].includes(row.status);
const modelText = model => `${model.buildingCode} / ${model.label || 'Selected IFC revision'}`;

export function mountInformationRequests({ container, settings, notice, badge, getUserId, getAccess, getOwnTeam, getTeams,
  getScope, openInbox, openOrigin, openJson }) {
  container.innerHTML = `<h2>Information requests</h2><p>Requests refer to exact shared JSON inputs. Python runs locally; returning information is not formal approval or publication.</p>
    <div class="workspace-bar"><label>Team<select id="inboxTeam"></select></label>
    <label>View<select id="inboxView"><option value="received">Received</option><option value="sent">Sent</option></select></label>
    <button id="refreshInbox" class="button">Refresh requests</button></div><p id="inboxFeedback" role="status"></p>
    <div class="request-layout"><div id="requestList"></div><section id="requestDetail"></section></div>
    <dialog id="requestComposer"><h2>Send information request</h2><div id="requestComposeContent"></div>
    <p id="requestComposeFeedback" role="status"></p><button id="closeRequestComposer" class="button">Close</button></dialog>`;
  settings.innerHTML = `<h3>Buildings and models</h3><p>Course-wide building codes. IFC revisions are identified source links, not uploaded files. Revisions are append-only; add a new revision for a corrected source. Only facilitators maintain this registry.</p>
    <p id="registryFeedback" role="status"></p><div id="registryList"></div>
    <form id="buildingForm"><fieldset><legend>Building name / new code</legend><label>Code<input name="code" required maxlength="32" pattern="[A-Za-z0-9-]+"></label><label>Name<input name="name" required maxlength="200"></label><button class="button">Save building</button></fieldset></form>
    <form id="modelRevisionForm"><fieldset><legend>Add identified IFC revision</legend><label>Building<select name="building" required></select></label><label>Revision label<input name="label" required maxlength="200"></label>
    <label>Stable HTTPS source link<input name="url" type="url" required maxlength="4000" placeholder="https://.../model.ifc"></label><p>No credentials, temporary signed links or invented model versions.</p><button class="button">Add IFC revision</button></fieldset></form>`;
  const requestComposer = container.querySelector('#requestComposer');
  container.after(requestComposer);
  const $ = id => id === 'requestComposer' ? requestComposer :
    container.querySelector(`#${id}`) || settings.querySelector(`#${id}`) || requestComposer.querySelector(`#${id}`);
  let repo = null, epoch = 0, timer = null, busy = false, selected = null, selectedTeam = '', view = 'received';
  let registry = { buildings: [], revisions: [] }, rows = [], reads = [], history = [], results = [];
  let error = '', registryError = '', composer = null;
  let responseDirty = false;
  let registryActionError = '';
  const facilitator = () => !!getAccess().facilitator;
  const team = () => facilitator() ? selectedTeam || getOwnTeam() || getTeams()[0]?.id || '' : getOwnTeam();
  function feedback(message, failed = false) {
    $('inboxFeedback').textContent = message;
    $('inboxFeedback').classList.toggle('error', failed);
  }
  function paintRegistry() {
    $('registryFeedback').textContent = registryError || registryActionError || (!getUserId() ? 'Sign in to view the course registry.' : 'IFC revisions must be registered before sending a building-specific request.');
    $('registryFeedback').classList.toggle('error', !!registryError || !!registryActionError);
    $('registryList').innerHTML = registry.buildings.map(building => `<details><summary>${html(building.code)} - ${html(building.name)}</summary>
      ${registry.revisions.filter(model => model.building_code === building.code).map(model => `<p>${html(model.label)} - ${link(model.url, 'Source IFC')}</p>`).join('') || '<p>No IFC revisions registered yet.</p>'}</details>`).join('');
    const chosenBuilding = $('modelRevisionForm').elements.building.value;
    $('modelRevisionForm').elements.building.innerHTML = option('', 'Choose a building') + registry.buildings.map(building => option(building.code, `${building.code} - ${building.name}`, chosenBuilding)).join('');
    for (const form of [$('buildingForm'), $('modelRevisionForm')]) form.querySelector('fieldset').disabled = !getUserId() || !facilitator() || busy || !!registryError;
  }
  function paintDetail() {
    const row = rows.find(item => item.id === selected);
    if (!row) { $('requestDetail').innerHTML = '<p>Select a request to inspect its exact input and function.</p>'; return; }
    if (responseDirty && $('requestResponse')) {
      $('requestResponse').querySelector('fieldset').disabled = busy || !!error;
      return;
    }
    const body = row.request_body;
    const receiver = facilitator() || getOwnTeam() === row.receiver_team_id;
    const sender = facilitator() || getOwnTeam() === row.sender_team_id;
    $('requestDetail').innerHTML = `<h3>${html(body.title)}</h3><p>${html(row.sender_team_id)} → ${html(row.receiver_team_id)} / ${html(row.status)}</p>
      <p><strong>Requested model:</strong> ${html(modelText(body.requestedModel))}<br>${link(body.requestedModel.url, 'Source IFC reference')}</p>
      ${body.baselineModel ? `<p><strong>Baseline:</strong> ${html(modelText(body.baselineModel))}<br>${link(body.baselineModel.url, 'Baseline IFC reference')}</p>` : ''}
      <p>${html(body.instruction)}</p><p><strong>Receiving function:</strong> ${html(body.function.title)}</p>
      <button class="button" data-request-origin="function">Inspect function</button><button class="button" data-request-origin="wire">Show connection in diagram</button>
      <h4>Exact input</h4><p>${html(body.inputResult.title)}<br>Recorded model: ${html(body.inputResult.model)}<br>Code: ${html(body.inputResult.codeRevision)}<br>Settings: ${html(body.inputResult.settings)}</p>
      <p>${html(body.inputResult.description)}</p><button class="button" data-request-preview="input">Preview input JSON</button>
      ${row.returned_result ? `<h4>Returned result</h4><p>${html(row.returned_result.title)} / ${html(row.returned_result.model)}</p><button class="button" data-request-preview="output">Preview returned JSON</button>` : ''}
      ${row.note ? `<p>${html(row.note)}</p>` : ''}
      ${receiver && !terminal(row) ? `<form id="requestResponse"><fieldset ${busy || error ? 'disabled' : ''}><h4>Team response</h4>
        <label>Progress<select name="status">${['In progress', 'Blocked', 'Result returned'].map(state => option(state, state)).join('')}</select></label>
        <label>Explanation / differences<textarea name="note" maxlength="4000"></textarea></label>
        <div id="returnFields" hidden><label>Existing saved shared JSON result<select name="result">${option('', 'Choose a saved result')}${results.map((result, index) => option(String(index), `${result.title} - ${result.model}`)).join('')}</select></label>
        <label><input type="checkbox" name="confirmed"> Our team confirms this result is suitable for the requested building/revisions, or explains the difference above.</label><p>This is a team declaration, not automatic verification. Save new results in the team/subject diagram before returning them.</p></div>
        <button class="button primary">Save response</button></fieldset></form>` : ''}
      ${sender && !terminal(row) ? `<button class="button" data-request-cancel ${busy || error ? 'disabled' : ''}>Cancel request</button>` : ''}
      <h4>Exchange history</h4>${history.length ? `${Math.max(...history.map(event => event.revision)) !== row.revision ? '<p>This request changed. Refresh the inbox and reopen it to load the latest details and history.</p>' : ''}${history.map(event => `<p>${html(event.status)} - ${html(event.created_at)}<br>${html(event.note)}</p>`).join('')}` : `<p>${busy ? 'Loading exchange history...' : 'History unavailable. Reopen this request to load it.'}</p>`}`;
  }
  function paint() {
    $('inboxTeam').innerHTML = getTeams().map(item => option(item.id, item.id, team())).join('');
    $('inboxTeam').disabled = !getUserId() || !facilitator() || busy;
    $('refreshInbox').disabled = !getUserId() || !team() || busy;
    const relevant = rows.filter(row => (view === 'received' ? row.receiver_team_id : row.sender_team_id) === team());
    const scope = getScope();
    const drafts = view === 'sent' ? (scope?.records.requestDrafts || []).filter(draft => draft.senderTeamId === team()) : [];
    $('requestList').innerHTML = drafts.map(draft => `<article class="request-card"><strong>${html(draft.title)}</strong><p>Draft → ${html(draft.receiverTeamId)}. Save ${html(scope.title)} subject diagram to deliver.</p>
      <button class="button" data-request-draft="${html(draft.id)}" ${!scope.canEdit() ? 'disabled' : ''}>Cancel draft</button></article>`).join('') +
      relevant.map(row => `<button class="request-card" data-request-id="${html(row.id)}" ${busy ? 'disabled' : ''}><strong>${html(row.request_body.title)}</strong>
        <span>${html(view === 'received' ? row.sender_team_id : row.receiver_team_id)} · ${html(row.status)}</span>
        <span>${html(modelText(row.request_body.requestedModel))}${!reads.some(read => read.request_id === row.id && read.read_revision >= row.revision) ? ' · New / updated' : ''}</span></button>`).join('') || '<p>No requests in this view.</p>';
    const pending = rows.filter(row => row.receiver_team_id === team() && !terminal(row)).length;
    notice.disabled = busy;
    badge.textContent = String(pending); badge.hidden = !pending || !getUserId();
    paintDetail();
    paintRegistry();
  }
  async function refresh() {
    if (!repo || !getUserId() || !team() || busy || responseDirty || composer) return;
    const started = epoch, old = new Map(rows.map(row => [row.id, row.revision]));
    busy = true; paint();
    try {
      const [models, inbox] = await Promise.all([repo.registry(), repo.inbox(team())]);
      if (started !== epoch) return;
      registry = models; rows = inbox.requests; reads = inbox.reads; error = ''; registryError = '';
      const changed = rows.find(row => row.revision > (old.get(row.id) || 0) &&
        !reads.some(read => read.request_id === row.id && read.read_revision >= row.revision));
      if (changed) {
        notice.hidden = false;
        notice.textContent = `${changed.receiver_team_id === team() && changed.status === 'Requested' ? 'New request received' : changed.status}: ${changed.request_body.title}`;
        notice.onclick = () => { view = changed.receiver_team_id === team() ? 'received' : 'sent'; $('inboxView').value = view; openInbox(); choose(changed.id); };
      }
      feedback(`Requests for ${team()}. Reading a notice does not accept a request for the team.`);
    } catch (failure) {
      if (started === epoch) { error = failure.message; registryError = failure.message; feedback(error, true); }
    } finally { if (started === epoch) { busy = false; paint(); } }
  }
  async function choose(id) {
    const row = rows.find(item => item.id === id);
    if (!row || busy) return;
    const started = epoch;
    selected = id; responseDirty = false; history = []; results = []; busy = true; paint();
    try {
      const [events, available] = await Promise.all([repo.history(id), repo.results(row.receiver_team_id)]);
      if (started !== epoch) return;
      await repo.read(id, row.revision);
      if (started !== epoch) return;
      history = events; results = available;
      reads = [...reads.filter(read => read.request_id !== id), { request_id: id, read_revision: row.revision }];
      notice.hidden = true;
    } catch (failure) { if (started === epoch) feedback(failure.message, true); }
    finally { if (started === epoch) { busy = false; paint(); } }
  }
  async function act(callback, registryAction = false) {
    if (busy) return false;
    const started = epoch;
    busy = true; paint();
    try { await callback(); return started === epoch; }
    catch (failure) {
      if (started === epoch) {
        feedback(failure.message, true);
        if (registryAction) registryActionError = failure.message;
      }
      return false;
    }
    finally { if (started === epoch) { busy = false; paint(); } }
  }
  $('inboxView').onchange = event => { view = event.target.value; selected = null; paint(); };
  $('inboxTeam').onchange = event => { selectedTeam = event.target.value; selected = null; rows = []; reads = []; refresh(); };
  $('refreshInbox').onclick = () => {
    if (responseDirty && !window.confirm('Discard the unsaved response and refresh this inbox?')) return;
    responseDirty = false; refresh();
  };
  container.addEventListener('input', event => { if (event.target.closest('#requestResponse')) responseDirty = true; });
  container.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.requestId) return choose(button.dataset.requestId);
    if (button.dataset.requestDraft) {
      const scope = getScope();
      if (!scope?.canEdit() || !window.confirm('Cancel this undelivered draft request?')) return;
      scope.records.requestDrafts = scope.records.requestDrafts.filter(draft => draft.id !== button.dataset.requestDraft);
      scope.persist(); paint(); return;
    }
    const row = rows.find(item => item.id === selected);
    if (!row) return;
    if (button.dataset.requestPreview) return openJson(button.dataset.requestPreview === 'input' ? row.request_body.inputResult : row.returned_result);
    if (button.dataset.requestOrigin) {
      try { await openOrigin(row, button.dataset.requestOrigin); }
      catch (failure) { feedback(failure.message, true); }
    }
    if (button.hasAttribute('data-request-cancel') && window.confirm('Cancel this shared request? Its history will remain.')) {
      if (await act(async () => { await repo.respond(row, 'Cancelled', '', null, false); })) {
        responseDirty = false; await refresh(); await choose(row.id);
      }
    }
  });
  container.addEventListener('change', event => {
    if (event.target.name !== 'status' || !event.target.closest('#requestResponse')) return;
    const form = event.target.form, returning = event.target.value === 'Result returned';
    responseDirty = true;
    $('returnFields').hidden = !returning;
    form.elements.result.required = returning;
    form.elements.confirmed.required = returning;
    form.elements.note.required = event.target.value === 'Blocked';
  });
  container.addEventListener('submit', async event => {
    if (event.target.id !== 'requestResponse') return;
    event.preventDefault();
    const form = event.target, row = rows.find(item => item.id === selected);
    const status = form.elements.status.value, note = form.elements.note.value;
    const result = status === 'Result returned' && form.elements.result.value !== '' ? results[Number(form.elements.result.value)] : null;
    const confirmed = form.elements.confirmed.checked;
    if (await act(async () => { await repo.respond(row, status, note, result, confirmed); })) {
      responseDirty = false; await refresh(); await choose(row.id);
    }
  });
  $('buildingForm').onsubmit = async event => {
    event.preventDefault();
    const form = event.target, code = form.elements.code.value.trim().toUpperCase(), name = form.elements.name.value.trim();
    if (await act(async () => { await repo.building(code, name); }, true)) { registryActionError = ''; await refresh(); }
  };
  $('modelRevisionForm').onsubmit = async event => {
    event.preventDefault();
    const form = event.target, building = form.elements.building.value, label = form.elements.label.value.trim(), raw = form.elements.url.value.trim();
    const saved = await act(async () => {
      const url = new URL(raw);
      if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new Error('Use a stable HTTPS source link without credentials, query strings or fragments.');
      await repo.revision(building, label, url.href);
    }, true); if (saved) { registryActionError = ''; await refresh(); }
  };
  function fillRevisions(form, prefix) {
    const building = form.elements[`${prefix}Building`].value;
    form.elements[`${prefix}Revision`].innerHTML = option('', 'Choose IFC revision') +
      registry.revisions.filter(model => model.building_code === building).map(model => option(model.id, model.label)).join('');
  }
  $('closeRequestComposer').onclick = () => { $('requestComposer').close(); composer = null; };
  requestComposer.addEventListener('change', event => {
    const form = event.target.closest('#requestComposeForm');
    if (!form) return;
    if (event.target.name.endsWith('Building')) fillRevisions(form, event.target.name.startsWith('baseline') ? 'baseline' : 'requested');
    if (event.target.name === 'comparison') {
      form.querySelector('#baselineFields').hidden = !event.target.checked;
      for (const name of ['baselineBuilding', 'baselineRevision']) {
        form.elements[name].disabled = !event.target.checked; form.elements[name].required = event.target.checked;
      }
    }
  });
  requestComposer.addEventListener('submit', event => {
    if (event.target.id !== 'requestComposeForm') return;
    event.preventDefault();
    try {
      const scope = getScope(), form = event.target;
      if (!scope?.canEdit() || scope.id !== composer?.focusId || error || registryError) throw new Error('The subject context or registry is no longer available. Reopen the request.');
      const model = prefix => ({ buildingCode: form.elements[`${prefix}Building`].value, revisionId: form.elements[`${prefix}Revision`].value });
      stageInformationRequest(scope.records, composer.wire, { title: form.elements.title.value, instruction: form.elements.instruction.value,
        resultId: form.elements.result.value, requestedModel: model('requested'), baselineModel: form.elements.comparison.checked ? model('baseline') : null },
      { ownTeam: getOwnTeam(), facilitator: facilitator() });
      scope.persist();
      $('requestComposer').close(); composer = null;
      feedback('Request staged only in this subject draft. Save subject diagram to deliver it.');
      view = 'sent'; $('inboxView').value = view; paint();
    } catch (failure) { $('requestComposeFeedback').textContent = failure.message; }
  });
  paint();
  return {
    paint, refresh,
    setClient(client) { repo = createInformationRepository(client); },
    reset() {
      ++epoch; clearInterval(timer); timer = null; busy = false; selected = null; selectedTeam = '';
      rows = []; reads = []; history = []; results = []; registry = { buildings: [], revisions: [] }; error = ''; registryError = ''; registryActionError = ''; responseDirty = false;
      view = 'received'; $('inboxView').value = view;
      notice.hidden = true; $('requestComposer').close(); composer = null; paint();
    },
    async connect() {
      const started = epoch;
      await refresh();
      if (getUserId() && started === epoch) { clearInterval(timer); timer = setInterval(refresh, 30000); }
    },
    compose(wire) {
      const scope = getScope(), source = scope?.records.toolbenchNodes.find(node => node.id === wire.from);
      const target = scope?.records.toolbenchNodes.find(node => node.id === wire.to);
      if (!scope?.canEdit() || !source || !target) throw new Error('Choose an editable shared subject connection.');
      composer = { wire, focusId: scope.id };
      const choices = (source.sharedResults || []).filter(requestJsonEligible);
      const buildings = option('', 'Choose building') + registry.buildings.map(building => option(building.code, `${building.code} - ${building.name}`)).join('');
      $('requestComposeContent').innerHTML = `<p>${html(source.owner)} → ${html(target.owner)} / ${html(target.title)}</p>
        <p>Sending stages a draft. Only Save subject diagram delivers it.</p>
        ${registryError ? `<p class="error">${html(registryError)}</p>` : ''}
        ${!registry.revisions.length ? '<p class="tb-warning">A facilitator must add identified IFC revisions in Settings → Buildings and models first.</p>' : ''}
        ${!choices.length ? '<p class="tb-warning">Share a JSON result marked ready for review using a full commit-specific GitHub file link first.</p>' : ''}
        <form id="requestComposeForm"><fieldset ${registryError || !choices.length || !registry.revisions.length ? 'disabled' : ''}>
        <label>Request title<input name="title" required maxlength="4000" value="${html(target.title)}"></label>
        <label>Exact shared input JSON<select name="result" required>${option('', 'Choose input')}${choices.map(result => option(result.id, `${result.title} - ${result.model}`, source.selectedSharedResultId)).join('')}</select></label>
        <label>Requested building<select name="requestedBuilding" required>${buildings}</select></label>
        <label>Requested IFC revision<select name="requestedRevision" required>${option('', 'Choose IFC revision')}</select></label>
        <label><input name="comparison" type="checkbox"> Compare against a baseline building/model</label>
        <div id="baselineFields" hidden><label>Baseline building<select name="baselineBuilding" disabled>${buildings}</select></label>
        <label>Baseline IFC revision<select name="baselineRevision" disabled>${option('', 'Choose IFC revision')}</select></label></div>
        <label>Expected output / instruction<textarea name="instruction" required maxlength="4000"></textarea></label>
        <p>Confirm the input's recorded model is suitable for this building/revision. No model identity is inferred from JSON contents.</p>
        <button class="button primary">Send request (stage draft)</button></fieldset></form>`;
      $('requestComposeFeedback').textContent = '';
      $('requestComposer').showModal();
    }
  };
}

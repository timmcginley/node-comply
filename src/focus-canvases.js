import { restoreWorkshop, escapeHtml as html } from './workshop-data.js';
import { sameWorkspace, WorkspaceConflict } from './workspace-store.js';
import { FOCUS_AREAS, createFocusRepository, focusPayload, readFocusRecovery, focusRecoveryKey } from './focus-data.js';
import { convertSpeckleSuggestions } from './speckle-implementation.js';

export function mountFocusCanvases({ container, settingsContainer = container, openSettings, getUserId, getAccess, isTransitioning, getActiveTab = () => null, render, reset, onScopeChange, prepareLeaveTeam, onSaved = () => {} }) {
  const backupControls = `<div id="focusBackupControls"><p id="focusSettingsContext">Open a subject diagram to manage its saved version and local backup.</p>
    <div class="tb-small-actions"><button id="focusLoad" class="button">Reload saved version</button>
      <button id="focusDownload" class="button">Download subject diagram</button>
      <button id="focusRecover" class="button">Restore local backup</button>
      <button id="focusKeep" class="button" hidden>Keep saved version</button></div>
    <details><summary>Local backup</summary>
      <p>This account's retained copy in this browser may include unsaved changes. It is not the shared saved version.</p>
      <button id="focusDownloadRecovery" class="button">Download local backup</button>
    </details><p id="focusSettingsFeedback" role="status"></p></div>`;
  container.innerHTML = `<label>Subject<select id="focusCanvas">
    ${FOCUS_AREAS.map(area => `<option value="${area.id}">${html(area.name)} - course-wide</option>`).join('')}</select></label>
    <div id="focusControls" hidden>
      <p>Shared across all teams. Any team member may edit and assign suggestions to any team. Suggestions are plans, not implemented tools.</p>
      <div class="tb-small-actions"><button id="focusSave" class="button primary">Save subject diagram</button>
        <button id="focusResolveBackup" class="button" hidden>Resolve local backup in Settings</button></div>
      <p id="focusFeedback" role="status"></p>
    </div>`;
  if (settingsContainer === container) container.innerHTML += backupControls;
  else settingsContainer.innerHTML = backupControls;
  const $ = id => container.querySelector(`#${id}`) || settingsContainer.querySelector(`#${id}`);
  let focusId = '', records = restoreWorkshop({}), revision = null, repository = null;
  let lastSubject = FOCUS_AREAS[0].id;
  let dirty = false, busy = false, blocked = false, recoveryPending = false, generation = 0;
  let pendingSpeckleConversion = false;
  const selectionKey = () => `masterbpmn:focus-selection:${getUserId()}`;
  const subjectKey = () => `masterbpmn:last-subject:${getUserId()}`;
  const name = () => FOCUS_AREAS.find(area => area.id === focusId)?.name || 'Team';
  const canAccess = () => !!getUserId() && (getAccess().facilitator || getAccess().teams.length > 0);
  const canEdit = () => !!focusId && canAccess() && revision !== null && !busy && !isTransitioning() && !recoveryPending;
  const payload = () => focusPayload(focusId, records);
  const message = (text, error = false) => {
    $('focusFeedback').textContent = text;
    $('focusFeedback').classList.toggle('error', error);
    $('focusSettingsFeedback').textContent = text;
    if (error) console.error(text);
  };
  function update() {
    if (pendingSpeckleConversion && canEdit()) {
      persist();
      message('Legacy Speckle steps are suggestions in this draft. Save subject diagram to share; original configuration and histories are retained.');
      return;
    }
    $('focusCanvas').value = focusId || lastSubject;
    $('focusCanvas').disabled = busy || isTransitioning();
    $('focusControls').hidden = !focusId;
    $('focusSettingsContext').textContent = focusId ? `${name()} subject diagram. Reload uses the shared saved version; restore uses this browser's local backup.` : 'Open a subject diagram to manage its saved version and local backup.';
    $('focusResolveBackup').hidden = !recoveryPending && !blocked;
    $('focusSave').disabled = !canEdit() || !dirty || blocked;
    $('focusLoad').disabled = !focusId || !getUserId() || busy || isTransitioning();
    $('focusDownload').disabled = !focusId || busy;
    $('focusRecover').disabled = !focusId || !canAccess() || revision === null || busy || isTransitioning();
    $('focusDownloadRecovery').disabled = !focusId || !getUserId() || busy || isTransitioning();
    $('focusKeep').hidden = !recoveryPending;
    $('focusKeep').disabled = busy || isTransitioning();
    render();
  }
  function recovery() {
    return readFocusRecovery(localStorage, focusId, getUserId());
  }
  function retain() {
    localStorage.setItem(focusRecoveryKey(focusId, getUserId()), JSON.stringify({
      payload: payload(), baseRevision: revision, capturedAt: new Date().toISOString()
    }));
  }
  function persist() {
    pendingSpeckleConversion = false;
    dirty = true;
    try {
      retain();
      message(`${name()} has unsaved changes. Local backup updated; Save subject diagram to share them.`);
    } catch (error) { message(`Local backup failed: ${error.message}. Download the subject diagram in Settings before leaving.`, true); }
    update();
  }
  function mayLeave() {
    return !dirty || window.confirm('This subject diagram has unsaved changes. Keep them only in this browser and continue? Download in Settings first if local backup failed.');
  }
  async function run(action) {
    if (busy) return;
    const started = generation;
    busy = true;
    update();
    try { await action(() => generation === started); }
    catch (error) { if (generation === started) message(error.message, true); }
    finally {
      if (generation === started) {
        busy = false;
        if (pendingSpeckleConversion && canEdit()) {
          persist();
          message('Legacy Speckle steps are suggestions in this draft. Save subject diagram to share; original configuration and histories are retained.');
        }
        update();
      }
    }
  }
  async function load(valid) {
    if (!getUserId()) {
      records = restoreWorkshop({});
      revision = null;
      dirty = false;
      recoveryPending = false;
      reset();
      message('Sign in through Profile to view subject diagrams, then set your team to edit.');
      return;
    }
    message(`Loading ${name()} saved subject diagram...`);
    const saved = await repository.load(focusId);
    if (!valid()) return;
    records = restoreWorkshop(saved?.payload.records || {});
    pendingSpeckleConversion = convertSpeckleSuggestions(records) > 0;
    revision = saved?.revision || 0;
    dirty = false;
    blocked = false;
    recoveryPending = false;
    reset();
    message(`${name()}: ${saved ? `saved version ${revision}` : 'no saved version yet'}. ${canAccess() ? 'Changes are shared only after saving.' : 'Set My team in Profile to edit.'}`);
    try {
      const draft = recovery();
      recoveryPending = !!draft && !sameWorkspace(draft.payload, saved?.payload || payload());
      if (recoveryPending) message('A different local backup exists. In Settings, choose Restore local backup or Keep saved version before editing. You can download the backup there first.');
    } catch (error) {
      if (pendingSpeckleConversion) recoveryPending = true;
      message(`Diagram loaded, but local backup could not be read: ${error.message}. Backup is unchanged. See Settings.`, true);
    }
  }
  async function switchTo(next) {
    if (busy || isTransitioning()) return false;
    if (next === focusId) return true;
    if (!mayLeave() || (!focusId && !prepareLeaveTeam())) {
      $('focusCanvas').value = focusId || lastSubject;
      return false;
    }
    focusId = next;
    if (focusId) lastSubject = focusId;
    records = restoreWorkshop({});
    revision = null;
    dirty = false;
    blocked = false;
    recoveryPending = false;
    pendingSpeckleConversion = false;
    reset();
    onScopeChange();
    if (getUserId()) {
      try {
        sessionStorage.setItem(selectionKey(), focusId);
        sessionStorage.setItem(subjectKey(), lastSubject);
      }
      catch (error) { message(`Canvas selection could not be retained across refresh: ${error.message}.`, true); }
    }
    if (focusId) await run(load);
    else update();
    return true;
  }
  $('focusCanvas').addEventListener('change', event => switchTo(event.target.value));
  $('focusResolveBackup').addEventListener('click', () => openSettings?.());
  $('focusLoad').addEventListener('click', () => {
    if (!mayLeave()) return;
    run(async valid => {
      try { await load(valid); }
      catch (error) {
        if (valid()) { revision = null; blocked = true; reset(); }
        throw new Error(`Canvas reload failed. The displayed canvas remains available for download, read-only. ${error.message}`);
      }
    });
  });
  $('focusSave').addEventListener('click', () => {
    if (!canEdit() || blocked || !dirty) return;
    run(async valid => {
      const document = payload();
      try { retain(); }
      catch (error) { message(`Local backup failed: ${error.message}. Attempting online save; keep this page open.`, true); }
      try {
        const saved = await repository.save(focusId, revision, document);
        if (!valid()) return;
        revision = saved.revision;
        if (saved.payload) records = restoreWorkshop(saved.payload.records);
        dirty = false;
        message(`Saved ${name()} subject diagram version ${revision}.`);
        try { retain(); }
        catch (error) { message(`Version ${revision} WAS saved, but local backup failed: ${error.message}. Download in Settings.`, true); }
        onSaved();
      } catch (error) {
        if (valid() && error instanceof WorkspaceConflict) blocked = true;
        throw error;
      }
    });
  });
  function download(canvasDocument, suffix) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(canvasDocument, null, 2)], { type: 'application/json' }));
    link.download = `${focusId}-${suffix}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  }
  $('focusDownload').addEventListener('click', () => {
    try { download(payload(), 'course-canvas'); }
    catch (error) { message(error.message, true); }
  });
  $('focusDownloadRecovery').addEventListener('click', () => {
    try {
      const draft = recovery();
      if (!draft) throw new Error('No local backup exists for this account and subject.');
      download(draft.payload, 'canvas-recovery');
    } catch (error) { message(error.message, true); }
  });
  $('focusRecover').addEventListener('click', () => {
    if (!canAccess() || revision === null || busy || isTransitioning()) return;
    try {
      const draft = recovery();
      if (!draft) throw new Error('No local backup exists for this account and subject.');
      if (!window.confirm(`Replace the displayed ${name()} diagram with its local backup? Review it before saving over online version ${revision}.`)) return;
      records = restoreWorkshop(draft.payload.records);
      convertSpeckleSuggestions(records);
      recoveryPending = false;
      if (pendingSpeckleConversion && canEdit()) persist();
      blocked = false;
      reset();
      persist();
    } catch (error) { message(error.message, true); }
  });
  $('focusKeep').addEventListener('click', () => {
    if (!window.confirm('Keep the saved version? Your next change will replace its local backup. Download the backup in Settings first if needed.')) return;
    recoveryPending = false;
    message('Using the loaded canvas. Nothing has been saved.');
    update();
  });
  window.addEventListener('beforeunload', event => {
    if (dirty) { event.preventDefault(); event.returnValue = ''; }
  });
  return {
    get active() { return !!focusId; },
    get title() { return name(); },
    get id() { return focusId; },
    get records() { return records; },
    canEdit, persist, mayLeave, update,
    setClient(client) { repository = createFocusRepository(client); },
    async sessionChanged() {
      ++generation;
      busy = false;
      records = restoreWorkshop({});
      revision = null;
      dirty = false;
      pendingSpeckleConversion = false;
      blocked = false;
      recoveryPending = false;
      try {
        const savedFocus = getUserId() ? sessionStorage.getItem(selectionKey()) : null;
        const savedSubject = getUserId() ? sessionStorage.getItem(subjectKey()) : null;
        const valid = id => FOCUS_AREAS.some(area => area.id === id);
        lastSubject = valid(savedFocus) ? savedFocus : valid(savedSubject) ? savedSubject : FOCUS_AREAS[0].id;
        focusId = getActiveTab() === 'subjects' ? lastSubject :
          getActiveTab() === 'diagrams' ? '' : valid(savedFocus) ? savedFocus : '';
      } catch (error) {
        lastSubject = FOCUS_AREAS[0].id;
        focusId = getActiveTab() === 'subjects' ? lastSubject : '';
        message(`Saved canvas selection could not be read: ${error.message}.`, true);
      }
      reset();
      onScopeChange();
      if (focusId) await run(load);
      else update();
    },
    showTeam() { return switchTo(''); },
    showSubject(id) {
      if (!FOCUS_AREAS.some(area => area.id === id)) throw new Error('Unknown subject diagram.');
      return switchTo(id);
    },
    showSubjects() { return switchTo(lastSubject); }
  };
}

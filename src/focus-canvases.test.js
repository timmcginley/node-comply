import test from 'node:test';
import assert from 'node:assert/strict';
import { mountFocusCanvases } from './focus-canvases.js';
import { focusPayload } from './focus-data.js';
import { restoreWorkshop } from './workshop-data.js';

function fixture(t, separateSettings = false) {
  const state = { user: 'user', teams: ['ARC-01'], tab: 'design', leaveTeam: true, confirm: true, transitioning: false, loads: [], settingsOpened: 0 };
  const storage = () => {
    const data = new Map();
    return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  };
  for (const [key, value] of Object.entries({
    localStorage: storage(), sessionStorage: storage(),
    window: { confirm: () => state.confirm, addEventListener() {} }
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }
  const elements = new Map();
  const container = { innerHTML: '', querySelector(selector) {
    if (!elements.has(selector)) elements.set(selector, {
      value: '', classList: { toggle() {} }, listeners: {},
      addEventListener(type, handler) { this.listeners[type] = handler; },
      fire(type) { return this.listeners[type]({ target: this }); }
    });
    return elements.get(selector);
  } };
  const canvas = mountFocusCanvases({
    container, settingsContainer: separateSettings ? { innerHTML: '', querySelector: selector => container.querySelector(selector) } : container,
    getUserId: () => state.user, getAccess: () => ({ teams: state.teams }),
    isTransitioning: () => state.transitioning, getActiveTab: () => state.tab,
    openSettings: () => { ++state.settingsOpened; },
    render() {}, reset() {}, onScopeChange() {}, prepareLeaveTeam: () => state.leaveTeam
  });
  canvas.setClient({ from() {
    return { select() { return this; }, eq(_key, id) { this.id = id; return this; },
      async maybeSingle() {
        state.loads.push(this.id);
        return { data: { revision: 1, payload: focusPayload(this.id, restoreWorkshop({})) }, error: null };
      }
    };
  } });
  canvas.update();
  return { canvas, state, container, element: id => container.querySelector(`#${id}`) };
}

test('subject selector excludes the team canvas and remembers the subject across team tab visits', async t => {
  const { canvas, container, element, state } = fixture(t);
  assert.doesNotMatch(container.innerHTML, /option value=""/);
  assert.equal(canvas.active, false);
  assert.equal(await canvas.showSubjects(), true);
  assert.equal(element('focusCanvas').value, 'architecture');
  element('focusCanvas').value = 'materials';
  await element('focusCanvas').fire('change');
  assert.equal(await canvas.showTeam(), true);
  assert.equal(canvas.active, false);
  assert.equal(element('focusCanvas').value, 'materials');
  assert.equal(await canvas.showSubjects(), true);
  assert.equal(element('focusCanvas').value, 'materials');
  assert.deepEqual(state.loads, ['architecture', 'materials', 'materials']);
});

test('legacy subject blocks become unsaved suggestions only when access is available, without rewriting shared data or conflicting backups', async t => {
  const { canvas, state, element } = fixture(t);
  const legacy = focusPayload('architecture', { toolbenchNodes: [{
    id: 'model', kind: 'capture', title: 'Student model', owner: 'ARC-01',
    functionId: 'speckle.capture-model', functionVersion: 1, inputs: [], outputs: [{ id: 'out', label: 'Model' }]
  }] });
  const original = structuredClone(legacy);
  canvas.setClient({ from: () => ({ select() { return this; }, eq() { return this; },
    maybeSingle: async () => ({ data: { revision: 1, payload: legacy }, error: null }) }) });
  state.teams = [];
  await canvas.showSubjects();
  assert.equal(canvas.records.toolbenchNodes[0].kind, 'suggestion');
  assert.equal(element('focusSave').disabled, true);
  assert.deepEqual(legacy, original);
  state.teams = ['ARC-01'];
  canvas.update();
  assert.equal(element('focusSave').disabled, false);
  const backupKey = 'masterbpmn:focus:architecture:recovery:user';
  assert.equal(JSON.parse(localStorage.getItem(backupKey)).payload.records.toolbenchNodes[0].implementationMode, 'planning');

  const different = structuredClone(legacy);
  different.records.toolbenchNodes[0].note = 'Unsaved student notes';
  const stored = JSON.stringify({ payload: different, baseRevision: 1 });
  localStorage.setItem(backupKey, stored);
  await canvas.showTeam();
  await canvas.showSubjects();
  assert.equal(localStorage.getItem(backupKey), stored);
  assert.equal(element('focusSave').disabled, true);
  assert.equal(element('focusKeep').hidden, false);
});

test('subject controls keep saving contextual and move routine backup actions to Settings', t => {
  const { container } = fixture(t, true);
  assert.match(container.innerHTML, /Save subject diagram/);
  assert.match(container.innerHTML, /Resolve local backup in Settings/);
  assert.doesNotMatch(container.innerHTML, /id="focusLoad"|id="focusRecover"|id="focusDownloadRecovery"/);
});

test('cancelled team or subject departure retains the current scope and records', async t => {
  const { canvas, state, element } = fixture(t);
  state.leaveTeam = false;
  assert.equal(await canvas.showSubjects(), false);
  assert.equal(canvas.active, false);
  assert.deepEqual(state.loads, []);
  state.leaveTeam = true;
  await canvas.showSubjects();
  const records = canvas.records;
  canvas.persist();
  state.confirm = false;
  assert.equal(await canvas.showTeam(), false);
  assert.equal(canvas.active, true);
  assert.equal(canvas.records, records);
  assert.equal(element('focusCanvas').value, 'architecture');
  state.transitioning = true;
  assert.equal(await canvas.showTeam(), false);
});

test('Settings shortcut retains the active subject draft and backup actions need a loaded subject', async t => {
  const { canvas, state, element } = fixture(t, true);
  assert.equal(element('focusLoad').disabled, true);
  assert.equal(element('focusRecover').disabled, true);
  await canvas.showSubjects();
  canvas.records.dependencies.push({ id: 'unsaved-handoff' });
  canvas.persist();
  const records = canvas.records;
  element('focusResolveBackup').fire('click');
  assert.equal(state.settingsOpened, 1);
  assert.equal(canvas.records, records);
  assert.equal(element('focusCanvas').value, 'architecture');
  assert.equal(element('focusLoad').disabled, false);
  assert.match(element('focusSettingsContext').textContent, /Architecture subject diagram/);
});

test('session restoration respects the visible tab and remembers the subject per account', async t => {
  const { canvas, state, element } = fixture(t);
  sessionStorage.setItem('masterbpmn:focus-selection:user', 'structure');
  await canvas.sessionChanged();
  assert.equal(canvas.active, true);
  assert.equal(element('focusCanvas').value, 'structure');
  state.tab = 'diagrams';
  await canvas.sessionChanged();
  assert.equal(canvas.active, false);
  assert.equal(element('focusCanvas').value, 'structure');
  await canvas.showTeam();
  await canvas.showSubjects();
  assert.equal(element('focusCanvas').value, 'structure');
  state.user = 'other';
  state.tab = 'subjects';
  await canvas.sessionChanged();
  assert.equal(element('focusCanvas').value, 'architecture');
});

test('signed-out subject tabs stay subject-only and read-only without loading another account data', async t => {
  const { canvas, state, element } = fixture(t);
  await canvas.showSubjects();
  state.user = null;
  state.tab = 'subjects';
  const previousLoads = state.loads.length;
  await canvas.sessionChanged();
  assert.equal(canvas.active, true);
  assert.equal(canvas.canEdit(), false);
  assert.equal(element('focusControls').hidden, false);
  assert.equal(state.loads.length, previousLoads);
  assert.deepEqual(canvas.records, restoreWorkshop({}));
  assert.equal(await canvas.showTeam(), true);
});

test('canvas and recovery downloads export their respective JSON documents', async t => {
  const { canvas, element } = fixture(t);
  const downloads = [];
  const revoked = [];
  let blob;
  for (const [key, value] of Object.entries({
    document: {
      createElement(tag) {
        assert.equal(tag, 'a');
        return { click() { downloads.push({ name: this.download, href: this.href, blob }); } };
      }
    },
    URL: {
      createObjectURL(value) { blob = value; return `blob:canvas-${downloads.length}`; },
      revokeObjectURL(value) { revoked.push(value); }
    }
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }

  await canvas.showSubjects();
  canvas.records.dependencies.push({ id: 'current' });
  element('focusDownload').fire('click');
  assert.equal(downloads.length, 1);
  assert.equal(downloads[0].name, 'architecture-course-canvas.json');
  assert.equal(downloads[0].blob.type, 'application/json');
  assert.deepEqual(JSON.parse(await downloads[0].blob.text()), focusPayload('architecture', canvas.records));

  canvas.persist();
  const savedDraft = focusPayload('architecture', canvas.records);
  canvas.records.dependencies.push({ id: 'after-recovery' });
  element('focusDownloadRecovery').fire('click');
  assert.equal(downloads.length, 2);
  assert.equal(downloads[1].name, 'architecture-canvas-recovery.json');
  assert.equal(downloads[1].blob.type, 'application/json');
  assert.deepEqual(JSON.parse(await downloads[1].blob.text()), savedDraft);
  assert.deepEqual(revoked, downloads.map(download => download.href));
});

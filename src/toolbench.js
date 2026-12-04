import { escapeHtml as html } from './workshop-data.js';
import { SIX_CATEGORIES, suggestionDetails, captureDesignClaim, makeBlock, projectBpmn, wireError, saveWireHandoff, removeWire, removeBlock, blockWarnings } from './toolbench-data.js';
import { isCapture } from './speckle-client.js';
import { mountSpeckle } from './speckle.js';
import { mountElementFlow } from './element-flow.js';
import { isPropertyLoader, isElementFunction, isElementCapture, isElementCount, isValueDisplay, elementStatus } from './element-data.js';
import { selectionBounds, blocksInSelection, blockSummary, canvasShortcut, copyPatch, pastePatch } from './toolbench-edit.js';
import { addSharedResult, addExchange } from './handoff-data.js';
import { sharedResultDetails, exchangeDetails } from './handoff-ui.js';
import { implementationUrl, isFunctionBlock, blockDisplayTitle } from './implementation-data.js';
import { createAnalysisBrowser } from './github-analysis-ui.js';
import { hasSpeckleImplementation, speckleEnabled } from './speckle-implementation.js';
import './toolbench.css';

const width = 260;
const rowHeight = 30;
const number = value => Number.isFinite(value) ? value : 30;
const functionCategory = node => isCapture(node) || isPropertyLoader(node) || isElementCapture(node) ? 'Capture' : isElementCount(node) ? 'Calculate' :
  isValueDisplay(node) ? 'Communicate' : SIX_CATEGORIES.includes(node.category) ? node.category : '';
const option = (value, title, selected) => `<option value="${html(value)}" ${selected === value ? 'selected' : ''}>${html(title)}</option>`;

export function mountToolbench({ container, getRecords, getTeam, getTeams, getOwnTeam = () => '', getAccess = () => ({}), getTitle = () => 'Toolbench', isSubject = () => false, getDiagramStatus = () => ({}), resolveBackup, openTeamDiagram, openFunction, openJsonResult, sendRequest, openRequests, onSelectionChange = () => {}, modelers, isSourceReady, canEdit, getUserId, prepareLeave, persist, revealSource }) {
  container.innerHTML = `<div class="tb-page">
    <span id="tbTitle" hidden>${html(getTitle())}</span>
    <div id="tbSpeckle" hidden></div>
    <div class="tb-layout">
      <nav class="tb-toolbox" aria-label="Canvas tools">
        <button class="tb-tool" id="tbPointer" aria-pressed="true" title="Select and move"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 3 14 7-7 2-2 7z"/></svg><span>Pointer</span></button>
        <button class="tb-tool" id="tbEraser" aria-pressed="false" title="Click blocks or wires to delete; Escape returns to Pointer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 14 9-10 7 7-9 10H8zm5-5 7 7M11 21h10"/></svg><span>Eraser</span></button>
        <button class="tb-tool" id="tbNewBlock" aria-haspopup="dialog" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3h18v18H3zM12 7v10M7 12h10"/></svg><span>New block</span></button>
      </nav>
      <dialog id="tbChooser" class="tb-dialog" aria-labelledby="tbChooserTitle">
        <div class="tb-dialog-heading"><h2 id="tbChooserTitle">New block</h2><button class="button" data-tb-close="tbChooser">Close</button></div>
        <p>Choose a block, then click an empty canvas location to place it. Escape cancels.</p>
        <div class="tb-tray"><h3>Function</h3>
        <label>Six-C category<select id="tbSuggestionCategory">${SIX_CATEGORIES.map(category => option(category, category, 'Capture')).join('')}</select></label>
        <button class="button" id="tbAddSuggestion">+ Suggestion</button>
        <button class="button" data-tb-add="data">+ Information input</button>
        <small>Suggestions do not execute code. Edit function details in Function.</small><details><summary>Suggestion starters</summary>
        <details data-tb-category="Capture"><summary>Capture</summary><button class="tb-tray-item" id="tbAddCapture">Model reference<small>Identify the model and version</small></button>
          <button class="tb-tray-item" id="tbAddProperties">Read model data<small>Describe the data your analysis needs</small></button>
          <button class="tb-tray-item" id="tbAddElements">Select IFC elements<small>Plan a subset, e.g. IfcWindow</small></button></details>
        <details data-tb-category="Calculate"><summary>Calculate</summary><button class="tb-tray-item" id="tbAddCount">Count elements<small>Plan a count of selected elements</small></button></details>
        <details data-tb-category="Communicate"><summary>Communicate</summary><button class="tb-tray-item" id="tbAddDisplay">Display result<small>Plan how to communicate your output</small></button></details></details>
        <details><summary>Earlier planning blocks</summary><p>Existing patches remain editable. These are sketches, not executable functions.</p>
        <button class="button" data-tb-add="activity">+ Tool / activity</button>
        <button class="button" data-tb-add="assumption">+ Provisional input</button>
        <details open><summary>Your claims &amp; plans</summary><div id="tbPlans"></div></details>
        <small>Solid wires: proposed information.<br>Dashed grey: process order, not data.<br>Dotted blue: BPMN data associations.</small>
        </details>
        </div>
      </dialog>
      <div class="tb-stage" id="tbStage" aria-label="Visual tool planning canvas" tabindex="0">
        <div id="tbSizer"><div id="tbWorld"><svg id="tbWires" aria-label="Connections"></svg><div id="tbBlocks"></div></div></div>
        <div id="tbEmpty">Add a six-C suggestion, then link its local analysis.<br>Optional Speckle controls require an explicit implementation choice.</div>
      </div>
      <dialog id="tbDetails" class="tb-dialog" aria-labelledby="tbDetailsTitle">
        <div class="tb-dialog-heading"><h2 id="tbDetailsTitle">Selection details</h2><button class="button" data-tb-close="tbDetails">Close</button></div>
        <p id="tbDialogFeedback" role="status"></p>
        <div class="tb-inspector" id="tbInspector" aria-label="Selected block or connection"></div>
      </dialog>
      <div id="tbFunctionInspector"></div>
    </div>
    <p id="tbFunctionFeedback" role="status" hidden></p>
    <footer class="tb-footer">
      <div class="tb-feedback"><p id="tbWorkspaceFeedback" role="status"></p><p id="tbFeedback" role="status">Select a block or connection. Double-click a block to edit; drag between sockets to connect.</p><small id="tbClipboard" hidden></small></div>
      <div class="tb-context-actions">
        <span id="tbSelection"></span><button class="button" id="tbEdit" hidden>Edit</button>
        <button class="button" id="tbRequestAction" data-tb-send-request hidden>Send request</button>
        <button class="button" id="tbDelete" hidden>Delete</button>
        <button class="button" id="tbCopy" hidden>Copy</button>
        <button class="button" id="tbPaste" hidden>Paste</button>
        <button class="button" id="tbResolveBackup" hidden>Resolve local backup in Settings</button>
      </div>
      <div class="tb-zoom"><button class="button" id="tbFit">Fit</button><label>Zoom<select id="tbZoom"><option value="0.5">50%</option><option value="0.75">75%</option><option value="1" selected>100%</option></select></label></div>
    </footer>
  </div>`;
  const $ = id => container.querySelector(`#${id}`);
  let selected = null, pending = null, gesture = null, zoom = 1;
  let tool = 'pointer', placement = null, placingAt = null;
  const selection = new Map();
  let clipboard = null, clipboardSource = null, pasteCount = 0, skipCanvasClick = false, userId = getUserId();
  const analysisBrowser = createAnalysisBrowser({ openJsonResult });
  const previewChoices = new Map();
  const jsonChoices = node => [
    ...(node.sharedResults || []).filter(result => /^https:\/\/(?:github\.com|raw\.githubusercontent\.com)\//.test(result.url) && /\.json(?:[?#]|$)/i.test(result.url))
      .map(result => ({ key: `shared:${result.id}`, result })),
    ...analysisBrowser.availableResults(node)
  ];
  const approach = node => node.implementationMode || (node.analysisLink ? 'github' : 'planning');
  const approachOptions = node => `${option('planning', 'Suggestion', approach(node))}
    <option value="github" ${approach(node) === 'github' ? 'selected' : ''} ${node.analysisLink ? '' : 'disabled'}>GitHub${node.analysisLink ? '' : ' (link A4 in Function)'}</option>
    ${hasSpeckleImplementation(node) ? `<option value="speckle" ${approach(node) === 'speckle' ? 'selected' : ''} ${node.functionVersion === 1 ? '' : 'disabled'}>Speckle</option>` : ''}`;
  const records = () => getRecords();
  const nodes = () => records().toolbenchNodes;
  const wires = () => records().toolbenchWires;
  const findNode = id => nodes().find(node => node.id === id);
  const height = node => {
    const summaryRows = isFunctionBlock(node) ? 0 : blockSummary(node, records()).length;
    return (isFunctionBlock(node) ? 132 : 97) + Math.max(node.inputs.length, node.outputs.length, isFunctionBlock(node) ? 1 : 0) * rowHeight +
      (isValueDisplay(node) ? 90 : 0) + (summaryRows ? summaryRows * 42 + 8 : 0);
  };
  const selectionKey = item => `${item.type}:${item.id}`;
  const selectedNodes = () => [...selection.values()].filter(item => item.type === 'node').map(item => item.id);
  function choose(item, additive = false) {
    const key = selectionKey(item);
    if (!additive) selection.clear();
    if (additive && selection.has(key)) selection.delete(key);
    else selection.set(key, item);
    selected = selection.get(key) || [...selection.values()].at(-1) || null;
  }
  function focusSelection() {
    if (!selected) { $('tbStage').focus(); return; }
    const controls = container.querySelectorAll('[data-tb-select], [data-tb-wire]');
    [...controls].find(control => (selected?.type === 'node' ? control.dataset.tbSelect : control.dataset.tbWire) === selected?.id)?.focus();
  }
  const source = () => isSourceReady() ? projectBpmn(modelers.general) : { nodes: [], wires: [] };
  const feedback = text => {
    const message = tool === 'place' && placement ? `Click an empty canvas location to place ${placement.title}. Escape cancels.` : text;
    $('tbFeedback').textContent = message;
    $('tbDialogFeedback').textContent = message;
    $('tbFunctionFeedback').textContent = message;
  };
  function refreshStatus() {
    const status = getDiagramStatus();
    $('tbWorkspaceFeedback').textContent = status.text || '';
    $('tbWorkspaceFeedback').classList.toggle('error', !!status.error);
    $('tbResolveBackup').hidden = !status.backup;
  }
  function setTool(next) {
    restoreMove();
    escapeSelection();
    tool = next;
    if (next !== 'place') placement = null;
    $('tbStage').dataset.tool = next;
    for (const [id, mode] of [['tbPointer', 'pointer'], ['tbEraser', 'eraser'], ['tbNewBlock', 'place']]) {
      $(id).setAttribute('aria-pressed', String(mode === next));
    }
  }
  function closeDetails() {
    if ($('tbDetails').open) $('tbDetails').close();
  }
  function editSelection() {
    if (selection.size !== 1 || !selected) return;
    const node = selected.type === 'node' ? findNode(selected.id) : null;
    if (node && isFunctionBlock(node) && openFunction) {
      setTool('pointer');
      closeDetails();
      return Promise.resolve(openFunction(node.id)).catch(error => feedback(error.message));
    }
    $('tbDetailsTitle').textContent = node ? 'Block details' : 'Connection details';
    $('tbDialogFeedback').textContent = '';
    $('tbDetails').showModal();
    render();
  }
  let elementFlow = null;
  let speckleSetup = null;
  const speckle = mountSpeckle({ container: $('tbSpeckle'), getUserId, canEdit, getRecords, persist, prepareLeave, feedback,
    onConnectionChange: () => { elementFlow?.reset(); render(); } });
  elementFlow = mountElementFlow({ getRecords, canEdit, readProperties: (reference, onProgress) => speckle.readProperties(reference, onProgress), persist, feedback,
    selectNode: id => { choose({ type: 'node', id }); render(); focusSelection(); } });
  const save = () => persist();
  function ensureSpeckle() {
    if (!speckleSetup) {
      speckleSetup = speckle.init();
      speckleSetup.then(() => render(), error => feedback(error.message));
    }
    return speckleSetup;
  }
  const escapeSelection = () => { pending = null; gesture = null; $('tbPreview')?.remove(); $('tbMarquee')?.remove(); };
  function restoreMove() {
    if (gesture?.type !== 'node') return;
    for (const original of gesture.positions) {
      const node = findNode(original.id);
      if (node) Object.assign(node, { x: original.x, y: original.y });
    }
  }

  function deleteSelected() {
    if (!canEdit()) return feedback('This workspace is read-only. Resolve access or the browser recovery choice before editing.');
    if (!selection.size) return feedback('Select blocks or wires to delete.');
    const blockIds = selectedNodes();
    for (const id of blockIds) if (findNode(id)) removeBlock(id, records());
    for (const item of selection.values()) if (item.type === 'wire') removeWire(item.id, records());
    escapeSelection();
    selection.clear();
    selected = null;
    closeDetails();
    save();
    $('tbStage').focus();
    feedback('Selected items and attached wires deleted from the draft. BPMNs and archived records are unchanged. Save this canvas to commit.');
  }
  $('tbDelete').addEventListener('click', deleteSelected);
  $('tbPointer').addEventListener('click', () => { setTool('pointer'); feedback('Pointer: select, move or connect blocks.'); });
  $('tbEraser').addEventListener('click', () => {
    if (!canEdit()) return;
    setTool('eraser');
    feedback('Eraser: click a block or wire to delete it from the draft. Escape or Pointer finishes.');
  });
  $('tbNewBlock').addEventListener('click', () => {
    if (!canEdit()) return;
    setTool('pointer');
    $('tbChooser').showModal();
  });
  $('tbEdit').addEventListener('click', editSelection);
  $('tbResolveBackup').addEventListener('click', () => resolveBackup?.());
  for (const id of ['tbChooser', 'tbDetails']) {
    $(id).addEventListener('close', () => {
      if (id === 'tbDetails') render();
      $('tbStage').focus({ preventScroll: true });
    });
  }
  function copySelected() {
    try {
      clipboard = copyPatch(records(), selectedNodes());
      clipboardSource = records();
      pasteCount = 0;
      render();
      focusSelection();
      feedback(`Copied ${clipboard.nodes.length} block(s) and ${clipboard.wires.length} internal wire(s). Switch Team/Subject diagrams or choose another subject, then Paste. Results are not copied.`);
    } catch (error) { feedback(error.message); }
  }
  function pasteSelected() {
    if (!canEdit()) return feedback('This canvas is read-only. You can paste only into an editable canvas.');
    try {
      const pasted = pastePatch(clipboard, records(), {
        x: $('tbStage').scrollLeft / zoom + 60 + pasteCount * 24,
        y: $('tbStage').scrollTop / zoom + 60 + pasteCount * 24,
        teamId: getTeam().id, keepSourceLinks: clipboardSource === records()
      });
      ++pasteCount;
      escapeSelection();
      selection.clear();
      for (const node of pasted.nodes) selection.set(`node:${node.id}`, { type: 'node', id: node.id });
      for (const wire of pasted.wires) selection.set(`wire:${wire.id}`, { type: 'wire', id: wire.id });
      selected = { type: 'node', id: pasted.nodes[0].id };
      save();
      focusSelection();
      feedback(`Pasted ${pasted.nodes.length} block(s) and ${pasted.wires.length} internal wire(s). Settings retained; results cleared. Save this canvas to commit.`);
    } catch (error) { feedback(error.message); }
  }
  $('tbCopy').addEventListener('click', copySelected);
  $('tbPaste').addEventListener('click', pasteSelected);

  function point(nodeId, portId, direction) {
    const node = findNode(nodeId);
    if (!node) return null;
    const ports = direction === 'out' ? node.outputs : node.inputs;
    const index = ports.findIndex(port => port.id === portId);
    const socket = [...container.querySelectorAll('.tb-socket')].find(item =>
      item.dataset.tbNode === nodeId && item.dataset.tbPortId === portId && item.dataset.tbDirection === direction)?.querySelector('i');
    const rect = socket?.getBoundingClientRect(), world = $('tbWorld').getBoundingClientRect();
    if (rect?.width && world.width) return { x: (rect.left + rect.width / 2 - world.left) / zoom, y: (rect.top + rect.height / 2 - world.top) / zoom };
    return { x: number(node.x) + (direction === 'out' ? width : 0), y: number(node.y) + (index < 0 ? height(node) / 2 :
      isFunctionBlock(node) ? (index === 0 ? 125 : 135 + index * rowHeight) : 99 + index * rowHeight) };
  }
  const path = (from, to) => {
    const bend = Math.max(50, Math.abs(to.x - from.x) / 2);
    return `M ${from.x} ${from.y} C ${from.x + bend} ${from.y}, ${to.x - bend} ${to.y}, ${to.x} ${to.y}`;
  };
  function drawWires() {
    $('tbWires').innerHTML = `<defs><marker id="tbArrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8" fill="#8b99a8"/></marker></defs>` +
      wires().map(wire => {
        const from = point(wire.from, wire.fromPort, 'out');
        const to = point(wire.to, wire.toPort, 'in');
        if (!from || !to) return '';
        const name = wire.label || (wire.kind === 'sequence' ? 'Process order (not data)' : 'Information ?');
        return `<g class="tb-wire ${html(wire.kind)} ${selection.has(`wire:${wire.id}`) ? 'selected' : ''}" data-tb-wire="${html(wire.id)}" tabindex="0" role="button" aria-label="${html(name)}" aria-pressed="${selection.has(`wire:${wire.id}`)}">
          <title>${html(name)}</title><path class="tb-wire-hit" d="${path(from, to)}"/><path class="tb-wire-line" d="${path(from, to)}" ${wire.kind === 'sequence' ? 'marker-end="url(#tbArrow)"' : ''}/>
          <text x="${(from.x + to.x) / 2}" y="${(from.y + to.y) / 2 - 8}" text-anchor="middle">${html(name.length > 34 ? `${name.slice(0, 31)}...` : name)}</text></g>`;
      }).join('');
  }

  function renderInspector(projection) {
    const inspector = $('tbInspector');
    speckle.clearInspector();
    elementFlow.clearInspector();
    const functionView = container.classList.contains('function-view');
    const host = $(functionView ? 'tbFunctionInspector' : 'tbDetails');
    if (inspector.parentElement !== host) host.append(inspector);
    if (!functionView && !$('tbDetails').open) {
      inspector.innerHTML = '';
      return;
    }
    if (selection.size > 1) {
      inspector.innerHTML = `<h3>${selection.size} items selected</h3><p>${selectedNodes().length} blocks and ${selection.size - selectedNodes().length} wires.</p><p>Drag on empty canvas to select blocks; hold Shift/Ctrl/Cmd to add. Copy includes every wire between selected blocks, not wires to other blocks. Switch Team/Subject diagrams or choose another subject, then Paste without calculated results. Delete removes selected items and wires attached to deleted blocks.</p>`;
      return;
    }
    if (!selected) {
      if (container.classList.contains('function-view')) {
        inspector.innerHTML = '<h3>Choose a function</h3><p>Select an existing function or create one above.</p>';
        return;
      }
      inspector.innerHTML = '<h3>Plan a suggestion or add a function</h3><p>Choose a six-C category and add a suggestion. Give it a name, describe the information it needs/produces, and assign a responsible team in its details. Suggestions are plans, not implemented tools.</p><p>For model counts, pin a Speckle model version, wire it to Load model properties, then fan out to IFC filters (for example IfcWindow and IfcSlab). Read properties once in the loader, apply each filter, then wire each result to Calculate: Count elements and Communicate: Display value. Existing combined IFC Capture blocks remain usable.</p><p>Earlier planning blocks remain sketches. These named functions do not execute student Python or publish results to Speckle.</p>';
      return;
    }
    if (selected.type === 'wire') {
      const wire = wires().find(item => item.id === selected.id);
      if (!wire) { selected = null; return renderInspector(projection); }
      const missing = wireError(wire, records());
      const origin = projection.wires.find(item => item.sourceId === wire.sourceId);
      const changed = origin && (origin.from !== wire.from || origin.to !== wire.to);
      inspector.innerHTML = `<h3>${wire.kind === 'sequence' ? 'Process-order guide' : 'Information connection'}</h3>
        <p>${html(findNode(wire.from)?.title || 'Missing block')} → ${html(findNode(wire.to)?.title || 'Missing block')}</p>
        ${missing ? `<p class="tb-warning">${html(missing)}</p>` : ''}
        ${wire.sourceId && isSourceReady() && !origin ? '<p class="tb-warning">BPMN connection missing. This canvas link is retained for review.</p>' : ''}
        ${changed ? '<p class="tb-warning">BPMN endpoints changed. Review this canvas handoff.</p>' : ''}
        ${wire.kind === 'data' ? `<form id="tbWireForm"><label>What information passes here?<input name="label" required value="${html(wire.label)}"></label><label>Format, units, model revision or acceptance note<textarea name="note">${html(wire.note || '')}</textarea></label><button class="button primary">Save handoff</button></form>
          <p>This connection does not execute code or prove use. Responses below, if recorded, are receiver declarations.</p>
          ${isSubject() ? `<h4>Information requests</h4><button class="button" data-tb-send-request ${getAccess().facilitator || findNode(wire.from)?.owner === getOwnTeam() ? '' : 'disabled'}>Send request</button>
            <button class="button" data-tb-open-requests>Open information requests</button><p>Send stages a draft. Save subject diagram delivers it. Requests preserve exact input and model context.</p>
            <p>${(records().requestDrafts || []).filter(draft => draft.wireId === wire.id).length} request draft(s) staged on this connection.</p>
            ${exchangeDetails(wire, records(), { canEdit: canEdit(), teams: getTeams(), ownTeam: getOwnTeam() })}` : '<p>Record cross-team result reviews and use on the shared subject canvas, where receiving teams can respond.</p>'}
          ${!records().dependencies.some(item => item.toolbenchWireId === wire.id) ? '<p class="tb-warning">Linked handoff missing; save to recreate it deliberately.</p>' : ''}` :
          `<p>${wire.kind === 'sequence' ? 'Order does not mean information transfer. Gateways and human tasks retain their BPMN meaning; no execution is inferred.' : 'An explicit BPMN association is a candidate information handoff, not an agreed contract.'}</p>
          ${wire.kind === 'association' ? '<button class="button" data-tb-confirm>Use as proposed handoff</button>' : ''}`}
        <button class="button" data-tb-remove-wire>Remove canvas link${wire.kind === 'data' ? ' and its handoff' : ''}</button>`;
      return;
    }
    const node = findNode(selected.id);
    if (!node) { selected = null; return renderInspector(projection); }
    const resultDetails = () => sharedResultDetails(node, {
      canEdit: canEdit(), providerTeamId: node.owner || (!isSubject() ? getTeam()?.id : '')
    });
    const implementationDetails = () => `<details id="tbImplementation"><summary>Implementation</summary>
      <div class="tb-implementation-choice"><label>Implementation approach<select id="tbImplementationMode">${approachOptions(node)}</select></label>
        ${isFunctionBlock(node) ? `<button type="button" class="button" data-tb-link-github="${html(node.id)}">Link GitHub function...</button>` : ''}</div>
      <p>GitHub links an A4 analysis; Python runs locally. Linking code is not verification.</p>
      ${hasSpeckleImplementation(node) ? `
      <p>Speckle property data are not a native IFC model or IfcOpenShell entities. Prefer local IFC/Python for those libraries. Speckle controls are optional and do not validate your analysis. Each connected step must opt in separately.</p>
      <details><summary>Retained Speckle configuration / historical output</summary>
        <p>These saved fields are retained, not evidence of current execution.</p>
        ${node.capture ? `<p>Model: ${html(node.capture.modelName || node.capture.modelId)}<br>Version: ${html(node.capture.versionId)}</p>` : ''}
        ${node.ifcClass ? `<p>Class: ${html(node.ifcClass)}<br>Property: ${html(node.classificationPath || 'Not selected')}</p>` : ''}
        ${node.countResult ? `<p>Previously recorded count: ${html(node.countResult.value)}</p>` : ''}
        ${node.functionVersion !== 1 ? '<p class="tb-warning">This archived implementation version is not supported; use a local analysis instead.</p>' : ''}
      </details>${speckleEnabled(node) ? '<div id="tbSpeckleImplementation" class="tb-speckle-implementation"></div>' : ''}` : ''}
      <div id="tbAnalysisBrowser" class="tb-analysis-browser"></div>
      ${node.implementationUrl ? `<p><a href="${html(node.implementationUrl)}" target="_blank" rel="noopener noreferrer">Open code on GitHub</a></p>` : ''}
      <details><summary>Manual code link (other layouts)</summary><form id="tbImplementationForm"><fieldset ${canEdit() ? '' : 'disabled'}><label>GitHub code link<input name="url" type="url" value="${html(node.implementationUrl || '')}" placeholder="https://github.com/team/repo/tree/main/A4/function"></label>
      <button class="button">Save code link</button></fieldset></form></details>
      <p>A branch link follows developing code; a commit link pins it. This does not execute code or change a shared result's recorded code revision.</p></details>`;
    const functionLink = () => openFunction && isFunctionBlock(node)
      ? `<button class="button" data-tb-open-function="${html(node.id)}">Inspect function</button>` : '';
    const sourceIds = isSourceReady() ? new Set(projection.nodes.map(item => item.sourceId)) : null;
    const warnings = blockWarnings(node.id, records(), sourceIds);
    if (node.sourceId && !isSourceReady()) warnings.unshift('BPMN source unavailable');
    const sourceNode = projection.nodes.find(item => item.sourceId === node.sourceId);
    const mappings = node.sourceId ? records().mappings.filter(item => item.generalId === node.sourceId) : [];
    const linked = node.kind === 'request' ? records().requests.find(item => item.id === node.recordId)
      : node.kind === 'provider' ? records().offers.find(item => item.id === node.recordId)
        : node.kind === 'assumption' ? records().assumptions.find(item => item.id === node.recordId)
          : node.kind === 'claim' ? records().claims.find(item => item.id === node.recordId) : null;
    const linkedFields = {
      request: [['Outputs needed', 'outputs'], ['Available inputs', 'inputs'], ['Acceptance example', 'acceptance']],
      provider: [['Version', 'version'], ['Tool reference', 'reference'], ['Declared contract', 'contract']],
      assumption: [['Value / dataset', 'value'], ['Source', 'source'], ['Limitations', 'limitations'], ['Accepted by', 'acceptedBy'], ['Replacement needed', 'replacement']],
      claim: [['Claim', 'statement'], ['Scope', 'scope'], ['Acceptance example', 'acceptance']]
    }[node.kind] || [];
    inspector.innerHTML = `<h3>${html(node.kind === 'activity' ? 'Tool / activity' : node.kind)}</h3>
      ${warnings.map(text => `<p class="tb-warning">${html(text)}</p>`).join('')}
      ${node.sourceId && !isSourceReady() ? '<p class="tb-warning">BPMN source is unavailable or still loading; deletion cannot be assessed.</p>' : ''}
      <form id="tbNodeForm"><label>Name<input name="title" required value="${html(node.title)}"></label>
        ${node.kind === 'suggestion' ? `<p>${approach(node) === 'planning' ? 'A suggestion is a proposal, not an implemented or verified function.' : 'Implementation selected; execution and suitability are not verified.'}</p><label>Six-C category<select name="category">${SIX_CATEGORIES.map(category => option(category, category, node.category)).join('')}</select></label>` : ''}
        ${node.kind === 'data' ? `<p>Planning information input only. This does not load data or configure executable Capture functions.</p>
          <label>Value / description<textarea name="informationValue">${html(node.informationValue ?? '')}</textarea></label>
          <label>Units (optional)<input name="informationUnits" value="${html(node.informationUnits || '')}"></label>
          <label>Source / reference (optional)<input name="informationReference" value="${html(node.informationReference || '')}"></label>` : ''}
        <label>Responsible team<select name="owner">${option('', 'Not assigned', node.owner)}${getTeams().map(team => option(team.id, team.id, node.owner)).join('')}</select></label>
        ${node.kind === 'suggestion' ? `<button type="button" class="button" data-tb-assign-self ${!getOwnTeam() ? 'disabled' : ''}>Assign my team${getOwnTeam() ? ` (${html(getOwnTeam())})` : ' (join a team first)'}</button>` : ''}
        <label>Claim this helps investigate<select name="claimId">${option('', 'Sketch without a claim link', node.claimId)}${records().claims.map(claim => option(claim.id, claim.title, node.claimId)).join('')}${node.claimId && !records().claims.some(claim => claim.id === node.claimId) ? option(node.claimId, 'Missing claim — relink', node.claimId) : ''}</select></label>
        ${['inputs', 'outputs'].map(direction => `<h4>${direction === 'inputs' ? 'Needs' : 'Produces'}</h4>${node[direction].map(port => `<div class="tb-port-editor"><label>Socket name<input name="port:${html(port.id)}" value="${html(port.label)}" placeholder="Unnamed — define when needed"></label><button type="button" class="button" data-tb-remove-port="${html(port.id)}" data-direction="${direction}" aria-label="Remove socket">×</button></div>`).join('')}`).join('')}
        <label>Notes (optional)<textarea name="note">${html(node.note || '')}</textarea></label><button class="button primary">Save block</button></form>
      ${isSubject() && getTeams().some(team => team.id === node.owner) ? `<button class="button" data-tb-open-team="${html(node.owner)}">Open ${html(node.owner)} team diagram</button><p>View the team's whole analysis without copying its internal blocks. This does not change your membership.</p>` : ''}
      ${functionLink()}
      ${!['event', 'gateway'].includes(node.kind) ? implementationDetails() : ''}
      ${!['event', 'gateway'].includes(node.kind) ? resultDetails() : ''}
      ${!['event', 'gateway'].includes(node.kind) ? '<div class="tb-small-actions"><button class="button" data-tb-port="inputs">+ Input</button><button class="button" data-tb-port="outputs">+ Output</button></div>' : ''}
      ${node.inputs.filter(port => !wires().some(wire => wire.kind !== 'sequence' && wire.to === node.id && wire.toPort === port.id)).map(port => `<button class="button tb-request" data-tb-request="${html(port.id)}">Request ${html(port.label || 'this input')}</button>`).join('')}
      ${node.sourceId ? `<details><summary>BPMN source &amp; scoped implementation</summary><p>${html(node.sourceId)} · ${html(node.sourceType)}</p>
        ${sourceNode && sourceNode.title !== node.title ? `<p>Current BPMN name: ${html(sourceNode.title)}. Your canvas name is retained.</p>` : ''}
        ${revealSource ? `<button class="button" data-tb-source="${html(node.sourceId)}" ${!sourceNode ? 'disabled' : ''}>Select BPMN source</button>` : '<p>BPMN editing is hidden; original source links are retained in workspace downloads.</p>'}
        ${mappings.map(mapping => `<p>${html(mapping.relationship)}: ${html(modelers.scoped.get('elementRegistry').get(mapping.scopedId)?.businessObject?.name || mapping.scopedName || mapping.scopedId)}${!modelers.scoped.get('elementRegistry').get(mapping.scopedId) ? ' (scoped source missing or unavailable)' : ''}</p>`).join('') || '<p>No scoped mapping yet.</p>'}</details>` : ''}
      ${linked ? `<details><summary>Linked planning record</summary>${linkedFields.map(([label, key]) => `<p><strong>${label}:</strong> ${html(linked[key] || 'Not recorded')}</p>`).join('')}</details>` : ''}
      ${node.kind === 'request' && linked ? `<label>Proposed provider<select id="tbProvider">${option('', 'No provider selected', linked.selectedOfferId)}${records().offers.filter(offer => offer.requestId === linked.id).map(offer => option(offer.id, `${offer.providerTeamId}: ${offer.title} @ ${offer.version}`, linked.selectedOfferId)).join('')}${linked.selectedOfferId && !records().offers.some(offer => offer.id === linked.selectedOfferId && offer.requestId === linked.id) ? option(linked.selectedOfferId, 'Missing provider — relink', linked.selectedOfferId) : ''}</select></label><p>Provider selection does not test or accept the tool.</p>` : ''}
      ${node.kind === 'assumption' ? `<p class="tb-warning">${linked ? 'Previously recorded assumption provenance is retained. It never becomes verified input.' : 'Unapproved sketch only. Use notes for provisional values and provenance; this canvas does not approve assumptions.'}</p>` : ''}
      ${node.kind === 'request' && linked?.draft ? '<p class="tb-warning">Draft capability request only. Notes can describe the contract discussion; the canvas does not record formal acceptance.</p>' : ''}
      ${node.kind === 'claim' && !linked ? '<p class="tb-warning">Claim record missing.</p>' : ''}
      <button class="button tb-delete" data-tb-remove-node>Remove block &amp; its patch wires</button>`;
  }

  function render(selectionOnly = false, { preserveInspector = false } = {}) {
    $('tbTitle').textContent = getTitle();
    $('tbFunctionFeedback').hidden = !container.classList.contains('function-view');
    for (const [key, item] of selection) {
      if (item.type === 'node' ? !findNode(item.id) : !wires().some(wire => wire.id === item.id)) selection.delete(key);
    }
    if (selected && !selection.has(selectionKey(selected))) selected = [...selection.values()].at(-1) || null;
    if (!canEdit()) {
      restoreMove();
      escapeSelection();
      setTool('pointer');
      if ($('tbChooser').open) $('tbChooser').close();
    }
    if (container.classList.contains('function-view')) closeDetails();
    const projection = source();
    $('tbPlans').innerHTML = [['claims', 'claim'], ['requests', 'request'], ['offers', 'provider'], ['assumptions', 'assumption']].map(([collection, kind]) =>
      records()[collection].map(item => `<button class="tb-tray-item" data-tb-linked="${kind}" data-record="${html(item.id)}">${html(item.title || item.value || item.statement)} <small>${kind}</small></button>`).join('')
    ).join('') || '<p>No claim plans yet. You can still sketch with tool and information blocks.</p>';
    const sourceIds = isSourceReady() ? new Set(projection.nodes.map(node => node.sourceId)) : null;
    if (!selectionOnly) $('tbBlocks').innerHTML = nodes().map(node => {
      const category = functionCategory(node);
      const warnings = blockWarnings(node.id, records(), sourceIds);
      const execution = isElementFunction(node) ? elementStatus(node, records()) : null;
      if (execution && !execution.current && !warnings.includes(execution.text)) warnings.unshift(execution.text);
      const status = isCapture(node) ? (node.capture ? `Pinned version ${node.capture.versionId}` : 'Set project URL in details') :
        execution?.text || (node.kind === 'suggestion' ? 'Suggestion - not implemented' : warnings[0]) || (node.kind === 'provider' ? 'Proposed — unverified' : node.kind === 'claim' ? (records().evidence.some(item => item.claimId === node.recordId) ? 'Evidence recorded (manual)' : 'Claim to investigate') : ['event', 'gateway'].includes(node.kind) ? 'BPMN context — not executable' : 'Planned — not verified');
      const choices = isFunctionBlock(node) ? jsonChoices(node) : [];
      const preview = choices.find(choice => choice.key === previewChoices.get(node.id));
      const outputChoice = `<button class="tb-json-view" data-tb-view-json="${html(node.id)}" aria-label="View selected JSON for ${html(blockDisplayTitle(node))}" title="View selected JSON" ${preview ? '' : 'disabled'}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button>
        <select data-tb-json="${html(node.id)}" aria-label="Output JSON for ${html(blockDisplayTitle(node))}">${option('', 'Output JSON / run', preview?.key || '')}
          ${choices.map(choice => option(choice.key, `${choice.result.title} - ${choice.result.createdAt || choice.result.model || ''}`, preview?.key)).join('')}</select>`;
      const ports = Array.from({ length: Math.max(node.inputs.length, node.outputs.length, isFunctionBlock(node) ? 1 : 0) }, (_, index) =>
        `<div class="tb-port-row ${isFunctionBlock(node) && index === 0 ? 'tb-json-row' : ''}">${['in', 'out'].map(direction => {
          const port = (direction === 'in' ? node.inputs : node.outputs)[index];
          const socket = port ? `<button class="tb-socket ${direction} ${pending?.nodeId === node.id && pending.portId === port.id ? 'pending' : ''}" data-tb-node="${html(node.id)}" data-tb-port-id="${html(port.id)}" data-tb-direction="${direction}" aria-label="${direction === 'in' ? 'Input' : 'Output'}: ${html(port.label || 'unnamed')} on ${html(node.title)}" title="${html(port.label || 'Unnamed socket')}"><i></i><span>${html(port.label || (direction === 'in' ? 'Input ?' : 'Output ?'))}</span></button>` : '<span></span>';
          return isFunctionBlock(node) && index === 0 && direction === 'out' ? `<div class="tb-json-output">${outputChoice}${socket}</div>` : socket;
        }).join('')}</div>`
      ).join('');
      const display = isValueDisplay(node) ? `<div class="tb-display-box"><label>${html(node.displayLabel || 'Count')}
        <textarea class="tb-display-value ${execution.current ? '' : 'pending'}" readonly aria-live="polite">${html(execution.current ? String(execution.value) : execution.text)}</textarea></label></div>` : '';
      const summary = isFunctionBlock(node) ? [] : blockSummary(node, records());
      const values = summary.length ? `<div class="tb-block-summary">${summary.map(([label, value]) => `<div class="tb-summary-row"><small>${html(label)}</small><span title="${html(value)}">${html(value)}</span></div>`).join('')}</div>` : '';
      return `<article class="tb-block ${html(node.kind)} ${selection.has(`node:${node.id}`) ? 'selected' : ''}" data-block="${html(node.id)}" data-tb-category="${category}" style="left:${number(node.x)}px;top:${number(node.y)}px;width:${width}px">
        <button class="tb-block-head" data-tb-select="${html(node.id)}" aria-pressed="${selection.has(`node:${node.id}`)}" title="${html(node.title)} — drag to move; arrow keys also move selected blocks"><strong>${html(isFunctionBlock(node) ? blockDisplayTitle(node) : node.title)}</strong><small>${html(node.owner || (node.kind === 'suggestion' ? 'Unassigned' : getTeam()?.id || ''))} · ${category ? `<span class="tb-category">${category}</span>` : html(['bpmn:UserTask', 'bpmn:ManualTask'].includes(node.sourceType) ? 'human activity' : node.kind === 'data' ? 'information' : node.kind)}</small></button>
        ${isFunctionBlock(node) ? `<div class="tb-block-controls"><select data-tb-approach="${html(node.id)}" aria-label="Implementation for ${html(blockDisplayTitle(node))}">${approachOptions(node)}</select>
          <button type="button" data-tb-link-github="${html(node.id)}" aria-label="Link GitHub function for ${html(blockDisplayTitle(node))}" title="Link GitHub function...">Link GitHub...</button></div>` :
          `<div class="tb-badge ${warnings.length ? 'warning' : ''}" title="${html(warnings.join('; '))}">${html(status)}${warnings.length > 1 ? ` +${warnings.length - 1}` : ''}</div>`}${ports}${values}${display}</article>`;
    }).join('');
    for (const block of $('tbBlocks').children) {
      const active = selection.has(`node:${block.dataset.block}`);
      block.classList.toggle('selected', active);
      block.querySelector('[data-tb-select]').setAttribute('aria-pressed', String(active));
    }
    const worldWidth = Math.max(1200, ...nodes().map(node => number(node.x) + width + 100));
    const worldHeight = Math.max(750, ...nodes().map(node => number(node.y) + height(node) + 100));
    $('tbWorld').style.cssText = `width:${worldWidth}px;height:${worldHeight}px;transform:scale(${zoom});`;
    $('tbSizer').style.cssText = `width:${worldWidth * zoom}px;height:${worldHeight * zoom}px;`;
    $('tbWires').setAttribute('width', worldWidth);
    $('tbWires').setAttribute('height', worldHeight);
    $('tbEmpty').hidden = nodes().length > 0;
    drawWires();
    if (!preserveInspector) renderInspector(projection);
    const single = selection.size === 1;
    const selectedWire = selected?.type === 'wire' && wires().find(wire => wire.id === selected.id);
    $('tbSelection').textContent = selection.size ? `${selection.size} selected` : '';
    $('tbEdit').hidden = !single;
    $('tbEdit').textContent = selectedWire ? 'Connection details' : 'Edit';
    $('tbDelete').hidden = !selection.size;
    $('tbCopy').hidden = !selectedNodes().length;
    $('tbPaste').hidden = !clipboard;
    $('tbRequestAction').hidden = !single || !isSubject() || selectedWire?.kind !== 'data';
    refreshStatus();
    $('tbClipboard').hidden = !clipboard;
    $('tbClipboard').textContent = clipboard ? `${clipboard.nodes.length} block(s) copied in this tab. Switch Team/Subject diagrams or subject, then Paste.` : '';
    for (const control of container.querySelectorAll('button, input, textarea, select')) {
      if (control.closest('#tbSpeckle, #tbAnalysisBrowser')) continue;
      if (control.matches('#tbFit, #tbZoom, #tbPointer, #tbEdit, #tbResolveBackup, [data-tb-close], [data-tb-select], [data-tb-wire], [data-tb-source], [data-tb-open-team], [data-tb-open-function], [data-tb-preview-result], [data-tb-json], [data-tb-view-json], [data-tb-open-requests], .tb-display-value')) continue;
      if (control.id === 'tbCopy') { control.disabled = !selectedNodes().length; continue; }
      control.disabled = !canEdit() || (control.id === 'tbDelete' && !selected);
      if (control.id === 'tbPaste' && !clipboard) control.disabled = true;
      if (control.hasAttribute('data-tb-assign-self') && !getOwnTeam()) control.disabled = true;
      if (control.hasAttribute('data-tb-send-request') && !getAccess().facilitator && findNode(wires().find(wire => wire.id === selected?.id)?.from)?.owner !== getOwnTeam()) control.disabled = true;
    }
    const analysisHost = $('tbAnalysisBrowser');
    const node = selected?.type === 'node' ? findNode(selected.id) : null;
    $('tbSpeckle').hidden = !container.classList.contains('function-view') || !speckleEnabled(node);
    const runtimeHost = $('tbSpeckleImplementation');
    if (!preserveInspector && runtimeHost && node) {
      if (isCapture(node)) speckle.renderCapture(runtimeHost, node);
      else elementFlow.renderInspector(runtimeHost, node);
      ensureSpeckle();
    }
    if (!preserveInspector && analysisHost && node) {
      const providerTeamId = node.owner || (!isSubject() ? getTeam()?.id : '');
      analysisBrowser.mount(analysisHost, {
        node, providerTeamId, canEdit,
        onResultsChange: () => render(false, { preserveInspector: true }),
        repositoryUrl: getTeams().find(team => team.id === providerTeamId)?.repositoryUrl,
        onLink(link, codeUrl) {
          if (!canEdit()) return feedback('This function is read-only.');
          node.analysisLink = link;
          node.implementationUrl = codeUrl;
          node.implementationMode = 'github';
          save();
          $('tbAnalysisBrowser').closest('details').open = true;
          feedback('Analysis linked in this draft. Results are discovered, not shared or verified. Save this canvas to retain the link.');
        },
        onPrepareResult(result) {
          if (!canEdit()) return feedback('This function is read-only.');
          const form = $('tbResultForm');
          form.elements.title.value = result.title;
          form.elements.url.value = result.url;
          form.elements.readyForReview.checked = false;
          for (let parent = form.parentElement; parent; parent = parent.parentElement) {
            if (parent.tagName === 'DETAILS') parent.open = true;
          }
          form.elements.model.focus();
          feedback('Exact result link filled in. Confirm the model, execution code revision, settings and limitations, then explicitly add/select the result.');
        }
      });
    } else if (!preserveInspector) analysisBrowser.unmount();
    onSelectionChange(selected?.type === 'node' ? selected.id : '');
  }

  function position() {
    return { x: $('tbStage').scrollLeft / zoom + 50 + nodes().length % 4 * 25, y: $('tbStage').scrollTop / zoom + 60 + nodes().length % 4 * 35 };
  }
  function addBlock(kind, title, extra = {}) {
    if ($('tbChooser').open) {
      placement = { kind, title, extra };
      setTool('place');
      $('tbChooser').close();
      feedback(`Click an empty canvas location to place ${title}. Escape cancels.`);
      return null;
    }
    const pos = placingAt || position();
    const node = { ...makeBlock(crypto.randomUUID(), kind, title, pos.x, pos.y), ...(kind === 'data' ? { inputs: [] } : {}), ...extra };
    nodes().push(node);
    choose({ type: 'node', id: node.id });
    save();
    return node;
  }
  function addLinked(kind, id) {
    const collection = { claim: 'claims', request: 'requests', provider: 'offers', assumption: 'assumptions' }[kind];
    const item = records()[collection].find(record => record.id === id);
    if (!item) return feedback('This planning record is missing. Refresh the selection.');
    const existing = nodes().find(node => node.kind === kind && node.recordId === id);
    if (existing) {
      if ($('tbChooser').open) $('tbChooser').close();
      choose({ type: 'node', id: existing.id });
      render();
      $('tbStage').scrollTo({ left: Math.max(0, existing.x * zoom - 50), top: Math.max(0, existing.y * zoom - 50) });
      return existing;
    }
    return addBlock(kind, item.title || item.value || item.statement, { recordId: id, claimId: item.claimId || (kind === 'claim' ? id : ''), owner: item.providerTeamId || '' });
  }
  function connect(toNodeId, toPortId) {
    if (!pending) return feedback('Choose an output socket first, then an input.');
    const wire = { id: crypto.randomUUID(), kind: 'data', from: pending.nodeId, fromPort: pending.portId, to: toNodeId, toPort: toPortId, label: '', handoffId: crypto.randomUUID() };
    const error = wireError(wire, records());
    if (error) return feedback(error);
    const from = findNode(wire.from).outputs.find(port => port.id === wire.fromPort);
    const to = findNode(wire.to).inputs.find(port => port.id === wire.toPort);
    wire.label = from.label || to.label || '';
    wires().push(wire);
    saveWireHandoff(wire, records(), getTeam().id);
    choose({ type: 'wire', id: wire.id });
    escapeSelection();
    save();
    feedback(isElementFunction(findNode(wire.to)) ? 'Function input connected. Select the downstream block to read/capture or calculate; wiring alone does not run it.' :
      'Proposed handoff added. Name the information; compatibility is not verified.');
  }

  $('tbAddSuggestion').addEventListener('click', () => {
    if (!canEdit()) return;
    addBlock('suggestion', 'New suggestion', {
      category: $('tbSuggestionCategory').value, createdBy: getUserId(), createdAt: new Date().toISOString()
    });
    feedback('Suggestion added. Name it, describe its inputs/outputs and assign a responsible team in details. This does not implement a function.');
  });
  $('tbAddCapture').addEventListener('click', () => {
    if (!canEdit()) return;
    addBlock('suggestion', 'Capture: Model reference', {
      category: 'Capture', functionId: 'speckle.capture-model', functionVersion: 1,
      implementationMode: 'planning', inputs: [], outputs: [{ id: crypto.randomUUID(), label: 'Model / version reference' }]
    });
    feedback('Model-reference suggestion added. Link local code/results or explicitly choose its optional Speckle implementation.');
  });
  $('tbAddProperties').addEventListener('click', () => {
    if (!canEdit()) return;
    addBlock('suggestion', 'Capture: Read model data', {
      category: 'Capture', functionId: 'speckle.read-properties', functionVersion: 1,
      implementationMode: 'planning', inputs: [{ id: crypto.randomUUID(), label: 'Model / version reference' }],
      outputs: [{ id: crypto.randomUUID(), label: 'Model data' }]
    });
    feedback('Read-model-data suggestion added. Describe the native IFC data your local analysis needs; nothing has been read.');
  });
  $('tbAddElements').addEventListener('click', () => {
    if (!canEdit()) return;
    addBlock('suggestion', 'Capture: Select IFC elements', {
      category: 'Capture', functionId: 'ifc.filter-elements', functionVersion: 1, ifcClass: 'IfcWindow', classificationPath: '',
      implementationMode: 'planning', inputs: [{ id: crypto.randomUUID(), label: 'Model data' }],
      outputs: [{ id: crypto.randomUUID(), label: 'Unique element IDs' }]
    });
    feedback('Element-selection suggestion added. Define its scope and link an IFC/Python analysis; no filtering has run.');
  });
  $('tbAddCount').addEventListener('click', () => {
    if (!canEdit()) return;
    addBlock('suggestion', 'Calculate: Count elements', {
      category: 'Calculate', functionId: 'elements.count', functionVersion: 1,
      implementationMode: 'planning',
      inputs: [{ id: crypto.randomUUID(), label: 'Unique element IDs' }],
      outputs: [{ id: crypto.randomUUID(), label: 'Count' }]
    });
    feedback('Count suggestion added. Connect its planned inputs and link code/results; no count has run.');
  });
  $('tbAddDisplay').addEventListener('click', () => {
    if (!canEdit()) return;
    addBlock('suggestion', 'Communicate: Display result', {
      category: 'Communicate', functionId: 'communicate.display-value', functionVersion: 1, displayLabel: 'Count',
      implementationMode: 'planning',
      inputs: [{ id: crypto.randomUUID(), label: 'Count' }], outputs: []
    });
    feedback('Display-result suggestion added. Describe how you communicate the analysis; no live result is inferred.');
  });
  $('tbZoom').addEventListener('change', event => { zoom = Number(event.target.value); render(); });
  $('tbFit').addEventListener('click', () => {
    const patchWidth = Math.max(600, ...nodes().map(node => number(node.x) + width + 60));
    const patchHeight = Math.max(400, ...nodes().map(node => number(node.y) + height(node) + 60));
    zoom = Math.min(1, $('tbStage').clientWidth / patchWidth, $('tbStage').clientHeight / patchHeight);
    const select = $('tbZoom');
    select.querySelector('[data-fit]')?.remove();
    const fit = new Option(`Fit (${Math.round(zoom * 100)}%)`, String(zoom));
    fit.dataset.fit = 'true';
    select.add(fit);
    select.value = String(zoom);
    render();
    $('tbStage').scrollTo(0, 0);
  });
  container.addEventListener('submit', event => {
    event.preventDefault();
    if (!canEdit()) return;
    if (event.target.id === 'tbImplementationForm') {
      const node = findNode(selected?.id);
      if (!node) return feedback('The selected block is missing.');
      try {
        const url = implementationUrl(event.target.elements.url.value.trim());
        if (url) node.implementationUrl = url;
        else delete node.implementationUrl;
        delete node.analysisLink;
      } catch (error) { return feedback(error.message); }
      save();
      return feedback('Implementation link updated in this draft. Save team/subject diagram to share it. No code executed.');
    }
    if (event.target.id === 'tbResultForm' || event.target.id === 'tbExchangeForm') {
      const values = Object.fromEntries(new FormData(event.target));
      const context = { teamIds: getTeams().map(team => team.id), id: crypto.randomUUID(), createdAt: new Date().toISOString() };
      try {
        if (event.target.id === 'tbResultForm') {
          const node = findNode(selected?.id);
          if (!node) throw new Error('The providing block is missing.');
          addSharedResult(node, { ...values, readyForReview: event.target.elements.readyForReview.checked }, {
            ...context, providerTeamId: node.owner || (!isSubject() ? getTeam()?.id : '')
          });
        } else {
          if (!isSubject()) throw new Error('Record receiver responses on the shared subject canvas.');
          const wire = wires().find(item => item.id === selected?.id);
          if (!wire) throw new Error('The information connection is missing.');
          addExchange(wire, findNode(wire.from), values, context);
        }
      } catch (error) { return feedback(error.message); }
      save();
      feedback('Result record added to this draft. Save this canvas to share it. Earlier results and responses are unchanged.');
      return;
    }
    if (event.target.id === 'tbWireForm') {
      const wire = wires().find(item => item.id === selected?.id);
      const label = event.target.elements.label.value.trim();
      if (!label) return feedback('Name the information being handed over.');
      const updated = { ...wire, label, note: event.target.elements.note.value.trim() };
      const error = wireError(updated, records());
      if (error) return feedback(error);
      Object.assign(wire, updated);
      saveWireHandoff(wire, records(), getTeam().id);
      const handoff = records().dependencies.find(item => item.toolbenchWireId === wire.id);
      handoff.note = wire.note;
    } else if (event.target.id === 'tbNodeForm') {
      const node = findNode(selected?.id);
      const form = event.target;
      const title = form.elements.title.value.trim();
      if (!title) return feedback('Give this block a name.');
      if (node.kind === 'suggestion') {
        try {
          Object.assign(node, suggestionDetails(title, form.elements.category.value, form.elements.owner.value, getTeams().map(team => team.id)));
        } catch (error) { return feedback(error.message); }
      }
      node.title = title;
      node.owner = form.elements.owner.value;
      node.claimId = form.elements.claimId.value;
      node.note = form.elements.note.value.trim();
      if (node.kind === 'data') {
        node.informationValue = form.elements.informationValue.value.trim();
        node.informationUnits = form.elements.informationUnits.value.trim();
        node.informationReference = form.elements.informationReference.value.trim();
      }
      for (const port of [...node.inputs, ...node.outputs]) port.label = form.elements.namedItem(`port:${port.id}`).value.trim();
      for (const wire of wires().filter(item => item.kind === 'data' && (item.from === node.id || item.to === node.id))) saveWireHandoff(wire, records(), getTeam().id);
    } else return;
    save();
    feedback('Canvas plan changed. Browser recovery is updated; save this canvas to commit it. Nothing has been executed or accepted.');
  });
  container.addEventListener('change', event => {
    if (event.target.dataset.tbJson) {
      const node = findNode(event.target.dataset.tbJson);
      if (!node) return feedback('The providing block is missing.');
      const choice = node && jsonChoices(node).find(item => item.key === event.target.value);
      if (choice) previewChoices.set(node.id, choice.key);
      else previewChoices.delete(node.id);
      event.target.closest('.tb-json-output').querySelector('[data-tb-view-json]').disabled = !choice;
      return;
    }
    if (!canEdit()) return;
    if (event.target.id === 'tbImplementationMode' || event.target.dataset.tbApproach) {
      const node = findNode(event.target.dataset.tbApproach || selected?.id);
      const mode = event.target.value;
      if (!isFunctionBlock(node) || !['planning', 'github', 'speckle'].includes(mode) ||
          mode === 'github' && !node.analysisLink || mode === 'speckle' && (!hasSpeckleImplementation(node) || node.functionVersion !== 1)) {
        return feedback('Choose a supported implementation approach.');
      }
      speckle.reset();
      elementFlow.reset();
      node.implementationMode = mode;
      choose({ type: 'node', id: node.id });
      save();
      if ($('tbAnalysisBrowser')) $('tbAnalysisBrowser').closest('details').open = true;
      return feedback(mode === 'speckle'
        ? 'Optional Speckle controls enabled for this step only. Speckle properties are not native IFC; no read/calculation was started.'
        : mode === 'github' ? 'Linked A4 implementation selected. Python still runs locally; no execution or result sharing occurred.'
          : 'Suggestion selected. Saved configuration/results are retained, not treated as current execution.');
    }
    if (event.target.id === 'tbSharedSelection') {
      const node = findNode(selected?.id);
      if (!node) return feedback('The providing block is missing.');
      const id = event.target.value;
      if (id && !node.sharedResults?.some(result => result.id === id)) return feedback('The selected result is missing.');
      if (id) node.selectedSharedResultId = id;
      else delete node.selectedSharedResultId;
      save();
      return feedback('Selected result changed in this draft. Previous reviews and uses still refer to their original result. Save this canvas to share.');
    }
    if (event.target.id !== 'tbProvider') return;
    const node = findNode(selected?.id);
    const request = records().requests.find(item => item.id === node?.recordId);
    if (!request) return feedback('The request is missing.');
    request.selectedOfferId = event.target.value;
    save();
    feedback('Proposed provider selected, not tested or accepted.');
  });
  container.addEventListener('click', event => {
    if (skipCanvasClick) {
      skipCanvasClick = false;
      if (event.target.closest('#tbStage')) return;
    }
    const button = event.target.closest('button,[data-tb-wire]');
    if (!button) {
      if (event.target.closest('#tbStage') && !event.target.closest('.tb-block')) {
        escapeSelection();
        selection.clear();
        selected = null;
        render();
        $('tbStage').focus();
      }
      return;
    }
    if (button.dataset.tbClose) return $(button.dataset.tbClose).close();
    if (button.dataset.tbSource) return revealSource(button.dataset.tbSource);
    if (button.dataset.tbOpenTeam) {
      closeDetails();
      if (openTeamDiagram) Promise.resolve(openTeamDiagram(button.dataset.tbOpenTeam)).catch(error => feedback(error.message));
      return;
    }
    if (button.dataset.tbOpenFunction) {
      closeDetails();
      Promise.resolve(openFunction(button.dataset.tbOpenFunction)).catch(error => feedback(error.message));
      return;
    }
    if (button.dataset.tbLinkGithub) {
      const id = button.dataset.tbLinkGithub;
      const node = findNode(id);
      const user = getUserId();
      Promise.resolve().then(async () => {
        if (!canEdit()) throw new Error('This function is read-only.');
        const provider = node?.owner || (!isSubject() ? getTeam()?.id : '');
        if (!getTeams().find(team => team.id === provider)?.repositoryUrl) {
          throw new Error('Assign a responsible team with a public GitHub repository. Set your team repository in Profile.');
        }
        if (!container.classList.contains('function-view') && openFunction) {
          await openFunction(id);
          if (!container.classList.contains('function-view')) return feedback('Linking cancelled. Open the function to choose its GitHub analysis.');
        }
        if (!canEdit() || getUserId() !== user || findNode(id) !== node) {
          throw new Error('The function or account changed. Open the function again before linking.');
        }
        if (selected?.type !== 'node' || selected.id !== id || !$('tbAnalysisBrowser')) {
          choose({ type: 'node', id });
          if (!container.classList.contains('function-view')) $('tbDetails').showModal();
          render();
        }
        $('tbImplementation').open = true;
        await analysisBrowser.browse();
      }).catch(error => feedback(error.message));
      return;
    }
    if (button.hasAttribute('data-tb-send-request')) {
      try {
        if (!isSubject() || !canEdit()) throw new Error('Requests can only be staged on editable shared subject connections.');
        closeDetails();
        sendRequest(wires().find(wire => wire.id === selected?.id));
      } catch (error) { feedback(error.message); }
      return;
    }
    if (button.hasAttribute('data-tb-open-requests')) {
      closeDetails();
      Promise.resolve(openRequests()).catch(error => feedback(error.message));
      return;
    }
    if (button.dataset.tbViewJson) {
      const node = findNode(button.dataset.tbViewJson);
      const choice = node && jsonChoices(node).find(item => item.key === previewChoices.get(node.id));
      if (!choice) return feedback('Choose an available JSON result to preview.');
      Promise.resolve(openJsonResult(choice.result)).catch(error => feedback(error.message));
      return;
    }
    if (button.dataset.tbPreviewResult) {
      const result = button.dataset.tbPreviewExchange
        ? wires().find(wire => wire.id === selected?.id)?.exchanges?.find(exchange => exchange.id === button.dataset.tbPreviewExchange)?.result
        : findNode(selected?.id)?.sharedResults?.find(result => result.id === button.dataset.tbPreviewResult);
      if (!result) return feedback('The result is missing. Select an existing shared result.');
      if (openJsonResult) Promise.resolve(openJsonResult(result)).catch(error => feedback(error.message));
      return;
    }
    if (button.dataset.tbSelect || button.dataset.tbWire) {
      choose({ type: button.dataset.tbSelect ? 'node' : 'wire', id: button.dataset.tbSelect || button.dataset.tbWire }, event.shiftKey || event.ctrlKey || event.metaKey);
      render(true);
      focusSelection();
      return;
    }
    if (!canEdit()) return;
    if (button.dataset.tbAdd) return addBlock(button.dataset.tbAdd, { activity: 'New tool', data: 'Information', assumption: 'Provisional input — unapproved' }[button.dataset.tbAdd]);
    if (button.dataset.tbLinked) return addLinked(button.dataset.tbLinked, button.dataset.record);
    if (button.dataset.tbPortId) {
      if (button.dataset.tbDirection === 'out') {
        pending = { nodeId: button.dataset.tbNode, portId: button.dataset.tbPortId };
        feedback('Now choose an input socket. Escape cancels.');
      } else connect(button.dataset.tbNode, button.dataset.tbPortId);
      return;
    }
    const node = findNode(selected?.id);
    const wire = wires().find(item => item.id === selected?.id);
    if (button.hasAttribute('data-tb-confirm') && wire) {
      wire.kind = 'data';
      wire.confirmedFromBpmn = true;
      wire.handoffId = crypto.randomUUID();
      saveWireHandoff(wire, records(), getTeam().id);
      save();
      return;
    }
    if (button.hasAttribute('data-tb-remove-wire') && wire) {
      deleteSelected();
      return;
    }
    if (!node) return;
    if (button.hasAttribute('data-tb-assign-self')) {
      const owner = getOwnTeam();
      if (!owner) return feedback('Join a team before assigning your team.');
      const form = $('tbNodeForm');
      form.elements.owner.value = owner;
      form.requestSubmit();
      return;
    }
    if (button.dataset.tbPort) {
      node[button.dataset.tbPort].push({ id: crypto.randomUUID(), label: '' });
      save();
    }
    if (button.dataset.tbRemovePort) {
      const id = button.dataset.tbRemovePort;
      if (wires().some(item => item.fromPort === id || item.toPort === id)) return feedback('Remove this socket’s wires before removing the socket.');
      node[button.dataset.direction] = node[button.dataset.direction].filter(port => port.id !== id);
      save();
    }
    if (button.dataset.tbRequest) {
      const port = node.inputs.find(item => item.id === button.dataset.tbRequest);
      if (!port?.label.trim()) return feedback('Name and save this input socket first.');
      if (!records().claims.some(item => item.id === node.claimId)) return feedback('Choose and save the consumer claim in this block’s details first. Bring a claim into Team diagrams from Design.');
      const request = {
        id: crypto.randomUUID(), teamId: getTeam().id, claimId: node.claimId,
        title: port.label, purpose: `Needed by ${node.title}`, inputs: '', outputs: port.label,
        acceptance: '', allowAssumption: false, draft: true, toolbenchNodeId: node.id, toolbenchPortId: port.id
      };
      records().requests.push(request);
      const requestNode = addLinked('request', request.id);
      requestNode.x = Math.max(20, node.x - 300);
      requestNode.y = node.y + height(node) + 35;
      pending = { nodeId: requestNode.id, portId: requestNode.outputs[0].id };
      connect(node.id, port.id);
      feedback('Open draft request added, not supplied information. Use block notes to discuss what is needed; no contract acceptance is implied.');
    }
    if (button.hasAttribute('data-tb-remove-node')) {
      deleteSelected();
    }
  });

  const coordinates = event => {
    const rect = $('tbWorld').getBoundingClientRect();
    return { x: (event.clientX - rect.left) / zoom, y: (event.clientY - rect.top) / zoom };
  };
  $('tbStage').addEventListener('click', event => {
    if (tool === 'pointer') return;
    event.preventDefault();
    event.stopPropagation();
    if (!canEdit()) return;
    if (tool === 'eraser') {
      const block = event.target.closest('[data-block]');
      const wire = event.target.closest('[data-tb-wire]');
      if (!block && !wire) return;
      choose({ type: block ? 'node' : 'wire', id: block?.dataset.block || wire.dataset.tbWire });
      deleteSelected();
      return;
    }
    if (!placement || event.target.closest('.tb-block, [data-tb-wire]')) return;
    const pos = coordinates(event);
    const draft = placement;
    placingAt = { x: Math.max(16, pos.x), y: Math.max(16, pos.y) };
    try { addBlock(draft.kind, draft.title, draft.extra); }
    finally { placingAt = null; setTool('pointer'); }
    feedback('Block placed in this draft. Select Edit or double-click to configure it; Save the diagram to share.');
  }, true);
  $('tbStage').addEventListener('dblclick', event => {
    const target = document.elementFromPoint(event.clientX, event.clientY) || event.target;
    if (tool !== 'pointer' || target.closest('select, input, textarea, .tb-socket')) return;
    const heading = target.closest('[data-tb-select]');
    const wire = target.closest('[data-tb-wire]');
    if (!heading && !wire) return;
    choose({ type: heading ? 'node' : 'wire', id: heading?.dataset.tbSelect || wire.dataset.tbWire });
    editSelection();
  });
  $('tbStage').addEventListener('pointerdown', event => {
    skipCanvasClick = false;
    if (event.button !== 0) return;
    if (tool !== 'pointer') { event.preventDefault(); return; }
    const output = event.target.closest('[data-tb-direction="out"]');
    const heading = event.target.closest('[data-tb-select]');
    if (!event.target.closest('.tb-block, [data-tb-wire]')) {
      if (event.pointerType === 'touch') return;
      const stage = $('tbStage'), rect = stage.getBoundingClientRect();
      if (event.clientX >= rect.left + stage.clientWidth || event.clientY >= rect.top + stage.clientHeight) return;
      escapeSelection();
      gesture = { type: 'selection', start: coordinates(event), moved: false,
        additive: event.shiftKey || event.ctrlKey || event.metaKey, pointerId: event.pointerId };
      stage.focus({ preventScroll: true });
      stage.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }
    if (!canEdit()) return;
    if (output) {
      pending = { nodeId: output.dataset.tbNode, portId: output.dataset.tbPortId };
      gesture = { type: 'wire', pointerId: event.pointerId };
    } else if (heading) {
      if (event.shiftKey || event.ctrlKey || event.metaKey) return;
      const node = findNode(heading.dataset.tbSelect);
      const moving = selection.has(`node:${node.id}`) ? nodes().filter(item => selection.has(`node:${item.id}`)) : [node];
      gesture = { type: 'node', id: node.id, positions: moving.map(item => ({ id: item.id, x: number(item.x), y: number(item.y) })),
        start: coordinates(event), moved: false, pointerId: event.pointerId };
    } else return;
    $('tbStage').setPointerCapture(event.pointerId);
  });
  $('tbStage').addEventListener('pointermove', event => {
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const pos = coordinates(event);
    if (gesture.type === 'selection') {
      const bounds = selectionBounds(gesture.start, pos);
      if ((bounds.width + bounds.height) * zoom < 3 && !gesture.moved) return;
      gesture.moved = true;
      if (!$('tbMarquee')) $('tbWorld').insertAdjacentHTML('beforeend', '<div id="tbMarquee" aria-hidden="true"></div>');
      $('tbMarquee').style.cssText = `left:${bounds.x}px;top:${bounds.y}px;width:${bounds.width}px;height:${bounds.height}px;`;
      return;
    }
    if (!canEdit()) return;
    if (gesture.type === 'node') {
      const dx = pos.x - gesture.start.x, dy = pos.y - gesture.start.y;
      if (Math.abs(dx) + Math.abs(dy) < 3 && !gesture.moved) return;
      if (!selection.has(`node:${gesture.id}`)) choose({ type: 'node', id: gesture.id });
      gesture.moved = true;
      const moveX = Math.max(dx, 16 - Math.min(...gesture.positions.map(item => item.x)));
      const moveY = Math.max(dy, 16 - Math.min(...gesture.positions.map(item => item.y)));
      for (const original of gesture.positions) {
        const node = findNode(original.id);
        node.x = original.x + moveX;
        node.y = original.y + moveY;
        const block = [...$('tbBlocks').children].find(item => item.dataset.block === node.id);
        block.style.left = `${node.x}px`;
        block.style.top = `${node.y}px`;
      }
      for (const block of $('tbBlocks').children) block.classList.toggle('selected', selection.has(`node:${block.dataset.block}`));
      drawWires();
    } else if (pending) {
      const from = point(pending.nodeId, pending.portId, 'out');
      if (!from) return;
      $('tbPreview')?.remove();
      $('tbWires').insertAdjacentHTML('beforeend', `<path id="tbPreview" d="${path(from, pos)}"/>`);
    }
  });
  $('tbStage').addEventListener('pointerup', event => {
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    $('tbStage').releasePointerCapture(event.pointerId);
    skipCanvasClick = true;
    setTimeout(() => { skipCanvasClick = false; }, 0);
    if (gesture.type === 'selection') {
      if (gesture.moved) {
        const bounds = selectionBounds(gesture.start, coordinates(event));
        const blocks = [...$('tbBlocks').children].map(block => {
          const rect = block.getBoundingClientRect();
          return { id: block.dataset.block, ...coordinates({ clientX: rect.left, clientY: rect.top }),
            width: rect.width / zoom, height: rect.height / zoom };
        });
        if (!gesture.additive) selection.clear();
        for (const id of blocksInSelection(bounds, blocks)) selection.set(`node:${id}`, { type: 'node', id });
        selected = [...selection.values()].at(-1) || null;
      } else {
        if (!gesture.additive) { selection.clear(); selected = null; }
      }
      escapeSelection();
      render();
      focusSelection();
      feedback(`${selectedNodes().length} block(s) selected. Copy, switch Team/Subject diagrams or subject, then Paste.`);
      return;
    }
    if (!canEdit()) { restoreMove(); escapeSelection(); render(); return; }
    if (gesture.type === 'wire') {
      const input = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-tb-direction="in"]');
      if (input) connect(input.dataset.tbNode, input.dataset.tbPortId);
      else feedback('Choose an input socket to finish this wire. Escape cancels.');
      $('tbPreview')?.remove();
    } else {
      if (gesture.moved) {
        selected = selection.get(`node:${gesture.id}`);
        save();
        focusSelection();
      } else {
        choose({ type: 'node', id: gesture.id });
        render(true);
        focusSelection();
      }
    }
    gesture = null;
  });
  $('tbStage').addEventListener('pointercancel', () => {
    if (gesture?.type === 'selection') skipCanvasClick = true;
    restoreMove();
    escapeSelection();
    render();
  });
  container.addEventListener('keydown', event => {
    if (event.key === 'Escape' && ($('tbChooser').open || $('tbDetails').open)) {
      event.preventDefault();
      if ($('tbChooser').open) $('tbChooser').close();
      closeDetails();
      setTool('pointer');
      feedback('Editor closed. Pointer selected.');
      return;
    }
    if (event.key === 'Escape' && tool !== 'pointer') {
      event.preventDefault();
      setTool('pointer');
      feedback('Pointer selected. Placement or erasing finished.');
      return;
    }
    if (event.isComposing || event.altKey || event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]')) return;
    if (event.key === 'Escape') {
      if (gesture?.type === 'selection') skipCanvasClick = true;
      restoreMove();
      escapeSelection(); render(); focusSelection(); feedback('Connection, move or selection cancelled.'); return;
    }
    const shortcut = canvasShortcut(event);
    if (shortcut) {
      event.preventDefault();
      if (shortcut === 'copy') copySelected();
      else if (shortcut === 'paste') pasteSelected();
      else if (shortcut === 'delete') deleteSelected();
      else {
        selection.clear();
        for (const node of nodes()) selection.set(`node:${node.id}`, { type: 'node', id: node.id });
        for (const wire of wires()) selection.set(`wire:${wire.id}`, { type: 'wire', id: wire.id });
        selected = [...selection.values()][0] || null;
        render();
        focusSelection();
      }
      return;
    }
    const heading = event.target.closest('[data-tb-select]');
    const wire = event.target.closest('[data-tb-wire]');
    if (wire && ['Enter', ' '].includes(event.key)) {
      event.preventDefault();
      choose({ type: 'wire', id: wire.dataset.tbWire }, event.shiftKey || event.ctrlKey || event.metaKey);
      render();
      focusSelection();
      return;
    }
    if (!canEdit()) return;
    if (!heading || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const id = heading.dataset.tbSelect, step = event.shiftKey ? 60 : 20;
    if (!selection.has(`node:${id}`)) choose({ type: 'node', id });
    const moving = nodes().filter(node => selection.has(`node:${node.id}`));
    const dx = Math.max(event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0, 16 - Math.min(...moving.map(node => number(node.x))));
    const dy = Math.max(event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0, 16 - Math.min(...moving.map(node => number(node.y))));
    for (const node of moving) { node.x = number(node.x) + dx; node.y = number(node.y) + dy; }
    save();
    focusSelection();
  });
  return {
    render,
    refreshStatus,
    selectWire(id) {
      if (!wires().some(wire => wire.id === id)) throw new Error('The original connection is no longer in this subject diagram. Its request history is retained.');
      choose({ type: 'wire', id }); render();
    },
    selectFunction(id) {
      const node = findNode(id);
      if (!isFunctionBlock(node)) throw new Error('Choose an existing function block.');
      choose({ type: 'node', id });
      render();
    },
    clearSelection() { escapeSelection(); selection.clear(); selected = null; render(); },
    createFunction(title, category) {
      if (!canEdit() || isSubject() || getTeam()?.id !== getOwnTeam()) throw new Error('Open your own editable team to create a function.');
      const details = suggestionDetails(title, category, getOwnTeam(), getTeams().map(team => team.id));
      return addBlock('suggestion', details.title, { category: details.category, owner: details.owner });
    },
    initSpeckle: () => speckle.callbackPending ? ensureSpeckle() : false,
    setUser: id => {
      if (id !== userId) { clipboard = null; clipboardSource = null; pasteCount = 0; analysisBrowser.clear(); previewChoices.clear(); }
      userId = id;
      speckle.setUser(id);
    },
    startClaim({ text, sourceUrl }) {
      if (!canEdit()) return;
      escapeSelection();
      const claim = captureDesignClaim(records(), {
        id: crypto.randomUUID(), teamId: getTeam().id, text, sourceUrl, capturedAt: new Date().toISOString()
      });
      addLinked('claim', claim.id);
      feedback('Source claim captured as a read-only planning record. Rename or annotate its canvas block; the original excerpt is preserved.');
    },
    reset() { closeDetails(); if ($('tbChooser').open) $('tbChooser').close(); setTool('pointer'); analysisBrowser.clear(); speckle.reset(); elementFlow.reset(); escapeSelection(); selection.clear(); selected = null; zoom = 1; $('tbZoom').value = '1'; $('tbStage').scrollTo(0, 0); feedback('Select a block or connection. Double-click to edit. Copy/paste keeps internal wires; saves are explicit.'); }
  };
}

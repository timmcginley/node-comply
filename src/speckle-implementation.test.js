import test from 'node:test';
import assert from 'node:assert/strict';
import { SPECKLE_SUGGESTIONS, convertSpeckleSuggestions, speckleEnabled } from './speckle-implementation.js';
import { restoreWorkshop } from './workshop-data.js';
import { makeBlock, wireError, blockWarnings } from './toolbench-data.js';
import { isCapture, setCaptureReference } from './speckle-client.js';
import { isElementFunction, countElements } from './element-data.js';
import { copyPatch, pastePatch } from './toolbench-edit.js';
import { workspacePayload, validateWorkspace } from './workspace-store.js';
import { focusPayload } from './focus-data.js';

function fixture() {
  const nodes = Object.keys(SPECKLE_SUGGESTIONS).map((functionId, index) => ({
    ...makeBlock(`step-${index}`, 'capture', `Student's step ${index}`, index * 300, 30),
    functionId, functionVersion: 1, owner: 'MAT-35', note: 'Keep my notes',
    inputs: index === 0 ? [] : [{ id: `step-${index}:in`, label: 'Input' }],
    outputs: index === 5 ? [] : [{ id: `step-${index}:out`, label: 'Output' }],
    capture: { serverUrl: 'https://app.speckle.systems', projectId: 'p', modelId: 'm', versionId: 'v' },
    propertyResult: { objectCount: 4 }, elementResult: { elementIds: ['one'] }, countResult: { value: 1 },
    implementationUrl: 'https://github.com/example/team/tree/main/A4',
    analysisLink: { repositoryUrl: 'https://github.com/example/team', path: 'A4/walls' }
  }));
  const wires = nodes.slice(1).map((node, index) => ({
    id: `wire-${index}`, kind: 'data', from: nodes[index].id, fromPort: nodes[index].outputs[0].id,
    to: node.id, toPort: node.inputs[0].id, label: 'Student data'
  }));
  const result = { id: 'shared', nodeId: nodes[0].id, providerTeamId: 'MAT-35', title: 'Retained delivery',
    url: 'https://github.com/example/team/blob/abc/A4/result.json', model: 'Model v1',
    codeRevision: 'Recorded revision', settings: 'None', description: 'Retained limitations',
    readyForReview: true, createdAt: '2026-11-29T12:00:00Z' };
  nodes[0].sharedResults = [result];
  nodes[0].selectedSharedResultId = result.id;
  wires[0].exchanges = [{ id: 'review', result: structuredClone(result), receiverTeamId: 'MAT-35',
    reviewStatus: 'Ready to try', useStatus: 'Not tried', reviewNote: '', functionUrl: '', useNote: '',
    createdAt: '2026-11-29T13:00:00Z' }];
  return restoreWorkshop({ toolbenchNodes: nodes, toolbenchWires: wires, evidence: [{ id: 'archive' }] });
}

test('all six legacy implementations convert idempotently without changing source objects, IDs, sockets, links or historical data', () => {
  const original = fixture();
  const source = structuredClone(original);
  const records = restoreWorkshop(original);
  assert.equal(convertSpeckleSuggestions(records), 6);
  assert.deepEqual(original, source);
  assert.equal(convertSpeckleSuggestions(records), 0);
  for (const [index, node] of records.toolbenchNodes.entries()) {
    assert.equal(node.kind, 'suggestion');
    assert.equal(node.implementationMode, 'planning');
    assert.equal(node.category, SPECKLE_SUGGESTIONS[node.functionId].category);
    const { kind, implementationMode, category, ...retained } = node;
    const { kind: oldKind, ...oldRetained } = source.toolbenchNodes[index];
    assert.deepEqual(retained, oldRetained);
    assert.equal(isCapture(node), false);
    assert.equal(isElementFunction(node), false);
    assert.equal(blockWarnings(node.id, records).includes('Capture version not selected'), false);
  }
  assert.deepEqual(records.toolbenchWires, source.toolbenchWires);
  assert.deepEqual(records.evidence, source.evidence);
  assert.ok(records.toolbenchWires.every(wire => !wireError(wire, records)));
  assert.deepEqual(workspacePayload('MAT-35', records, { general: null, scoped: null }).records, records);
  assert.deepEqual(focusPayload('materials', records).records, records);
});

test('execution requires explicit opt-in and switching back retains configuration without treating it as active', () => {
  const records = fixture();
  const node = records.toolbenchNodes[0];
  assert.equal(isCapture(node), false);
  assert.throws(() => setCaptureReference(node, node.capture), /explicitly enabled/);
  convertSpeckleSuggestions(records);
  const model = records.toolbenchNodes[0], count = records.toolbenchNodes[4];
  const before = structuredClone(model.capture);
  assert.throws(() => countElements(count, records), /count function/);
  model.implementationMode = 'speckle';
  assert.equal(isCapture(model), true);
  assert.equal(isElementFunction(count), false);
  assert.equal(speckleEnabled(model), true);
  model.implementationMode = 'planning';
  assert.equal(isCapture(model), false);
  assert.deepEqual(model.capture, before);
});

test('saved explicit choices survive loading while copied and older pasted implementations revert to suggestions without execution results', () => {
  const records = fixture();
  convertSpeckleSuggestions(records);
  for (const node of records.toolbenchNodes) node.implementationMode = 'speckle';
  assert.equal(convertSpeckleSuggestions(records), 0);
  const saved = workspacePayload('MAT-35', records, { general: null, scoped: null });
  assert.equal(validateWorkspace(saved, 'MAT-35').records.toolbenchNodes[0].implementationMode, 'speckle');
  const patch = copyPatch(records, records.toolbenchNodes.map(node => node.id));
  assert.ok(patch.nodes.every(node => node.kind === 'suggestion' && node.implementationMode === 'planning'));
  for (const node of patch.nodes) { delete node.implementationMode; node.kind = 'capture'; }
  let next = 0;
  const pasted = pastePatch(patch, restoreWorkshop({}), { x: 30, y: 30, teamId: 'MAT-35', makeId: () => `copy-${++next}` });
  assert.equal(pasted.wires.length, 5);
  assert.ok(pasted.nodes.every(node => node.kind === 'suggestion' && node.implementationMode === 'planning' && !node.countResult));
});

test('unrelated functions remain unchanged and invalid implementation choices are rejected by both save formats', () => {
  const custom = { ...makeBlock('custom', 'activity', 'My custom analysis'), functionId: 'custom.analysis' };
  const records = restoreWorkshop({ toolbenchNodes: [custom] });
  assert.equal(convertSpeckleSuggestions(records), 0);
  assert.equal(records.toolbenchNodes[0], custom);
  for (const mode of ['automatic', null, false]) {
    const broken = { ...fixture().toolbenchNodes[0], implementationMode: mode };
    assert.throws(() => workspacePayload('MAT-35', { toolbenchNodes: [broken] }, { general: null, scoped: null }), /implementation approach/);
    assert.throws(() => focusPayload('materials', { toolbenchNodes: [broken] }), /implementation approach/);
  }
});

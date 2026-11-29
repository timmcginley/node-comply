import test from 'node:test';
import assert from 'node:assert/strict';
import { restoreWorkshop } from './workshop-data.js';
import { stageInformationRequest, validateRequestDrafts, identifiedJson, createInformationRepository } from './information-requests.js';
import { focusPayload, createFocusRepository } from './focus-data.js';
import { workspacePayload } from './workspace-store.js';
import { blockDisplayTitle } from './implementation-data.js';
import { validateImplementationMode, speckleEnabled } from './speckle-implementation.js';

function requestFixture() {
  const input = { id: 'input', nodeId: 'source', providerTeamId: 'ARC-01', title: 'Quantities',
    url: `https://github.com/example/team/blob/${'a'.repeat(40)}/A4/result.json`,
    model: '2606 / IFC v1', codeRevision: 'run commit', settings: 'None', description: 'Units and limitations',
    readyForReview: true, createdAt: '2026-11-29T12:00:00Z' };
  const source = { id: 'source', kind: 'suggestion', category: 'Capture', owner: 'ARC-01', title: 'Capture: Source',
    inputs: [], outputs: [{ id: 'out', label: 'Data' }], sharedResults: [input], selectedSharedResultId: input.id };
  const target = { id: 'target', kind: 'suggestion', category: 'Calculate', owner: 'ARC-02', title: 'Calculate: Quantities',
    inputs: [{ id: 'in', label: 'Data' }], outputs: [{ id: 'result', label: 'JSON' }] };
  const wire = { id: 'wire', kind: 'data', from: 'source', fromPort: 'out', to: 'target', toPort: 'in', label: 'Input' };
  return { records: restoreWorkshop({ toolbenchNodes: [source, target], toolbenchWires: [wire] }), wire };
}

test('request drafts capture exact JSON and comparison identifiers without sharing or retargeting them', () => {
  const { records, wire } = requestFixture();
  const model = { buildingCode: '2606', revisionId: '00000000-0000-4000-8000-000000000001' };
  const baseline = { buildingCode: '308X', revisionId: '00000000-0000-4000-8000-000000000002' };
  const draft = stageInformationRequest(records, wire, { resultId: 'input', title: 'Compare quantities',
    instruction: 'Return grouped changes', requestedModel: model, baselineModel: baseline }, { ownTeam: 'ARC-01' });
  assert.notEqual(draft.inputResult, records.toolbenchNodes[0].sharedResults[0]);
  assert.deepEqual(draft.baselineModel, baseline);
  assert.equal(focusPayload('architecture', records).records.requestDrafts.length, 1);
  assert.throws(() => workspacePayload('ARC-01', records, { general: null, scoped: null }), /shared subject/);
  records.toolbenchNodes[0].selectedSharedResultId = '';
  assert.equal(draft.inputResult.id, 'input');
  records.toolbenchWires[0].toPort = 'another';
  assert.throws(() => validateRequestDrafts(records), /no longer matches/);
});

test('staging rejects foreign senders, unpinned/non-JSON inputs and missing model revision identities atomically', () => {
  const { records, wire } = requestFixture();
  const input = { resultId: 'input', title: 'Request', instruction: 'Return JSON',
    requestedModel: { buildingCode: '2606', revisionId: '00000000-0000-4000-8000-000000000001' } };
  assert.throws(() => stageInformationRequest(records, wire, input, { ownTeam: 'ARC-02' }), /sending team/);
  for (const url of ['https://github.com/example/team/blob/main/result.json', 'https://example.test/result.json',
    `https://github.com/example/team/blob/${'a'.repeat(40)}/result.ifc`]) {
    assert.throws(() => identifiedJson({ ...records.toolbenchNodes[0].sharedResults[0], url }), /JSON|commit-specific/);
  }
  assert.throws(() => stageInformationRequest(records, wire, { ...input, requestedModel: { buildingCode: '2606' } }, { ownTeam: 'ARC-01' }), /IFC revision/);
  assert.throws(() => identifiedJson({ ...records.toolbenchNodes[0].sharedResults[0], description: 'x'.repeat(4001) }), /4,000/);
  assert.doesNotThrow(() => identifiedJson({ ...records.toolbenchNodes[0].sharedResults[0], description: 'x'.repeat(4000) }));
  assert.throws(() => validateRequestDrafts({ ...records, requestDrafts: null }), /Invalid staged/);
  const legacy = { ...records };
  delete legacy.requestDrafts;
  assert.doesNotThrow(() => validateRequestDrafts(legacy));
  assert.equal(records.requestDrafts.length, 0);
});

test('registry and history reads reject truncated lists rather than showing incomplete exchange context', async () => {
  const responses = {
    course_buildings: { data: [], count: 0 },
    building_model_revisions: { data: Array(1000).fill({}), count: 1001 },
    information_request_events: { data: Array(501).fill({}), count: 501 },
    information_requests: { data: [{ id: 'request' }], count: 1 },
    information_request_reads: { data: [], count: 1 }
  };
  const repo = createInformationRepository({ from: table => ({
    select() { return this; }, eq() { return this; }, in() { return this; }, order() { return this; },
    limit() { return Promise.resolve(responses[table]); },
    then(resolve, reject) { return Promise.resolve(responses[table]).then(resolve, reject); }
  }) });
  await assert.rejects(repo.registry(), /No truncated list/);
  responses.building_model_revisions = { data: Array(1000).fill({}), count: 1000 };
  assert.equal((await repo.registry()).revisions.length, 1000);
  responses.building_model_revisions = { data: [{}], count: 2 };
  await assert.rejects(repo.registry(), /No truncated list/);
  await assert.rejects(repo.history('request'), /not been truncated/);
  await assert.rejects(repo.inbox('ARC-01'), /Read markers could not be loaded completely/);
});

test('display titles omit only a leading category, and GitHub is a local linked implementation rather than executable Speckle', () => {
  assert.equal(blockDisplayTitle({ title: 'Calculate: Corridor capacity' }), 'Corridor capacity');
  assert.equal(blockDisplayTitle({ title: 'Corridor: east' }), 'Corridor: east');
  const node = { kind: 'suggestion', title: 'Tool', implementationMode: 'github', analysisLink: { path: 'A4/tool' } };
  assert.doesNotThrow(() => validateImplementationMode(node));
  assert.equal(speckleEnabled(node), false);
  assert.throws(() => validateImplementationMode({ ...node, analysisLink: undefined }), /linked A4/);
  assert.throws(() => validateImplementationMode({ ...node, implementationMode: 'speckle' }), /predefined/);
});

test('staged requests never fall through to an older subject-save RPC when the exchange migration is missing', async () => {
  const { records, wire } = requestFixture();
  stageInformationRequest(records, wire, { resultId: 'input', title: 'Request', instruction: 'Return JSON',
    requestedModel: { buildingCode: '2606', revisionId: '00000000-0000-4000-8000-000000000001' } }, { ownTeam: 'ARC-01' });
  let saves = 0;
  const repo = createFocusRepository({
    from: () => ({ select() { return this; }, limit: async () => ({ error: { message: 'table missing' } }) }),
    rpc: async () => { ++saves; }
  });
  await assert.rejects(repo.save('architecture', 0, focusPayload('architecture', records)), /subject was not saved.*migration/);
  assert.equal(saves, 0);
  assert.equal(records.requestDrafts.length, 1);
});

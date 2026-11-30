import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { stageInformationRequest } from '../src/information-requests.js';
import { focusPayload } from '../src/focus-data.js';
import { workspacePayload } from '../src/workspace-store.js';
import { restoreWorkshop } from '../src/workshop-data.js';

test('information exchange migration delivers atomically and enforces team roles, immutable inputs, private reads and revision conflicts', async t => {
  const db = new PGlite();
  const users = [1, 2, 3, 4].map(number => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`);
  const [alice, bob, outsider, facilitator] = users;
  const role = async (user, action, name = 'authenticated') => {
    await db.exec(`set role ${name}`);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user || '']);
    try { return await action(); } finally { await db.exec('reset role'); }
  };
  const save = (revision, payload) => db.query('select * from public.save_focus_canvas($1,$2,$3::jsonb)', ['architecture', revision, JSON.stringify(payload)]);
  const respond = (id, revision, status, note = '', result = null, confirmed = false) =>
    db.query('select * from public.respond_information_request($1,$2,$3,$4,$5::jsonb,$6)', [id, revision, status, note, result && JSON.stringify(result), confirmed]);
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema auth,public to anon,authenticated;
      grant execute on function auth.uid() to anon,authenticated;`);
    for (const file of ['migrations/20261026_workspace.sql', 'migrations/20261102_focus_canvases.sql', 'releases/20261130_workshop_update.sql']) {
      await db.exec(await readFile(new URL(`./${file}`, import.meta.url), 'utf8'));
    }
    for (const user of users) await db.query('insert into auth.users values ($1)', [user]);
    for (const [user, team] of [[alice, 'ARC-01'], [bob, 'ARC-02'], [outsider, 'ARC-03']]) {
      await db.query('insert into public.team_memberships values ($1,$2)', [user, team]);
    }
    await db.query('insert into public.facilitators values ($1)', [facilitator]);
    const addModel = (code, label) => db.query('select * from public.add_building_model_revision($1,$2,$3)',
      [code, label, `https://example.test/${code}/${label}.ifc`]);
    await role(alice, () => assert.rejects(addModel('2606', 'v1'), /Only facilitators/));
    const model = (await role(facilitator, () => addModel('2606', 'v1'))).rows[0];
    const baseline = (await role(facilitator, () => addModel('308X', 'existing'))).rows[0];
    await role(facilitator, () => assert.rejects(db.query('select * from public.add_building_model_revision($1,$2,$3)',
      ['2606', 'too-long', `https://example.test/${'x'.repeat(4000)}.ifc`]), /HTTPS source link/));
    assert.deepEqual((await db.query('select code from public.course_buildings order by code')).rows.map(row => row.code),
      ['2508', '2601', '2602', '2606', '2608', '2609', '308X']);
    const inputResult = { id: 'input', nodeId: 'source', providerTeamId: 'ARC-01', title: 'Quantities',
      url: `https://github.com/example/team/blob/${'a'.repeat(40)}/A4/result.JSON`, model: '2606 / IFC v1',
      codeRevision: 'run commit', settings: 'None', description: 'Units and limitations',
      readyForReview: true, createdAt: '2026-11-29T12:00:00Z' };
    const wire = { id: 'wire', kind: 'data', from: 'source', fromPort: 'out', to: 'target', toPort: 'in', label: 'Input' };
    const records = restoreWorkshop({ toolbenchNodes: [
      { id: 'source', title: 'Source', kind: 'suggestion', category: 'Capture', owner: 'ARC-01', inputs: [],
        outputs: [{ id: 'out', label: 'JSON' }], sharedResults: [inputResult] },
      { id: 'target', title: 'Count', kind: 'suggestion', category: 'Calculate', owner: 'ARC-02',
        inputs: [{ id: 'in', label: 'Input' }], outputs: [] }
    ], toolbenchWires: [wire] });
    const draft = stageInformationRequest(records, wire, { resultId: 'input', title: 'Compare quantities', instruction: 'Return grouped changes',
      requestedModel: { buildingCode: '2606', revisionId: model.id }, baselineModel: { buildingCode: '308X', revisionId: baseline.id } },
    { ownTeam: 'ARC-01' });
    const document = focusPayload('architecture', records);
    await role(bob, () => assert.rejects(save(0, document), /sending team/));
    assert.equal((await db.query('select * from public.focus_canvases')).rows.length, 0);
    const saved = (await role(alice, () => save(0, document))).rows[0];
    assert.deepEqual(saved.payload.records.requestDrafts, []);
    const request = (await db.query('select * from public.information_requests')).rows[0];
    assert.equal(request.created_by, alice);
    assert.equal(request.request_body.baselineModel.buildingCode, '308X');
    assert.equal(request.request_body.requestedModel.label, 'v1');
    await role(alice, () => assert.rejects(save(0, document), /CANVAS_CONFLICT/));
    await role(alice, () => save(1, document));
    assert.equal((await db.query('select * from public.information_requests')).rows.length, 1);
    const invalid = structuredClone(document);
    invalid.records.requestDrafts[0].id = crypto.randomUUID();
    invalid.records.requestDrafts[0].requestedModel.revisionId = crypto.randomUUID();
    await role(alice, () => assert.rejects(save(2, invalid), /registered building/));
    assert.equal((await db.query('select revision from public.focus_canvases')).rows[0].revision, 2);
    assert.equal((await db.query('select * from public.information_requests')).rows.length, 1);

    await role(outsider, async () => {
      assert.equal((await db.query('select * from public.information_requests')).rows.length, 0);
      assert.equal((await db.query('select * from public.information_request_events')).rows.length, 0);
      await assert.rejects(respond(draft.id, 1, 'In progress'), /Only the receiving/);
    });
    await role(bob, async () => {
      await db.query('select public.mark_information_request_read($1,$2)', [draft.id, 1]);
      assert.equal((await db.query('select * from public.information_request_reads')).rows.length, 1);
      await assert.rejects(db.query("update public.information_requests set status='Result returned'"), /permission denied/);
      await assert.rejects(db.query("update public.information_request_events set note='forged'"), /permission denied/);
    });
    await role(alice, async () => {
      assert.equal((await db.query('select * from public.information_request_reads')).rows.length, 0);
      await assert.rejects(respond(draft.id, 1, 'In progress'), /Only the receiving/);
    });
    await role(null, () => assert.rejects(db.query('select * from public.information_requests'), /permission denied/), 'anon');
    await role(bob, () => respond(draft.id, 1, 'In progress'));
    await role(bob, () => assert.rejects(respond(draft.id, 1, 'Blocked', 'Needs data'), /REQUEST_CONFLICT/));
    await role(bob, () => assert.rejects(respond(draft.id, 2, 'Blocked'), /Explain the blocker/));
    await role(bob, () => respond(draft.id, 2, 'Blocked', 'Need clarification'));

    const returned = { ...records.toolbenchNodes[0].sharedResults[0], id: 'response', nodeId: 'result-node',
      providerTeamId: 'ARC-02', title: 'Grouped changes' };
    await role(bob, () => assert.rejects(respond(draft.id, 3, 'Result returned', '', returned), /Confirm the returned/));
    await role(bob, () => assert.rejects(respond(draft.id, 3, 'Result returned', '', returned, true), /existing saved/));
    const output = workspacePayload('ARC-02', { toolbenchNodes: [{ id: 'result-node', sharedResults: [returned] }] }, { general: null, scoped: null });
    await role(bob, () => db.query('select * from public.save_workspace($1,$2,$3::jsonb)', ['ARC-02', 0, JSON.stringify(output)]));
    const completed = (await role(bob, () => respond(draft.id, 3, 'Result returned', 'Matches requested comparison', returned, true))).rows[0];
    assert.equal(completed.revision, 4);
    assert.deepEqual(completed.request_body.inputResult, draft.inputResult);
    assert.deepEqual((await db.query('select status from public.information_request_events order by revision')).rows.map(row => row.status),
      ['Requested', 'In progress', 'Blocked', 'Result returned']);
    await role(alice, () => assert.rejects(respond(draft.id, 4, 'Cancelled'), /already closed/));

    records.requestDrafts = [];
    const next = stageInformationRequest(records, wire, { resultId: 'input', title: 'Another request', instruction: 'Return another dataset',
      requestedModel: { buildingCode: '2606', revisionId: model.id } }, { ownTeam: 'ARC-01' });
    await role(alice, () => save(2, focusPayload('architecture', records)));
    await role(facilitator, () => respond(next.id, 1, 'In progress'));
    await role(bob, () => assert.rejects(respond(next.id, 2, 'Cancelled'), /Only the receiving/));
    await role(alice, () => respond(next.id, 2, 'Cancelled'));
    assert.equal((await db.query('select status from public.information_requests where id=$1', [next.id])).rows[0].status, 'Cancelled');
    await role(bob, () => assert.rejects(db.query('select * from public.save_focus_canvas_base($1,$2,$3::jsonb)', ['architecture', 2, JSON.stringify(saved.payload)]), /permission denied/));
  } finally { await db.close(); }
});

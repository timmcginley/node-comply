import { jsonResultSource } from './json-preview.js';
import { isFunctionBlock } from './implementation-data.js';
import { validateHandoffs } from './handoff-data.js';
import { sameWorkspace } from './workspace-store.js';

export const REQUEST_STATES = ['Requested', 'In progress', 'Blocked', 'Result returned', 'Cancelled'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (value, label) => {
  if (typeof value !== 'string' || !value.trim() || value.length > 4000) throw new Error(`${label} is required (maximum 4,000 characters).`);
  return value.trim();
};

export function identifiedJson(result) {
  validateHandoffs({ toolbenchNodes: [{ id: result?.nodeId, sharedResults: [result] }], toolbenchWires: [] });
  for (const field of ['id', 'nodeId', 'title', 'model', 'codeRevision', 'settings', 'description', 'createdAt']) text(result[field], `Shared result ${field}`);
  if (!requestJsonEligible(result) || !jsonResultSource(result.url).pinned) {
    throw new Error('Use a shared JSON result marked ready for review with a full commit-specific GitHub link.');
  }
  return result;
}

export const requestJsonEligible = result => result?.readyForReview === true && typeof result.url === 'string' &&
  /^https:\/\/(?:github\.com\/[\w.-]+\/[\w.-]+\/blob\/|raw\.githubusercontent\.com\/[\w.-]+\/[\w.-]+\/)[a-f0-9]{40}\/[^?#\s]+\.json$/i.test(result.url);

function modelReference(value) {
  if (!value || !/^[A-Z0-9-]{1,32}$/.test(value.buildingCode) || !uuid.test(value.revisionId)) {
    throw new Error('Choose a building and an identified IFC revision from Settings.');
  }
}

export function validateRequestDrafts(records) {
  const drafts = records.requestDrafts === undefined ? [] : records.requestDrafts;
  if (!Array.isArray(drafts)) throw new Error('Invalid staged information requests: expected an array.');
  if (drafts.length > 100) throw new Error('A subject draft supports at most 100 staged information requests.');
  const ids = new Set();
  for (const draft of drafts) {
    if (!uuid.test(draft?.id) || ids.has(draft.id)) throw new Error('Invalid or duplicate information request ID.');
    ids.add(draft.id);
    text(draft.title, 'Request title');
    text(draft.instruction, 'Expected output / instruction');
    modelReference(draft.requestedModel);
    if (draft.baselineModel !== null) modelReference(draft.baselineModel);
    identifiedJson(draft.inputResult);
    const wire = records.toolbenchWires.find(item => item.id === draft.wireId && item.kind === 'data');
    const source = records.toolbenchNodes.find(item => item.id === wire?.from);
    const target = records.toolbenchNodes.find(item => item.id === wire?.to);
    if (!source || !isFunctionBlock(target) || source.owner !== draft.senderTeamId ||
        target.owner !== draft.receiverTeamId || !draft.senderTeamId || !draft.receiverTeamId ||
        draft.inputResult.providerTeamId !== draft.senderTeamId ||
        draft.inputResult.nodeId !== source.id || draft.function?.id !== target.id ||
        draft.function.inputPortId !== wire.toPort ||
        !source.outputs.some(port => port.id === wire.fromPort) || !target.inputs.some(port => port.id === wire.toPort) ||
        !source.sharedResults?.some(result => sameWorkspace(result, draft.inputResult))) {
      throw new Error('A staged request no longer matches its connection, teams or shared input. Cancel the draft or restore the original connection before saving.');
    }
  }
}

export function stageInformationRequest(records, wire, input, { ownTeam, facilitator = false, id = crypto.randomUUID() }) {
  const source = records.toolbenchNodes.find(node => node.id === wire?.from);
  const target = records.toolbenchNodes.find(node => node.id === wire?.to);
  if (!source || !target || wire.kind !== 'data') throw new Error('Choose an existing subject information connection.');
  if (!facilitator && (!ownTeam || source?.owner !== ownTeam)) throw new Error('Only the sending team or a facilitator can stage this request.');
  const result = source?.sharedResults?.find(item => item.id === input.resultId);
  const draft = {
    id, wireId: wire.id, senderTeamId: source.owner, receiverTeamId: target?.owner,
    title: text(input.title, 'Request title'), instruction: text(input.instruction, 'Expected output / instruction'),
    requestedModel: structuredClone(input.requestedModel), baselineModel: input.baselineModel ? structuredClone(input.baselineModel) : null,
    inputResult: structuredClone(result),
    function: { id: target?.id, title: target?.title, inputPortId: wire.toPort,
      implementationUrl: target?.implementationUrl || '', analysisLink: target?.analysisLink || null }
  };
  const candidate = { ...records, requestDrafts: [...(records.requestDrafts || []), draft] };
  validateRequestDrafts(candidate);
  records.requestDrafts = candidate.requestDrafts;
  return draft;
}

export function createInformationRepository(client) {
  const result = (response, label) => {
    if (response.error) throw new Error(`${label}: ${response.error.message}. Check the information-exchanges migration.`);
    return response.data;
  };
  async function rpc(name, args, label) {
    return result(await client.rpc(name, args), label);
  }
  return {
    async registry() {
      const [buildings, revisions] = await Promise.all([
        client.from('course_buildings').select('*', { count: 'exact' }).order('code'),
        client.from('building_model_revisions').select('*', { count: 'exact' }).order('label').limit(1000)
      ]);
      const data = { buildings: result(buildings, 'Buildings unavailable'), revisions: result(revisions, 'IFC revisions unavailable') };
      if (buildings.count == null || data.buildings.length !== buildings.count) throw new Error('The building registry could not be loaded completely. No truncated list is being shown.');
      if (revisions.count == null || revisions.count > 1000 || data.revisions.length !== revisions.count) throw new Error('The model registry could not be loaded completely within the supported 1,000 revisions. No truncated list is being shown.');
      return data;
    },
    async inbox(team) {
      const [received, sent] = await Promise.all([
        client.from('information_requests').select('*', { count: 'exact' }).eq('receiver_team_id', team).order('updated_at', { ascending: false }).limit(501),
        client.from('information_requests').select('*', { count: 'exact' }).eq('sender_team_id', team).order('updated_at', { ascending: false }).limit(501)
      ]);
      const rows = [...result(received, 'Received requests unavailable'), ...result(sent, 'Sent requests unavailable')];
      if (received.count == null || sent.count == null || received.count > 500 || sent.count > 500
        || received.data.length !== received.count || sent.data.length !== sent.count) throw new Error('This team inbox could not be loaded completely within 500 requests per view. The list has not been truncated.');
      const requests = [...new Map(rows.map(row => [row.id, row])).values()];
      let reads = [];
      if (requests.length) {
        const response = await client.from('information_request_reads').select('request_id,read_revision', { count: 'exact' })
          .in('request_id', requests.map(row => row.id));
        reads = result(response, 'Read markers unavailable');
        if (response.count == null || reads.length !== response.count) throw new Error('Read markers could not be loaded completely. Unread alerts have not been recalculated.');
      }
      return { requests, reads };
    },
    async history(id) {
      const response = await client.from('information_request_events').select('*', { count: 'exact' }).eq('request_id', id).order('revision').limit(501);
      const events = result(response, 'Request history unavailable');
      if (response.count == null || response.count > 500 || events.length !== response.count) throw new Error('This request history could not be loaded completely within 500 events. The history has not been truncated.');
      return events;
    },
    async results(team) {
      const [workspace, focuses] = await Promise.all([
        client.from('workspaces').select('payload').eq('team_id', team).maybeSingle(),
        client.from('focus_canvases').select('payload')
      ]);
      const documents = [result(workspace, 'Team results unavailable'), ...result(focuses, 'Subject results unavailable')].filter(Boolean);
      const results = documents.flatMap(row => row.payload.records.toolbenchNodes.flatMap(node => node.sharedResults || []))
        .filter(item => item.providerTeamId === team);
      for (const row of documents) validateHandoffs(row.payload.records);
      return [...new Map(results.filter(requestJsonEligible).map(item => [JSON.stringify(item), item])).values()];
    },
    async read(id, revision) {
      await rpc('mark_information_request_read', { p_id: id, p_revision: revision }, 'Read marker was not saved');
    },
    async respond(row, status, note, returnedResult, confirmed) {
      const saved = await rpc('respond_information_request', { p_id: row.id, p_expected_revision: row.revision,
        p_status: status, p_note: note, p_result: returnedResult || null, p_context_confirmed: !!confirmed }, 'Response was not saved');
      const value = Array.isArray(saved) ? saved[0] : saved;
      if (!value || value.id !== row.id || value.revision !== row.revision + 1) throw new Error('The server did not confirm the request response. Refresh before retrying.');
      return value;
    },
    async building(code, name) {
      return rpc('save_course_building', { p_code: code, p_name: name }, 'Building was not saved');
    },
    async revision(building, label, url) {
      return rpc('add_building_model_revision', { p_building_code: building, p_label: label, p_url: url }, 'IFC revision was not added');
    }
  };
}

import test from 'node:test';
import assert from 'node:assert/strict';
import { implementationUrl, isFunctionBlock } from './implementation-data.js';
import { makeBlock } from './toolbench-data.js';
import { restoreWorkshop } from './workshop-data.js';
import { workspacePayload } from './workspace-store.js';
import { focusPayload } from './focus-data.js';
import { copyPatch, pastePatch } from './toolbench-edit.js';

test('implementation links support developing branches and pinned commits without fetching or rewriting them', () => {
  for (const url of [
    'https://github.com/team/repository',
    'https://github.com/team/repository/tree/main/A4/window_count',
    'https://github.com/team/repository/blob/abc123/A4/window_count/src/main.py'
  ]) assert.equal(implementationUrl(url), url);
  assert.equal(implementationUrl(''), '');
  for (const invalid of [
    null, {}, 'javascript:alert(1)', 'https://user:secret@github.com/team/repo',
    'https://github.com.evil.test/team/repo', 'http://github.com/team/repo',
    'https://github.com/team', 'https://github.com:8443/team/repo', 'relative/code.py'
  ]) assert.throws(() => implementationUrl(invalid));
});

test('function selection excludes information, claims and process context but includes planned and built-in functions', () => {
  for (const kind of ['suggestion', 'activity', 'provider']) assert.equal(isFunctionBlock(makeBlock(kind, kind, kind)), true);
  assert.equal(isFunctionBlock({ ...makeBlock('model', 'capture', 'Model'), functionId: 'speckle.capture-model' }), true);
  for (const kind of ['data', 'claim', 'request', 'assumption', 'event', 'gateway']) {
    assert.equal(isFunctionBlock(makeBlock(kind, kind, kind)), false);
  }
  assert.equal(isFunctionBlock(null), false);
});

test('team and subject saves retain implementation links, accept old blocks and reject invalid links', () => {
  const node = { ...makeBlock('function', 'suggestion', 'Windows'), category: 'Calculate' };
  const records = restoreWorkshop({ toolbenchNodes: [node] });
  const team = () => workspacePayload('ARC-01', records, { general: null, scoped: null });
  assert.doesNotThrow(team);
  node.implementationUrl = 'https://github.com/team/repo/tree/main/A4/windows';
  assert.equal(team().records.toolbenchNodes[0].implementationUrl, node.implementationUrl);
  assert.equal(focusPayload('architecture', records).records.toolbenchNodes[0].implementationUrl, node.implementationUrl);
  for (const invalid of ['javascript:alert(1)', {}, 'https://other.test/code']) {
    node.implementationUrl = invalid;
    assert.throws(team);
    assert.throws(() => focusPayload('architecture', records));
  }
});

test('copied implementation links remain independently editable without transferring shared deliveries', () => {
  const node = { ...makeBlock('function', 'suggestion', 'Windows'), category: 'Calculate',
    implementationUrl: 'https://github.com/team/repo/tree/main/A4/windows',
    sharedResults: [{ id: 'old-result' }], selectedSharedResultId: 'old-result' };
  const source = restoreWorkshop({ toolbenchNodes: [node] });
  const target = restoreWorkshop({});
  let next = 0;
  const pasted = pastePatch(copyPatch(source, ['function']), target, {
    x: 30, y: 30, teamId: 'IND-01', makeId: () => `new-${++next}`
  }).nodes[0];
  assert.equal(pasted.implementationUrl, node.implementationUrl);
  assert.equal(pasted.sharedResults, undefined);
  pasted.implementationUrl = 'https://github.com/receiver/repo/blob/abc/A4/windows.py';
  assert.notEqual(pasted.implementationUrl, node.implementationUrl);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { jsonResultSource, loadJsonResult, renderJsonValue, MAX_JSON_BYTES } from './json-preview.js';

const commit = 'c5ad87f6590691fb4879dd6d57d541a83aa43ff4';
const link = `https://github.com/team/repo/blob/${commit}/A4/result.json`;

test('JSON sources preserve commit/file paths, distinguish branch links and reject unsafe or unsupported URLs', () => {
  assert.deepEqual(jsonResultSource(`${link}?raw=true#L1`), {
    url: `https://raw.githubusercontent.com/team/repo/${commit}/A4/result.json`, pinned: true
  });
  assert.equal(jsonResultSource('https://github.com/team/repo/blob/main/A4/result.json').pinned, false);
  assert.equal(jsonResultSource(`https://raw.githubusercontent.com/team/repo/${commit}/A4/result.json`).pinned, true);
  for (const value of [
    'javascript:alert(1)', 'http://github.com/team/repo/blob/main/result.json',
    'https://user:secret@github.com/team/repo/blob/main/result.json',
    'https://github.com:444/team/repo/blob/main/result.json',
    'https://github.com/team/repo/tree/main/result.json',
    'https://github.com/team/repo/blob/main/result.csv',
    'https://github.com.example.test/team/repo/blob/main/result.json',
    'https://raw.githubusercontent.com/team/repo/result.json',
    'https://example.test/result.json'
  ]) assert.throws(() => jsonResultSource(value));
});

test('JSON loading preserves the source text and omits credentials while rejecting fetch/parse failures', async () => {
  const text = '{"overview":{"Complete":"NO","Warnings":"Review needed"},"values":[0,false,null]}';
  const result = await loadJsonResult(link, { fetchImpl: async (url, options) => {
    assert.equal(url, jsonResultSource(link).url);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(options.referrerPolicy, 'no-referrer');
    return new Response(text);
  } });
  assert.equal(result.text, text);
  assert.deepEqual(result.data.values, [0, false, null]);
  await assert.rejects(loadJsonResult(link, { fetchImpl: async () => new Response('missing', { status: 404 }) }), /404/);
  await assert.rejects(loadJsonResult(link, { fetchImpl: async () => new Response('<html>not JSON</html>') }), /not valid JSON/);
  await assert.rejects(loadJsonResult(link, { fetchImpl: async () => { throw new Error('Network unavailable'); } }), /Network unavailable/);
});

test('JSON loading accepts exactly 2 MiB and rejects oversized streamed and declared bodies', async () => {
  const exact = `"${'x'.repeat(MAX_JSON_BYTES - 2)}"`;
  assert.equal((await loadJsonResult(link, { fetchImpl: async () => new Response(exact) })).text.length, MAX_JSON_BYTES);
  await assert.rejects(loadJsonResult(link, { fetchImpl: async () => new Response(`${exact} `) }), /limited to 2 MiB/);
  await assert.rejects(loadJsonResult(link, { fetchImpl: async () => new Response('{}', {
    headers: { 'Content-Length': String(MAX_JSON_BYTES + 1) }
  }) }), /limited to 2 MiB/);
  const unicode = `"${'é'.repeat(MAX_JSON_BYTES / 2)}"`;
  await assert.rejects(loadJsonResult(link, { fetchImpl: async () => new Response(unicode) }), /limited to 2 MiB/);
});

test('pretty rendering supports summaries and record tables without hiding warnings or converting missing values to zero', () => {
  const rendered = renderJsonValue({
    overview: { Complete: 'NO - see Manual review', Warnings: '<script>review</script>' },
    table: [{ id: 'G001', cost: null, accepted: false }, { id: 'G002', cost: 0, note: '<img src=x onerror=alert(1)>' }],
    materials: { concrete: { volume: 12, units: 'm3' } }
  });
  assert.match(rendered, /<details open>/);
  assert.match(rendered, /NO - see Manual review/);
  assert.match(rendered, /&lt;script&gt;review&lt;\/script&gt;/);
  assert.doesNotMatch(rendered, /<script>|<img/);
  assert.match(rendered, /<table>/);
  assert.match(rendered, /json-null">null/);
  assert.match(rendered, />false</);
  assert.match(rendered, />0</);
  assert.match(rendered, /Not provided/);
});

test('pretty rendering explicitly labels limited lists and depth while retaining empty and primitive results', () => {
  assert.match(renderJsonValue(Array.from({ length: 51 }, (_, id) => ({ id }))), /Showing 50 of 51 items/);
  let nested = { value: 'deep' };
  for (let i = 0; i < 8; ++i) nested = { nested };
  assert.match(renderJsonValue(nested), /Further nesting is available in Raw JSON/);
  assert.match(renderJsonValue([]), /empty list/);
  assert.match(renderJsonValue({}), /empty object/);
  assert.match(renderJsonValue(null), /null/);
  assert.match(renderJsonValue('hello'), /hello/);
});

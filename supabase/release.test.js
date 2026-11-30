import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { workspacePayload } from '../src/workspace-store.js';
import { focusPayload } from '../src/focus-data.js';

const release = await readFile(new URL('./releases/20261130_workshop_update.sql', import.meta.url), 'utf8');

test('combined release preserves all four component migrations under one transaction', async () => {
  const files = ['20261129_team_repositories.sql', '20261129_information_exchanges.sql',
    '20261129_remove_arc04.sql', '20261129_remove_str27.sql'];
  const components = await Promise.all(files.map(file =>
    readFile(new URL(`./migrations/${file}`, import.meta.url), 'utf8')));
  const normalize = sql => sql.replace(/\r\n/g, '\n').replace(/^--.*$/gm, '')
    .replace(/^(begin|commit);$/gm, '').replace(/\n\s*\n/g, '\n').trim();
  assert.equal(normalize(release.slice(release.indexOf('-- Shared team repository settings.'))),
    normalize(components.join('\n')));
});

test('combined release rejects missing prerequisites before making changes', async () => {
  const db = new PGlite();
  try {
    await assert.rejects(db.exec(release), /original workspace and focus-canvas migrations first/);
    await db.exec('rollback');
    assert.equal((await db.query("select to_regclass('public.team_repositories') as table_name")).rows[0].table_name, null);
  } finally { await db.close(); }
});

for (const blockedTeam of [null, 'ARC-04', 'STR-27']) {
  test(`combined release ${blockedTeam ? `rolls everything back when ${blockedTeam} is referenced` : 'installs without changing existing participant work'}`, async () => {
    const db = new PGlite();
    const user = '00000000-0000-4000-8000-000000000001';
    const document = focusPayload('architecture', {});
    const saveFocus = revision => db.query('select * from public.save_focus_canvas($1,$2,$3::jsonb)',
      ['architecture', revision, JSON.stringify(document)]);
    try {
      await db.exec(`
        create role anon; create role authenticated;
        create schema auth; create table auth.users (id uuid primary key);
        create function auth.uid() returns uuid language sql stable as
          $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
        grant usage on schema auth, public to anon, authenticated;
        grant execute on function auth.uid() to anon, authenticated;
      `);
      for (const file of ['20261026_workspace.sql', '20261102_focus_canvases.sql']) {
        await db.exec(await readFile(new URL(`./migrations/${file}`, import.meta.url), 'utf8'));
      }
      await db.query('insert into auth.users values ($1)', [user]);
      await db.query("insert into public.team_memberships values ($1,'ARC-01')", [user]);
      if (blockedTeam) await db.query('insert into public.team_memberships values ($1,$2)', [user, blockedTeam]);
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
      await db.query('select * from public.save_workspace($1,$2,$3::jsonb)',
        ['ARC-01', 0, JSON.stringify(workspacePayload('ARC-01', {}, { general: '<bpmn>retained</bpmn>', scoped: null }))]);
      await saveFocus(0);
      const tables = ['team_memberships', 'workspaces', 'workspace_revisions', 'focus_canvases', 'focus_canvas_revisions'];
      const snapshot = async () => Promise.all(tables.map(async table =>
        (await db.query(`select * from public.${table} order by 1,2`)).rows));
      const before = await snapshot();
      const originalFunction = (await db.query(
        "select pg_get_functiondef('public.save_focus_canvas(text,bigint,jsonb)'::regprocedure) as definition")).rows[0].definition;

      if (blockedTeam) {
        await assert.rejects(db.exec(release), error => error.code === '23503');
        await db.exec('rollback');
        assert.deepEqual((await db.query("select id from public.teams where id in ('ARC-04','STR-27') order by id")).rows,
          [{ id: 'ARC-04' }, { id: 'STR-27' }]);
        const remaining = await db.query(`select to_regclass('public.team_repositories') as repositories,
          to_regclass('public.course_buildings') as buildings, to_regclass('public.information_requests') as requests,
          to_regprocedure('public.save_focus_canvas_base(text,bigint,jsonb)') as base`);
        assert.deepEqual(remaining.rows[0], { repositories: null, buildings: null, requests: null, base: null });
        assert.equal((await db.query(
          "select pg_get_functiondef('public.save_focus_canvas(text,bigint,jsonb)'::regprocedure) as definition")).rows[0].definition,
        originalFunction);
      } else {
        await db.exec(release);
        const registry = JSON.parse(await readFile(new URL('../data/teams.json', import.meta.url), 'utf8'));
        assert.deepEqual((await db.query('select id from public.teams order by id')).rows.map(row => row.id),
          registry.map(team => team.id).sort());
        await db.exec('set role authenticated');
        try {
          const saved = await db.query('select * from public.save_team_repository($1,$2,$3)',
            ['ARC-01', 0, 'https://github.com/example/team']);
          assert.equal(saved.rows[0].updated_by, user);
          assert.equal(saved.rows[0].revision, 1);
        } finally { await db.exec('reset role'); }
        await assert.rejects(db.exec(release), /already installed or partially present/);
        await db.exec('rollback');
        assert.equal((await db.query('select revision from public.team_repositories')).rows[0].revision, 1);
      }
      assert.deepEqual(await snapshot(), before);
      assert.equal((await saveFocus(1)).rows[0].revision, 2);
    } finally { await db.close(); }
  });
}

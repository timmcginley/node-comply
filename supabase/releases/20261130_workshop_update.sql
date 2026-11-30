-- Run once in Supabase SQL Editor after the original workspace/focus migrations.
-- Alternative to all four 20261129 component migrations: do not run both paths.
-- Referenced ARC-04/STR-27 data blocks the entire transaction; nothing is cascaded.
begin;

do $$
begin
  if to_regclass('public.workspaces') is null or to_regclass('public.focus_canvases') is null
    or to_regprocedure('public.save_focus_canvas(text,bigint,jsonb)') is null then
    raise exception 'Apply the original workspace and focus-canvas migrations first.' using errcode = '22023';
  end if;
  if to_regclass('public.team_repositories') is not null or to_regclass('public.course_buildings') is not null
    or to_regclass('public.information_requests') is not null
    or to_regprocedure('public.save_focus_canvas_base(text,bigint,jsonb)') is not null then
    raise exception 'Repository/exchange features are already installed or partially present. Do not rerun this combined migration or mix migration paths.' using errcode = '22023';
  end if;
end;
$$;

-- Shared team repository settings.
create table public.team_repositories (
  team_id text primary key references public.teams(id),
  repository_url text not null check (
    repository_url ~ '^https://github[.]com/[A-Za-z0-9-]{1,39}/[A-Za-z0-9_.-]{1,100}$'
    and split_part(repository_url, '/', 5) !~ '^[.]+$'
  ),
  revision bigint not null check (revision > 0),
  updated_at timestamptz not null,
  updated_by uuid not null references auth.users(id)
);
alter table public.team_repositories enable row level security;
create policy team_repositories_read on public.team_repositories
  for select to authenticated using (true);
revoke all on public.team_repositories from public, anon, authenticated;
grant select on public.team_repositories to authenticated;

create function public.save_team_repository(p_team_id text, p_expected_revision bigint, p_repository_url text)
returns public.team_repositories
language plpgsql security definer
set search_path = ''
as $$
declare
  current_revision bigint;
  saved public.team_repositories;
begin
  if not public.can_edit_workspace(p_team_id) then
    raise exception 'You are not allowed to update this team repository.' using errcode = '42501';
  end if;
  if p_expected_revision is null or p_expected_revision < 0 or p_repository_url is null
    or p_repository_url !~ '^https://github[.]com/[A-Za-z0-9-]{1,39}/[A-Za-z0-9_.-]{1,100}$'
    or split_part(p_repository_url, '/', 5) ~ '^[.]+$' then
    raise exception 'A repository URL and non-negative base revision are required.' using errcode = '22023';
  end if;
  perform 1 from public.teams where id = p_team_id for update;
  if not found then
    raise exception 'Unknown team.' using errcode = '22023';
  end if;
  select revision into current_revision from public.team_repositories where team_id = p_team_id;
  if coalesce(current_revision, 0) <> p_expected_revision then
    raise exception 'REPOSITORY_CONFLICT: another member changed this repository. Refresh Profile before retrying.'
      using errcode = '40001';
  end if;
  insert into public.team_repositories(team_id, repository_url, revision, updated_at, updated_by)
    values (p_team_id, p_repository_url, p_expected_revision + 1, now(), auth.uid())
    on conflict (team_id) do update set repository_url = excluded.repository_url,
      revision = excluded.revision, updated_at = excluded.updated_at, updated_by = excluded.updated_by
    returning * into saved;
  return saved;
end;
$$;
revoke all on function public.save_team_repository(text, bigint, text) from public, anon;
grant execute on function public.save_team_repository(text, bigint, text) to authenticated;

-- Building/IFC registry and identified information exchanges.
create table public.course_buildings (
  code text primary key check (code ~ '^[A-Z0-9-]{1,32}$'),
  name text not null check (length(btrim(name)) between 1 and 200)
);
insert into public.course_buildings values
  ('2508','Building 2508'), ('2601','Building 2601'), ('2602','Building 2602'),
  ('2606','Building 2606'), ('2608','Building 2608'), ('2609','Building 2609'),
  ('308X','Existing Building 308X');
create table public.building_model_revisions (
  id uuid primary key default gen_random_uuid(),
  building_code text not null references public.course_buildings(code),
  label text not null check (length(btrim(label)) between 1 and 200),
  url text not null check (length(url) <= 4000 and url ~ '^https://[^/?#[:space:]@]+/[^?#[:space:]]+$'),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (building_code, label)
);
create table public.information_requests (
  id uuid primary key,
  focus_id text not null references public.focus_areas(id),
  sender_team_id text not null references public.teams(id),
  receiver_team_id text not null references public.teams(id),
  request_body jsonb not null,
  status text not null check (status in ('Requested','In progress','Blocked','Result returned','Cancelled')),
  note text not null default '',
  returned_result jsonb,
  revision bigint not null check (revision > 0),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null,
  updated_by uuid not null references auth.users(id),
  updated_at timestamptz not null
);
create table public.information_request_events (
  request_id uuid not null references public.information_requests(id),
  revision bigint not null,
  status text not null,
  note text not null,
  result jsonb,
  context_confirmed boolean not null,
  recorded_by uuid not null references auth.users(id),
  created_at timestamptz not null,
  primary key (request_id, revision)
);
create table public.information_request_reads (
  request_id uuid not null references public.information_requests(id),
  user_id uuid not null references auth.users(id),
  read_revision bigint not null check (read_revision > 0),
  primary key (request_id, user_id)
);
create index information_requests_receiver on public.information_requests(receiver_team_id, updated_at desc);
create index information_requests_sender on public.information_requests(sender_team_id, updated_at desc);

alter table public.course_buildings enable row level security;
alter table public.building_model_revisions enable row level security;
alter table public.information_requests enable row level security;
alter table public.information_request_events enable row level security;
alter table public.information_request_reads enable row level security;
create policy buildings_read on public.course_buildings for select to authenticated using (true);
create policy model_revisions_read on public.building_model_revisions for select to authenticated using (true);
create policy requests_read on public.information_requests for select to authenticated using (
  public.can_edit_workspace(sender_team_id) or public.can_edit_workspace(receiver_team_id)
);
create policy request_events_read on public.information_request_events for select to authenticated using (
  exists (select 1 from public.information_requests r where r.id = request_id)
);
create policy request_reads_read on public.information_request_reads for select to authenticated using (user_id = auth.uid());
revoke all on public.course_buildings, public.building_model_revisions, public.information_requests,
  public.information_request_events, public.information_request_reads from public, anon, authenticated;
grant select on public.course_buildings, public.building_model_revisions, public.information_requests,
  public.information_request_events, public.information_request_reads to authenticated;

create function public.save_course_building(p_code text, p_name text)
returns public.course_buildings language plpgsql security definer set search_path = '' as $$
declare saved public.course_buildings;
begin
  if not exists (select 1 from public.facilitators where user_id = auth.uid()) then
    raise exception 'Only facilitators can maintain buildings.' using errcode = '42501';
  end if;
  if p_code is null or p_code !~ '^[A-Z0-9-]{1,32}$' or p_name is null or length(btrim(p_name)) not between 1 and 200 then
    raise exception 'A canonical building code and name are required.' using errcode = '22023';
  end if;
  insert into public.course_buildings values (p_code,btrim(p_name))
    on conflict (code) do update set name = excluded.name returning * into saved;
  return saved;
end;
$$;
create function public.add_building_model_revision(p_building_code text, p_label text, p_url text)
returns public.building_model_revisions language plpgsql security definer set search_path = '' as $$
declare saved public.building_model_revisions;
begin
  if not exists (select 1 from public.facilitators where user_id = auth.uid()) then
    raise exception 'Only facilitators can add IFC revisions.' using errcode = '42501';
  end if;
  if p_label is null or length(btrim(p_label)) not between 1 and 200 or p_url is null or length(p_url)>4000
    or p_url !~ '^https://[^/?#[:space:]@]+/[^?#[:space:]]+$' then
    raise exception 'An identified IFC revision label and HTTPS source link are required.' using errcode = '22023';
  end if;
  insert into public.building_model_revisions(building_code,label,url,created_by)
    values (p_building_code,btrim(p_label),p_url,auth.uid()) returning * into saved;
  return saved;
end;
$$;

create function public.check_information_result(p_result jsonb, p_team text)
returns void language plpgsql set search_path = '' as $$
declare field text;
begin
  if jsonb_typeof(p_result) is distinct from 'object' or p_result->>'providerTeamId' is distinct from p_team
    or p_result->'readyForReview' is distinct from 'true'::jsonb
    or coalesce(p_result->>'url','') !~* '^https://(github[.]com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/blob/|raw[.]githubusercontent[.]com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/)[A-Fa-f0-9]{40}/[^?#[:space:]]+[.]json$' then
    raise exception 'Use a ready shared JSON result with a full commit-specific GitHub link and matching providing team.' using errcode = '22023';
  end if;
  foreach field in array array['id','nodeId','title','model','codeRevision','settings','description','createdAt'] loop
    if jsonb_typeof(p_result->field) is distinct from 'string' or length(btrim(p_result->>field)) not between 1 and 4000 then
      raise exception 'Invalid identified result field: %', field using errcode = '22023';
    end if;
  end loop;
end;
$$;

alter function public.save_focus_canvas(text,bigint,jsonb) rename to save_focus_canvas_base;
revoke all on function public.save_focus_canvas_base(text,bigint,jsonb) from public, anon, authenticated;
create function public.save_focus_canvas(p_focus_id text, p_expected_revision bigint, p_payload jsonb)
returns public.focus_canvases language plpgsql security definer set search_path = '' as $$
declare
  saved public.focus_canvases;
  drafts jsonb := coalesce(p_payload->'records'->'requestDrafts','[]'::jsonb);
  draft jsonb; wire jsonb; source_node jsonb; target_node jsonb; body jsonb;
  model public.building_model_revisions; baseline public.building_model_revisions;
  old_request public.information_requests; request_id uuid;
begin
  if jsonb_typeof(drafts) is distinct from 'array' or jsonb_array_length(drafts) > 100 then
    raise exception 'At most 100 staged requests are allowed.' using errcode = '22023';
  end if;
  saved := public.save_focus_canvas_base(p_focus_id,p_expected_revision,
    jsonb_set(p_payload,'{records,requestDrafts}','[]'::jsonb));
  for draft in select value from jsonb_array_elements(drafts) loop
    if jsonb_typeof(draft) is distinct from 'object' or coalesce(draft->>'id','') !~ '^[A-Fa-f0-9-]{36}$'
      or jsonb_typeof(draft->'title') is distinct from 'string' or length(btrim(draft->>'title')) not between 1 and 4000
      or jsonb_typeof(draft->'instruction') is distinct from 'string' or length(btrim(draft->>'instruction')) not between 1 and 4000 then
      raise exception 'An identified request, title and instruction are required.' using errcode = '22023';
    end if;
    request_id := (draft->>'id')::uuid;
    if not public.can_edit_workspace(draft->>'senderTeamId') then
      raise exception 'Only the sending team or facilitator may deliver requests.' using errcode = '42501';
    end if;
    select value into wire from jsonb_array_elements(p_payload->'records'->'toolbenchWires')
      where value->>'id' = draft->>'wireId' and value->>'kind' = 'data';
    select value into source_node from jsonb_array_elements(p_payload->'records'->'toolbenchNodes')
      where value->>'id' = wire->>'from';
    select value into target_node from jsonb_array_elements(p_payload->'records'->'toolbenchNodes')
      where value->>'id' = wire->>'to';
    if wire is null or source_node is null or target_node is null
      or source_node->>'owner' is distinct from draft->>'senderTeamId'
      or target_node->>'owner' is distinct from draft->>'receiverTeamId'
      or target_node->>'id' is distinct from draft->'function'->>'id'
      or wire->>'toPort' is distinct from draft->'function'->>'inputPortId'
      or draft->'inputResult'->>'nodeId' is distinct from source_node->>'id'
      or not (target_node->>'kind' in ('suggestion','activity','provider') or coalesce(target_node->>'functionId','') <> '')
      or not exists (select 1 from jsonb_array_elements(source_node->'outputs') p where p->>'id'=wire->>'fromPort')
      or not exists (select 1 from jsonb_array_elements(target_node->'inputs') p where p->>'id'=wire->>'toPort')
      or not exists (select 1 from jsonb_array_elements(source_node->'sharedResults') r where r=draft->'inputResult') then
      raise exception 'Staged request does not match its subject connection, teams, function or shared input.' using errcode = '22023';
    end if;
    perform public.check_information_result(draft->'inputResult',draft->>'senderTeamId');
    select * into model from public.building_model_revisions
      where id=(draft->'requestedModel'->>'revisionId')::uuid and building_code=draft->'requestedModel'->>'buildingCode';
    if not found then raise exception 'Choose a registered building and IFC revision.' using errcode='22023'; end if;
    body := draft || jsonb_build_object('requestedModel',jsonb_build_object(
      'buildingCode',model.building_code,'revisionId',model.id,'label',model.label,'url',model.url),
      'function',jsonb_build_object('id',target_node->>'id','title',target_node->>'title',
        'inputPortId',wire->>'toPort','implementationUrl',coalesce(target_node->>'implementationUrl',''),
        'analysisLink',coalesce(target_node->'analysisLink','null'::jsonb)));
    if draft->'baselineModel' is distinct from 'null'::jsonb then
      select * into baseline from public.building_model_revisions
        where id=(draft->'baselineModel'->>'revisionId')::uuid and building_code=draft->'baselineModel'->>'buildingCode';
      if not found then raise exception 'Choose a registered baseline building and IFC revision.' using errcode='22023'; end if;
      body := body || jsonb_build_object('baselineModel',jsonb_build_object(
        'buildingCode',baseline.building_code,'revisionId',baseline.id,'label',baseline.label,'url',baseline.url));
    end if;
    select * into old_request from public.information_requests where id=request_id;
    if found then
      if old_request.focus_id is distinct from p_focus_id or old_request.request_body is distinct from body then
        raise exception 'Request ID already belongs to another immutable request.' using errcode='22023';
      end if;
      continue;
    end if;
    insert into public.information_requests values (request_id,p_focus_id,draft->>'senderTeamId',
      draft->>'receiverTeamId',body,'Requested','',null,1,auth.uid(),now(),auth.uid(),now());
    insert into public.information_request_events values (request_id,1,'Requested','',null,false,auth.uid(),now());
  end loop;
  return saved;
end;
$$;

create function public.respond_information_request(p_id uuid,p_expected_revision bigint,p_status text,
  p_note text,p_result jsonb,p_context_confirmed boolean)
returns public.information_requests language plpgsql security definer set search_path = '' as $$
declare saved public.information_requests; candidate jsonb;
begin
  select * into saved from public.information_requests where id=p_id for update;
  if not found then raise exception 'Request not found.' using errcode='22023'; end if;
  if not ((p_status in ('In progress','Blocked','Result returned') and public.can_edit_workspace(saved.receiver_team_id))
    or (p_status='Cancelled' and public.can_edit_workspace(saved.sender_team_id))) then
    raise exception 'Only the receiving team/facilitator can respond; only the sending team/facilitator can cancel.' using errcode='42501';
  end if;
  if p_expected_revision is distinct from saved.revision then
    raise exception 'REQUEST_CONFLICT: refresh this request before responding.' using errcode='40001';
  end if;
  if saved.status in ('Result returned','Cancelled') then
    raise exception 'This request is already closed. Send a new request for another exchange.' using errcode='22023';
  end if;
  if p_note is null or length(p_note)>4000 or (p_status='Blocked' and length(btrim(p_note))=0) then
    raise exception 'Explain the blocker (maximum 4,000 characters).' using errcode='22023';
  end if;
  if p_status='Result returned' then
    if p_context_confirmed is distinct from true then
      raise exception 'Confirm the returned result matches the requested building/revisions or explain the difference.' using errcode='22023';
    end if;
    perform public.check_information_result(p_result,saved.receiver_team_id);
    select r into candidate from (
      select payload from public.workspaces where team_id=saved.receiver_team_id
      union all select payload from public.focus_canvases
    ) documents cross join lateral jsonb_array_elements(payload->'records'->'toolbenchNodes') n
      cross join lateral jsonb_array_elements(coalesce(n->'sharedResults','[]'::jsonb)) r
      where r=p_result limit 1;
    if candidate is null then
      raise exception 'Return an existing saved shared JSON result from the receiving team. Save its diagram first.' using errcode='22023';
    end if;
  elsif p_result is not null then
    raise exception 'Only a returned-result response may include a result.' using errcode='22023';
  end if;
  update public.information_requests set status=p_status,note=btrim(p_note),returned_result=p_result,
    revision=revision+1,updated_by=auth.uid(),updated_at=now() where id=p_id returning * into saved;
  insert into public.information_request_events values (p_id,saved.revision,p_status,saved.note,p_result,
    p_status='Result returned',auth.uid(),now());
  return saved;
end;
$$;
create function public.mark_information_request_read(p_id uuid,p_revision bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare request public.information_requests;
begin
  select * into request from public.information_requests where id=p_id;
  if not found or not (public.can_edit_workspace(request.sender_team_id) or public.can_edit_workspace(request.receiver_team_id)) then
    raise exception 'You cannot read this request.' using errcode='42501';
  end if;
  if p_revision is null or p_revision<1 or p_revision>request.revision then
    raise exception 'Invalid read revision.' using errcode='22023';
  end if;
  insert into public.information_request_reads values (p_id,auth.uid(),p_revision)
    on conflict (request_id,user_id) do update set read_revision=greatest(information_request_reads.read_revision,excluded.read_revision);
end;
$$;
revoke all on function public.check_information_result(jsonb,text) from public, anon, authenticated;
revoke all on function public.save_course_building(text,text),public.add_building_model_revision(text,text,text),
  public.save_focus_canvas(text,bigint,jsonb),public.respond_information_request(uuid,bigint,text,text,jsonb,boolean),
  public.mark_information_request_read(uuid,bigint) from public, anon;
grant execute on function public.save_course_building(text,text),public.add_building_model_revision(text,text,text),
  public.save_focus_canvas(text,bigint,jsonb),public.respond_information_request(uuid,bigint,text,text,jsonb,boolean),
  public.mark_information_request_read(uuid,bigint) to authenticated;

-- Foreign keys deliberately reject removal when participant data references a team.
delete from public.teams where id = 'ARC-04';
delete from public.teams where id = 'STR-27';

commit;

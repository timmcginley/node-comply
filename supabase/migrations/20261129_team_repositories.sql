begin;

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

commit;

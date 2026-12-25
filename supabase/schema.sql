-- Supabase SQL Editor, database owner only. Read README.md before cutover.
-- Both a new installation and the original, single-row schema are supported.
begin;
set local lock_timeout = '10s';

create schema if not exists menu_private;
revoke all on schema menu_private from public, anon, authenticated, service_role;

create table if not exists public.menu_app_state (
  id text primary key,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
lock table public.menu_app_state in access exclusive mode;
alter table public.menu_app_state
  add column if not exists revision bigint not null default 0
  check (revision between 0 and 9007199254740991);

-- Immutable on rerun. Snapshot the old JSON, including any legacy _sync field,
-- before inserting a placeholder or enabling access for the two members.
create table if not exists menu_private.pre_auth_backup (
  household_id text primary key,
  state jsonb not null,
  revision bigint not null,
  updated_at timestamptz not null,
  saved_at timestamptz not null default clock_timestamp()
);
alter table menu_private.pre_auth_backup enable row level security;
revoke all on menu_private.pre_auth_backup from public, anon, authenticated, service_role;
insert into menu_private.pre_auth_backup (household_id, state, revision, updated_at)
  select id, state, revision, updated_at from public.menu_app_state
  where id = 'default'
  on conflict (household_id) do nothing;

insert into public.menu_app_state (id) values ('default') on conflict (id) do nothing;

create table if not exists public.menu_household_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  household_id text not null references public.menu_app_state(id),
  slot smallint not null check (slot in (1, 2)),
  unique (household_id, slot)
);
alter table public.menu_household_members enable row level security;
alter table public.menu_app_state enable row level security;

-- Known legacy policy names. Any other policy still aborts the migration.
drop policy if exists menu_app_state_anon_all on public.menu_app_state;
drop policy if exists "Allow public access to menu_app_state" on public.menu_app_state;
drop policy if exists menu_read_own_membership on public.menu_household_members;
drop policy if exists menu_read_own_household on public.menu_app_state;

-- Avoid silently combining our policies with unrelated permissive policies.
do $$
begin
  if exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'public' and tablename in ('menu_app_state', 'menu_household_members')
  ) then
    raise exception 'Unexpected menu policy. Inspect policies before migrating.';
  end if;
end $$;

revoke all on public.menu_app_state, public.menu_household_members from public, anon, authenticated;
grant select on public.menu_app_state, public.menu_household_members to authenticated;
create policy menu_read_own_membership on public.menu_household_members
  for select to authenticated using (user_id = (select auth.uid()));
create policy menu_read_own_household on public.menu_app_state
  for select to authenticated using (
    id = (select household_id from public.menu_household_members where user_id = (select auth.uid()))
  );

-- Receipts contain no menus. A lost response can be retried after another
-- member has already made a subsequent edit. Conflicts never consume IDs.
create table if not exists menu_private.applied_operations (
  household_id text not null references public.menu_app_state(id),
  user_id uuid not null,
  operation_id uuid not null,
  primary key (household_id, user_id, operation_id)
);
alter table menu_private.applied_operations enable row level security;
revoke all on menu_private.applied_operations from public, anon, authenticated, service_role;

-- Keep the privileged implementation OUT of the schemas exposed by PostgREST.
create or replace function menu_private.write_state(
  p_household_id text, p_expected_revision bigint, p_operation_id uuid, p_state jsonb,
  p_ingredient_id text, p_checked boolean
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  member_id uuid := auth.uid();
  current_state jsonb;
  current_revision bigint;
  items jsonb;
  result text;
begin
  -- Authorize against the live membership, not caller-supplied claims about
  -- the home. Lock the membership so a revocation cannot race this write.
  perform 1 from public.menu_household_members
    where household_id = p_household_id and user_id = member_id for share;
  if not found then
    raise exception 'Household access denied' using errcode = '42501';
  end if;

  if p_expected_revision is null or p_expected_revision < 0 or p_operation_id is null then
    raise exception 'Invalid operation' using errcode = '22023';
  end if;

  select state, revision into strict current_state, current_revision
    from public.menu_app_state where id = p_household_id for update;

  if exists (
    select 1 from menu_private.applied_operations
    where household_id = p_household_id and user_id = member_id and operation_id = p_operation_id
  ) then
    result := 'duplicate';
  elsif current_revision <> p_expected_revision then
    result := 'conflict';
  else
    -- Change just the requested flag in the locked document. The client
    -- supplies an absolute boolean, never a toggle or a stale shopping list.
    if p_ingredient_id is not null or p_checked is not null then
      if p_state is not null or p_checked is null or p_ingredient_id is null
         or p_ingredient_id !~ '^[a-z0-9][a-z0-9-]{0,79}$' then
        raise exception 'Invalid shopping action' using errcode = '22023';
      end if;
      items := coalesce(current_state -> 'checkedShopping', '[]'::jsonb);
      if jsonb_typeof(items) <> 'array' then
        raise exception 'Invalid shopping list' using errcode = '22023';
      end if;
      if p_checked and not (items ? p_ingredient_id) then
        items := items || jsonb_build_array(p_ingredient_id);
      elsif not p_checked then
        items := items - p_ingredient_id;
      end if;
      p_state := jsonb_set(current_state, '{checkedShopping}', items);
    end if;

    -- Reject empty or structurally incomplete snapshots at the write boundary.
    -- The client additionally validates the full recipe and ingredient catalogue.
    if jsonb_typeof(p_state) is distinct from 'object'
       or not (p_state ? 'week')
       or jsonb_typeof(p_state->'week') not in ('object', 'null')
       or (p_state->'week' <> 'null'::jsonb and
           jsonb_typeof(p_state->'week'->'days') is distinct from 'array')
       or jsonb_typeof(p_state->'leftovers') is distinct from 'array'
       or jsonb_typeof(p_state->'checkedShopping') is distinct from 'array' then
      raise exception 'Invalid menu snapshot' using errcode = '22023';
    end if;

    update public.menu_app_state
       set state = p_state, revision = current_revision + 1, updated_at = clock_timestamp()
       where id = p_household_id
       returning state, revision into strict current_state, current_revision;
    insert into menu_private.applied_operations (household_id, user_id, operation_id)
      values (p_household_id, member_id, p_operation_id);
    result := 'applied';
  end if;

  return jsonb_build_object('status', result, 'revision', current_revision, 'state', current_state);
end $$;

create or replace function public.menu_save(
  p_household_id text, p_expected_revision bigint, p_operation_id uuid, p_state jsonb
) returns jsonb
language sql volatile security invoker set search_path = ''
as $$
  select menu_private.write_state(p_household_id, p_expected_revision, p_operation_id, p_state, null, null)
$$;

create or replace function public.menu_check_item(
  p_household_id text, p_expected_revision bigint, p_operation_id uuid,
  p_ingredient_id text, p_checked boolean
) returns jsonb
language sql volatile security invoker set search_path = ''
as $$
  select menu_private.write_state(p_household_id, p_expected_revision, p_operation_id, null, p_ingredient_id, p_checked)
$$;

revoke all on function public.menu_save(text, bigint, uuid, jsonb),
  public.menu_check_item(text, bigint, uuid, text, boolean),
  menu_private.write_state(text, bigint, uuid, jsonb, text, boolean)
  from public, anon, authenticated, service_role;
grant usage on schema menu_private to authenticated;
grant execute on function public.menu_save(text, bigint, uuid, jsonb),
  public.menu_check_item(text, bigint, uuid, text, boolean),
  menu_private.write_state(text, bigint, uuid, jsonb, text, boolean) to authenticated;

do $$
begin
  if exists (select 1 from pg_catalog.pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'menu_app_state'
    ) then
      alter publication supabase_realtime add table public.menu_app_state;
  end if;
end $$;
notify pgrst, 'reload schema';
commit;

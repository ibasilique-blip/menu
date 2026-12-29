-- Supabase SQL Editor, database owner only. Read README.md before cutover.
-- Both a new installation and the original, single-row schema are supported.
begin;
set local lock_timeout = '10s';
-- Fail rather than inspecting only the rows visible through a policy.
set local row_security = off;

create schema if not exists menu_private;
revoke all on schema menu_private from public, anon, authenticated, service_role;

create table if not exists public.menu_app_state (
  id text primary key,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
lock table public.menu_app_state in access exclusive mode;
do $$
begin
  if exists (select 1 from public.menu_app_state where id is distinct from 'default') then
    raise exception 'Unexpected source household. Expected only default.';
  end if;
end $$;
alter table public.menu_app_state
  add column if not exists revision bigint not null default 0
  check (revision between 0 and 9007199254740991);

-- Capture the original JSON (including _sync) exactly once. An empty backup
-- on a fresh install must stay empty even after the first edits and reruns.
do $$
begin
  if to_regclass('menu_private.pre_auth_backup') is null then
    create table menu_private.pre_auth_backup (
      household_id text primary key,
      state jsonb not null,
      revision bigint not null,
      updated_at timestamptz not null,
      saved_at timestamptz not null default clock_timestamp()
    );
    insert into menu_private.pre_auth_backup (household_id, state, revision, updated_at)
      select id, state, revision, updated_at from public.menu_app_state;
  end if;
end $$;
alter table menu_private.pre_auth_backup enable row level security;
revoke all on menu_private.pre_auth_backup from public, anon, authenticated, service_role;

insert into public.menu_app_state (id) values ('default') on conflict (id) do nothing;

-- Only the owner migrates this production schema. The app gets no table grants.
alter table public.menu_app_state enable row level security;
drop policy if exists menu_app_state_anon_all on public.menu_app_state;
drop policy if exists "Allow public access to menu_app_state" on public.menu_app_state;
do $$
begin
  if exists (select 1 from pg_catalog.pg_policies
      where schemaname = 'public' and tablename = 'menu_app_state') then
    raise exception 'Unexpected menu policy. Review before migrating.';
  end if;
  -- Do not publish personal data or the pre-migration image over CDC.
  if exists (select 1 from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'menu_app_state') then
    alter publication supabase_realtime drop table public.menu_app_state;
  end if;
end $$;
revoke all on public.menu_app_state from public, anon, authenticated;

create table if not exists menu_private.homes (
  household_id text primary key references public.menu_app_state(id),
  topic uuid not null default gen_random_uuid()
);
insert into menu_private.homes(household_id) select id from public.menu_app_state
  on conflict (household_id) do nothing;

-- A profile is the stable (home, slot) pair. One device may represent exactly
-- one profile. A profile may be used from several independently revocable devices.
create table if not exists menu_private.devices (
  id uuid primary key default gen_random_uuid(),
  token_hash bytea unique not null check(octet_length(token_hash) = 32),
  household_id text not null references menu_private.homes(household_id),
  slot smallint not null check(slot in (1,2)),
  name text not null check(length(name) between 1 and 48),
  created_at timestamptz not null default clock_timestamp(),
  revoked_at timestamptz
);
create table if not exists menu_private.codes (
  code_hash bytea primary key check(octet_length(code_hash) = 32),
  household_id text not null references menu_private.homes(household_id),
  slot smallint not null check(slot in (1,2)),
  kind text not null check(kind in ('bootstrap','invite','backup')),
  issuer uuid references menu_private.devices(id),
  expires_at timestamptz not null,
  check (issuer is not null or kind = 'bootstrap')
);
create unique index if not exists menu_one_recovery_per_slot
  on menu_private.codes (household_id, slot) where kind = 'backup';
create unique index if not exists menu_one_invite_per_device
  on menu_private.codes (issuer) where kind = 'invite';
create table if not exists menu_private.applied_operations (
  household_id text not null references menu_private.homes(household_id),
  slot smallint not null check(slot in (1,2)),
  operation_id uuid not null,
  primary key(household_id,slot,operation_id)
);
alter table menu_private.homes enable row level security;
alter table menu_private.devices enable row level security;
alter table menu_private.codes enable row level security;
alter table menu_private.applied_operations enable row level security;
revoke all on all tables in schema menu_private from public, anon, authenticated, service_role;

-- Broadcast invalidations only. The client must authenticate for every read.
create or replace function menu_private.ping(p_home text)
returns void language plpgsql security invoker set search_path = '' as $$
declare channel text;
begin
  select 'menu-' || h.topic::text into strict channel from menu_private.homes h where h.household_id=p_home;
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
    perform realtime.send('{}'::jsonb, 'refresh', channel, false);
  end if;
exception when others then
  -- A Realtime outage must not roll back a purchase. Clients poll as well.
  return;
end $$;
revoke all on function menu_private.ping(text) from public, anon, authenticated, service_role;

-- Single authenticated boundary. No caller-supplied household, profile identity
-- or time. Invites can only point at a slot in the issuing device's own home.
create or replace function menu_private.dispatch(p_device text, p_action text, p_data jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  device menu_private.devices%rowtype;
  ticket menu_private.codes%rowtype;
  device_hash bytea;
  new_hash bytea;
  person smallint;
  target_id uuid;
  deadline timestamptz;
  p_expected_revision bigint;
  p_operation_id uuid;
  p_ingredient_id text;
  p_checked boolean;
  p_state jsonb;
  current_state jsonb;
  current_revision bigint;
  items jsonb;
  result text;
begin
  if p_device is null or p_device !~ '^[0-9a-f]{64}$' then
    raise exception 'Access denied' using errcode='42501';
  end if;
  device_hash := sha256(convert_to(p_device,'UTF8'));
  select * into device from menu_private.devices d where d.token_hash=device_hash for share;
  if not found and p_action = 'connect' then
    if coalesce(p_data->>'code','') !~ '^[0-9a-f]{48}$' then
      raise exception 'Access denied' using errcode='42501';
    end if;
    -- A single DELETE RETURNING serializes simultaneous attempts. Any exception
    -- including an invalid name rolls the entire redemption back.
    delete from menu_private.codes c
      where c.code_hash=sha256(convert_to(p_data->>'code','UTF8'))
        and c.expires_at > clock_timestamp()
      returning * into ticket;
    if not found then raise exception 'Access denied' using errcode='42501'; end if;
    if ticket.kind='invite' then
      perform 1 from menu_private.devices d where d.id=ticket.issuer and d.revoked_at is null
        and d.household_id=ticket.household_id for share;
      if not found then raise exception 'Access denied' using errcode='42501'; end if;
    end if;
    insert into menu_private.devices(token_hash, household_id, slot, name)
      values(device_hash, ticket.household_id, ticket.slot, left(trim(p_data->>'name'),48))
      returning * into device;
    perform menu_private.ping(device.household_id);
  end if;
  if device.id is null or device.revoked_at is not null then
    raise exception 'Access denied' using errcode='42501';
  end if;

  if p_action in ('connect','session') then
    return jsonb_build_object('id',device.id,'slot',device.slot,'household',device.household_id,
      'name',device.name,'topic',(select h.topic from menu_private.homes h where h.household_id=device.household_id),
      'recovery',exists(select 1 from menu_private.codes c where c.household_id=device.household_id
        and c.slot=device.slot and c.kind='backup' and c.expires_at > clock_timestamp()));
  elsif p_action='devices' then
    return jsonb_build_object('devices',(select jsonb_agg(jsonb_build_object('id',d.id,
      'slot',d.slot,'name',d.name,'created',d.created_at) order by d.created_at)
      from menu_private.devices d where d.household_id=device.household_id and d.revoked_at is null));
  elsif p_action in ('revoke','logout') then
    target_id := case when p_action='logout' then device.id else (p_data->>'id')::uuid end;
    -- Serialize disconnects, including simultaneous logout on both phones.
    perform 1 from menu_private.homes h where h.household_id=device.household_id for update;
    if target_id=device.id and p_action='revoke' then
      raise exception 'Use logout for this device' using errcode='22023';
    end if;
    if target_id=device.id and not exists (
      select 1 from menu_private.devices d where d.household_id=device.household_id
        and d.id<>device.id and d.revoked_at is null
    ) and not exists (
      select 1 from menu_private.codes c where c.household_id=device.household_id
        and c.slot=device.slot and c.kind='backup' and c.expires_at>clock_timestamp()
    ) then
      raise exception 'Last device needs recovery' using errcode='22023';
    end if;
    update menu_private.devices d set revoked_at=clock_timestamp()
      where d.id=target_id and d.household_id=device.household_id and d.revoked_at is null;
    if not found then raise exception 'Device not found' using errcode='22023'; end if;
    delete from menu_private.codes c where c.issuer=target_id and (c.kind='invite' or (p_action='revoke' and c.kind='backup'));
    perform menu_private.ping(device.household_id);
    return jsonb_build_object('ok',true);
  elsif p_action='cancel' then
    delete from menu_private.codes c where c.issuer=device.id and c.kind='invite';
    return jsonb_build_object('ok',true);
  elsif p_action in ('backup','invite') then
    if coalesce(p_data->>'hash','') !~ '^[0-9a-f]{64}$' then
      raise exception 'Invalid digest' using errcode='22023';
    end if;
    new_hash := decode(p_data->>'hash','hex');
    perform 1 from menu_private.homes h where h.household_id=device.household_id for update;
    if p_action='invite' then
      person := (p_data->>'slot')::smallint;
      if person is null or person not in (1,2) then raise exception 'Invalid slot' using errcode='22023'; end if;
      delete from menu_private.codes c where c.kind='invite' and c.issuer=device.id;
      deadline := clock_timestamp()+interval '5 minutes';
    else
      person := device.slot;
      delete from menu_private.codes c where c.kind='backup'
        and c.household_id=device.household_id and c.slot=person;
      deadline := 'infinity'::timestamptz;
    end if;
    insert into menu_private.codes(code_hash,household_id,slot,kind,issuer,expires_at)
      values(new_hash,device.household_id,person,p_action,device.id,deadline);
    return jsonb_build_object('ok',true,'expires',deadline);
  elsif p_action='read' then
    return (select jsonb_build_object('revision',s.revision,'state',s.state)
      from public.menu_app_state s where s.id=device.household_id);
  elsif p_action in ('save','check') then
    p_expected_revision := (p_data->>'revision')::bigint;
    p_operation_id := (p_data->>'operation')::uuid;
    if p_action='check' then
      p_ingredient_id := p_data->>'ingredient';
      if p_ingredient_id is null or jsonb_typeof(p_data->'checked') is distinct from 'boolean' then
        raise exception 'Invalid shopping action' using errcode='22023';
      end if;
      p_checked := (p_data->>'checked')::boolean;
    else
      p_state := p_data->'state';
    end if;
  else
    raise exception 'Unsupported operation' using errcode='22023';
  end if;

  if p_expected_revision is null or p_expected_revision < 0 or p_operation_id is null then
    raise exception 'Invalid operation' using errcode = '22023';
  end if;

  select state, revision into strict current_state, current_revision
    from public.menu_app_state where id = device.household_id for update;

  if exists (
    select 1 from menu_private.applied_operations
    where household_id = device.household_id and slot = device.slot and operation_id = p_operation_id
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
       where id = device.household_id
       returning state, revision into strict current_state, current_revision;
    insert into menu_private.applied_operations (household_id, slot, operation_id)
      values (device.household_id, device.slot, p_operation_id);
    perform menu_private.ping(device.household_id);
    result := 'applied';
  end if;

  return jsonb_build_object('status', result, 'revision', current_revision, 'state', current_state);
end $$;

create or replace function public.menu_device(p_device text, p_action text, p_data jsonb default '{}'::jsonb)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select menu_private.dispatch(p_device, p_action, p_data)
$$;

revoke all on function public.menu_device(text,text,jsonb), menu_private.dispatch(text,text,jsonb)
  from public, anon, authenticated, service_role;
grant usage on schema menu_private to anon;
grant execute on function public.menu_device(text,text,jsonb), menu_private.dispatch(text,text,jsonb) to anon;

-- REVOKE on the named roles cannot remove permissions inherited from another
-- role. Also check individual columns, which can be readable without table SELECT.
do $$
declare
  client name;
  exposed regclass;
  privileges text := 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER';
begin
  if current_setting('server_version_num')::int >= 170000 then
    privileges := privileges || ',MAINTAIN';
  end if;
  foreach client in array array['anon','authenticated']::name[] loop
    select c.oid into exposed from pg_catalog.pg_class c
      where c.relkind in ('r','p','v','m','f')
        and (c.relnamespace = 'menu_private'::regnamespace or c.oid = 'public.menu_app_state'::regclass)
        and (has_table_privilege(client, c.oid, privileges)
          or has_any_column_privilege(client, c.oid, 'SELECT,INSERT,UPDATE,REFERENCES'))
      limit 1;
    if found then
      raise exception 'Direct data access remains for % on %', client, exposed;
    end if;
  end loop;
end $$;

-- Atomically provision the first phone and verify that the source row is
-- byte-for-byte equivalent as JSONB before the initial access switch commits.
-- This setting contains the digest only. Never put a live secret in SQL.
do $$
declare boot text := current_setting('menu.bootstrap_hash',true);
begin
  if not exists (select 1 from menu_private.devices where household_id='default')
    and not exists (select 1 from menu_private.codes where household_id='default'
         and kind='bootstrap' and expires_at > clock_timestamp()) then
    if boot is null or boot !~ '^[0-9a-f]{64}$' then
      raise exception 'Missing first-device digest. Read supabase/README.md before cutover.';
    end if;
    if exists (
      select 1 from public.menu_app_state s join menu_private.pre_auth_backup b on b.household_id=s.id
      where s.id='default' and (s.state<>b.state or s.updated_at<>b.updated_at or s.revision<>b.revision)
    ) then raise exception 'Source and protected backup differ'; end if;
    insert into menu_private.codes(code_hash, household_id, slot, kind, expires_at)
      values (decode(boot,'hex'),'default',1,'bootstrap',clock_timestamp()+interval '48 hours');
  end if;
end $$;
notify pgrst, 'reload schema';
commit;

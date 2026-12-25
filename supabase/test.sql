-- Only after test-bootstrap.sql and schema.sql, in an isolated PostgreSQL database.
-- Test data and all changes are rolled back. No external auth or service keys.
begin;
do $$
begin
  if current_database() <> 'menu_test' or
     obj_description('auth.users'::regclass, 'pg_class') is distinct from 'menu_test:synthetic-only' then
    raise exception 'Refusing to run outside the disposable test fixture';
  end if;
  if not exists (
    select 1 from public.menu_app_state s join menu_private.pre_auth_backup b on b.household_id = s.id
    where s.id = 'default' and s.state = b.state and s.revision = 0 and b.revision = 0
      and s.state = '{"week":null,"leftovers":[],"checkedShopping":[],"budgetCap":5000}'::jsonb
      and s.updated_at = b.updated_at and s.updated_at = '2026-12-01 00:00:00+00'::timestamptz
  ) then raise exception 'Migration did not preserve the original row'; end if;
  if exists (
    select 1 from pg_policies where schemaname = 'public'
      and tablename in ('menu_app_state', 'menu_household_members')
      and (cmd <> 'SELECT' or roles <> array['authenticated']::name[])
  ) then raise exception 'Unexpected policy after migration'; end if;
  if not exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'menu_app_state'
  ) then raise exception 'Missing subscription table'; end if;
end $$;

insert into auth.users values
  ('10000000-0000-4000-8000-000000000001'), ('10000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000003'), ('10000000-0000-4000-8000-000000000004');
insert into public.menu_app_state (id) values ('other');
insert into public.menu_household_members (user_id, household_id, slot) values
  ('10000000-0000-4000-8000-000000000001', 'default', 1),
  ('10000000-0000-4000-8000-000000000002', 'default', 2),
  ('10000000-0000-4000-8000-000000000003', 'other', 1);

do $$
begin
  begin
    insert into public.menu_household_members (user_id, household_id, slot)
      values ('10000000-0000-4000-8000-000000000004', 'default', 3);
    raise exception 'A third slot was accepted';
  exception when check_violation then null; end;
  begin
    insert into public.menu_household_members (user_id, household_id, slot)
      values ('10000000-0000-4000-8000-000000000001', 'other', 2);
    raise exception 'One user joined two homes';
  exception when unique_violation then null; end;
end $$;

set local role anon;
do $$
begin
  begin
    perform 1 from public.menu_app_state;
    raise exception 'Anonymous read was allowed';
  exception when insufficient_privilege then null; end;
  if has_table_privilege('public.menu_household_members', 'SELECT,INSERT,UPDATE,DELETE')
     or has_table_privilege('public.menu_app_state', 'INSERT,UPDATE,DELETE,TRUNCATE')
     or has_function_privilege('public.menu_save(text,bigint,uuid,jsonb)', 'execute')
     or has_function_privilege('public.menu_check_item(text,bigint,uuid,text,boolean)', 'execute')
     or has_schema_privilege('menu_private', 'USAGE') then
    raise exception 'Anonymous grants remain';
  end if;
end $$;

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';
do $$
begin
  if exists (select 1 from public.menu_household_members)
     or exists (select 1 from public.menu_app_state) then
    raise exception 'An unassigned user could read data';
  end if;
  begin
    perform public.menu_save('default', 0, gen_random_uuid(), '{}');
    raise exception 'An unassigned user was allowed to write';
  exception when insufficient_privilege then null; end;
end $$;

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
do $$
begin
  if (select count(*) from public.menu_app_state) <> 1
     or not exists (select 1 from public.menu_app_state where id = 'other') then
    raise exception 'Home isolation failed';
  end if;
  begin
    perform public.menu_check_item('default', 0, gen_random_uuid(), 'daikon', true);
    raise exception 'Foreign household update was allowed';
  exception when insufficient_privilege then null; end;
end $$;

-- Both devices start at revision 0. A checks daikon, B checks potato.
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
do $$
declare response jsonb;
begin
  if (select count(*) from public.menu_household_members) <> 1
     or not exists (select 1 from public.menu_household_members where user_id = auth.uid())
     or (select count(*) from public.menu_app_state) <> 1 then
    raise exception 'Unexpected membership visibility';
  end if;
  if has_table_privilege('public.menu_household_members', 'INSERT,UPDATE,DELETE,TRUNCATE')
     or has_table_privilege('public.menu_app_state', 'INSERT,UPDATE,DELETE,TRUNCATE')
     or has_table_privilege('menu_private.pre_auth_backup', 'SELECT,INSERT,UPDATE,DELETE')
     or has_table_privilege('menu_private.applied_operations', 'SELECT,INSERT,UPDATE,DELETE') then
    raise exception 'Client granted privileged table access';
  end if;
  begin
    delete from public.menu_app_state where id = 'default';
    raise exception 'Direct delete was allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.menu_save('default', 0, gen_random_uuid(), '{"week":{},"checkedShopping":[],"leftovers":[]}');
    raise exception 'Malformed snapshot accepted';
  exception when invalid_parameter_value then null; end;
  response := public.menu_check_item('default', 0, '20000000-0000-4000-8000-000000000001', 'daikon', true);
  if response->>'status' is distinct from 'applied' or response->>'revision' is distinct from '1'
     or response #> '{state,checkedShopping}' is distinct from '["daikon"]'::jsonb then
    raise exception 'First write failed';
  end if;
end $$;

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
do $$
declare
  response jsonb;
  op uuid := '20000000-0000-4000-8000-000000000002';
begin
  if not exists (select 1 from public.menu_app_state where id = 'default' and revision = 1) then
    raise exception 'Second household member cannot read the shared record';
  end if;
  response := public.menu_check_item('default', 0, op, 'potato', true);
  if response->>'status' is distinct from 'conflict' or response->>'revision' is distinct from '1'
     or response #> '{state,checkedShopping}' is distinct from '["daikon"]'::jsonb then
    raise exception 'Stale write not rejected';
  end if;
  response := public.menu_check_item('default', 1, op, 'potato', true);
  if response->>'status' is distinct from 'applied' or response->>'revision' is distinct from '2'
     or response #> '{state,checkedShopping}' is distinct from '["daikon","potato"]'::jsonb
     or response #>> '{state,budgetCap}' is distinct from '5000' then
    raise exception 'Rebased shopping write lost data';
  end if;
end $$;

-- A lost its original response. A retry must return B's newer state.
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
do $$
declare
  response jsonb;
  op uuid := gen_random_uuid();
  offer jsonb;
begin
  response := public.menu_check_item('default', 0, '20000000-0000-4000-8000-000000000001', 'daikon', true);
  if response->>'status' is distinct from 'duplicate' or response->>'revision' is distinct from '2'
     or response #> '{state,checkedShopping}' is distinct from '["daikon","potato"]'::jsonb then
    raise exception 'Replay returned an outdated state';
  end if;
  response := public.menu_check_item('default', 2, gen_random_uuid(), 'potato', false);
  if response #> '{state,checkedShopping}' is distinct from '["daikon"]'::jsonb then
    raise exception 'Uncheck changed unrelated data';
  end if;
  offer := (response->'state') || '{"budgetCap":4200}'::jsonb;
  response := public.menu_save('default', 1, op, offer);
  if response->>'status' is distinct from 'conflict' then raise exception 'Stale save accepted'; end if;
  response := public.menu_save('default', 3, op, offer);
  if response->>'status' is distinct from 'applied' then raise exception 'Save failed'; end if;
  response := public.menu_save('default', 3, op, offer);
  if response->>'status' is distinct from 'duplicate' or response->>'revision' is distinct from '4'
     or response->'state' is distinct from offer then raise exception 'Save replay failed'; end if;
end $$;

reset role;
do $$
begin
  if (select count(*) from menu_private.applied_operations) <> 4
     or (select state ->> 'budgetCap' from menu_private.pre_auth_backup
         where household_id = 'default') is distinct from '5000' then
    raise exception 'Receipt or backup integrity failed';
  end if;
end $$;
rollback;

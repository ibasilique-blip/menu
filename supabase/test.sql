-- Only after test-bootstrap.sql and schema.sql, in a disposable PostgreSQL database.
-- Deterministic credentials below belong exclusively to the rolled-back test fixture.
begin;
do $$
declare
  client name;
begin
  if current_database() <> 'menu_test' or
     obj_description('auth.users'::regclass, 'pg_class') is distinct from 'menu_test:synthetic-only' then
    raise exception 'Refusing to run outside the disposable test fixture';
  end if;
  if not exists (
    select 1 from public.menu_app_state s join menu_private.pre_auth_backup b on b.household_id = s.id
    where s.id = 'default' and s.state = b.state and s.revision = 0 and b.revision = 0
      and s.state = '{"week":null,"leftovers":[],"checkedShopping":[],"budgetCap":5000,"_sync":{"clientId":"old","revision":7}}'::jsonb
      and s.updated_at = b.updated_at and s.updated_at = '2026-12-01 00:00:00+00'::timestamptz
  ) then raise exception 'Migration did not preserve the original row'; end if;

  if exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where c.relkind = 'r' and (n.nspname = 'menu_private' or c.oid = 'public.menu_app_state'::regclass)
      and not c.relrowsecurity
  ) then raise exception 'A protected table is missing RLS'; end if;
  if exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'menu_app_state'
      and permissive = 'PERMISSIVE' and roles && array['anon','authenticated','public']::name[]
  ) then raise exception 'Unexpected permissive policy after migration'; end if;

  if exists (
    select 1 from pg_publication_tables where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'menu_app_state'
  ) then raise exception 'Raw household data is still published'; end if;

  foreach client in array array['anon','authenticated']::name[] loop
    if exists (
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind = 'r' and (n.nspname = 'menu_private' or c.oid = 'public.menu_app_state'::regclass)
        and (has_table_privilege(client, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
          or has_any_column_privilege(client, c.oid, 'SELECT,INSERT,UPDATE,REFERENCES'))
    ) then raise exception 'Direct table access left for %', client; end if;
  end loop;
end $$;

do $$
begin
  if (select count(*) from menu_private.codes where kind='bootstrap')<>1 then
    raise exception 'Exactly one bootstrap required after repeated migrations';
  end if;
end $$;

set local role anon;
do $$
declare
  phone text := repeat('1',64);
  stranger text := repeat('9',64);
  start_data jsonb := jsonb_build_object('code',repeat('a',48),'name','Phone A');
  first_login jsonb;
  response jsonb;
begin
  begin
    perform 1 from public.menu_app_state;
    raise exception 'Direct anonymous read allowed';
  exception when insufficient_privilege then null; end;
  begin
    delete from public.menu_app_state where id = 'default';
    raise exception 'Direct anonymous delete allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.menu_device(stranger,'read');
    raise exception 'Unknown device read the menu';
  exception when insufficient_privilege then null; end;
  begin
    perform public.menu_device(stranger,'check', jsonb_build_object(
      'revision',0,'operation',gen_random_uuid(),'ingredient','daikon','checked',true));
    raise exception 'Unknown device changed the menu';
  exception when insufficient_privilege then null; end;
  begin
    perform public.menu_device(stranger,'connect',jsonb_build_object('code',repeat('8',48),'name','Unknown'));
    raise exception 'Invalid bootstrap accepted';
  exception when insufficient_privilege then null; end;

  first_login := public.menu_device(phone,'connect',start_data);
  if first_login->>'slot' is distinct from '1' or first_login->>'household' is distinct from 'default'
     or (first_login->>'id')::uuid is null or nullif(first_login->>'topic','') is null then
    raise exception 'Bootstrap did not open profile 1';
  end if;
  begin
    perform public.menu_device(phone,'logout');
    raise exception 'Last phone signed out without recovery';
  exception when invalid_parameter_value then null; end;
  response := public.menu_device(phone,'connect',start_data);
  if response->>'id' is distinct from first_login->>'id'
     or public.menu_device(phone,'session')->>'id' is distinct from first_login->>'id' then
    raise exception 'Lost connect response did not recover the same device';
  end if;
  begin
    perform public.menu_device(stranger,'connect',start_data);
    raise exception 'Bootstrap replayed by a new device';
  exception when insufficient_privilege then null; end;
  begin
    perform public.menu_device(phone,'invite',jsonb_build_object(
      'slot',3,'hash',encode(sha256(convert_to(repeat('7',48),'UTF8')),'hex')));
    raise exception 'A third profile was allowed';
  exception when invalid_parameter_value or insufficient_privilege or check_violation then null; end;
  response := public.menu_device(phone,'invite',jsonb_build_object(
    'slot',2,'hash',encode(sha256(convert_to(repeat('e',48),'UTF8')),'hex')));
  if (response->>'expires')::timestamptz is null or (response->>'expires')::timestamptz
      not between clock_timestamp() + interval '4 minutes 55 seconds' and clock_timestamp() + interval '5 minutes' then
    raise exception 'Incorrect lifetime for invite';
  end if;
end $$;

-- Simulate an expired QR without sleeping.
reset role;
do $$
begin
  update menu_private.codes set expires_at = now() - interval '1 minute'
    where code_hash = sha256(convert_to(repeat('e',48),'UTF8'));
  if not found then raise exception 'QR digest missing'; end if;
end $$;

set local role anon;
do $$
declare
  a text := repeat('1',64);
  b text := repeat('2',64);
  stranger text := repeat('9',64);
  invite jsonb := jsonb_build_object('code',repeat('b',48),'name','Phone B');
  response jsonb;
begin
  begin
    perform public.menu_device(stranger,'connect',jsonb_build_object('code',repeat('e',48),'name','Late'));
    raise exception 'Expired QR accepted';
  exception when insufficient_privilege then null; end;
  perform public.menu_device(a,'invite',jsonb_build_object(
    'slot',2,'hash',encode(sha256(convert_to(repeat('f',48),'UTF8')),'hex')));
  perform public.menu_device(a,'cancel');
  begin
    perform public.menu_device(stranger,'connect',jsonb_build_object('code',repeat('f',48),'name','Cancelled'));
    raise exception 'Cancelled QR accepted';
  exception when insufficient_privilege then null; end;

  perform public.menu_device(a,'invite',jsonb_build_object(
    'slot',2,'hash',encode(sha256(convert_to(repeat('b',48),'UTF8')),'hex')));
  response := public.menu_device(b,'connect',invite);
  if response->>'slot' is distinct from '2' or response->>'household' is distinct from 'default'
     or response->>'topic' is distinct from public.menu_device(a,'session')->>'topic'
     or jsonb_array_length(public.menu_device(a,'devices')->'devices') is distinct from 2 then
    raise exception 'QR did not link a second profile to the same home';
  end if;
  begin
    perform public.menu_device(stranger,'connect',invite);
    raise exception 'QR replayed by a new device';
  exception when insufficient_privilege then null; end;
end $$;

-- Both devices saw revision 0. Keep both shopping marks and all unrelated fields.
do $$
declare
  a text := repeat('1',64);
  b text := repeat('2',64);
  mark_a jsonb := '{"revision":0,"operation":"20000000-0000-4000-8000-000000000001","ingredient":"daikon","checked":true}';
  mark_b jsonb := jsonb_build_object('revision',0,'operation',gen_random_uuid(),'ingredient','potato','checked',true);
  response jsonb;
  offer jsonb;
begin
  begin
    perform public.menu_device(a,'save',jsonb_build_object('revision',0,'operation',gen_random_uuid(),
      'state','{"week":{},"checkedShopping":[],"leftovers":[]}'::jsonb));
    raise exception 'Malformed snapshot accepted';
  exception when invalid_parameter_value then null; end;
  response := public.menu_device(a,'check',mark_a);
  if response->>'status' is distinct from 'applied' or response->>'revision' is distinct from '1'
     or response #> '{state,checkedShopping}' is distinct from '["daikon"]'::jsonb
     or public.menu_device(b,'read')->'state' is distinct from response->'state' then
    raise exception 'First shopping write not visible on the second phone';
  end if;
  response := public.menu_device(b,'check',mark_b);
  if response->>'status' is distinct from 'conflict' or response->>'revision' is distinct from '1'
     or response #> '{state,checkedShopping}' is distinct from '["daikon"]'::jsonb then
    raise exception 'Stale shopping write not rejected';
  end if;
  response := public.menu_device(b,'check',mark_b || '{"revision":1}'::jsonb);
  if response->>'status' is distinct from 'applied' or response->>'revision' is distinct from '2'
     or response #> '{state,checkedShopping}' is distinct from '["daikon","potato"]'::jsonb
     or response #>> '{state,budgetCap}' is distinct from '5000' then
    raise exception 'Rebased shopping write lost data';
  end if;
  response := public.menu_device(a,'check',mark_a);
  if response->>'status' is distinct from 'duplicate' or response->>'revision' is distinct from '2'
     or response #> '{state,checkedShopping}' is distinct from '["daikon","potato"]'::jsonb then
    raise exception 'Replay returned an outdated state';
  end if;
  response := public.menu_device(a,'check',jsonb_build_object(
    'revision',2,'operation',gen_random_uuid(),'ingredient','potato','checked',false));
  if response #> '{state,checkedShopping}' is distinct from '["daikon"]'::jsonb then
    raise exception 'Uncheck changed unrelated data';
  end if;
  offer := jsonb_build_object('revision',1,'operation',gen_random_uuid(),
    'state',(response->'state') || '{"budgetCap":4200}'::jsonb);
  if public.menu_device(a,'save',offer)->>'status' is distinct from 'conflict' then
    raise exception 'Stale save accepted';
  end if;
  offer := offer || '{"revision":3}'::jsonb;
  if public.menu_device(a,'save',offer)->>'status' is distinct from 'applied' then
    raise exception 'Valid save failed';
  end if;
  response := public.menu_device(a,'save',offer);
  if response->>'status' is distinct from 'duplicate' or response->>'revision' is distinct from '4'
     or response->'state' is distinct from offer->'state' then
    raise exception 'Save replay failed';
  end if;
end $$;

-- A new device for an existing profile can be revoked independently.
do $$
declare
  a text := repeat('1',64);
  b text := repeat('2',64);
  tablet text := repeat('3',64);
  response jsonb;
begin
  perform public.menu_device(b,'invite',jsonb_build_object(
    'slot',1,'hash',encode(sha256(convert_to(repeat('3',48),'UTF8')),'hex')));
  response := public.menu_device(tablet,'connect',jsonb_build_object('code',repeat('3',48),'name','Tablet'));
  if response->>'slot' is distinct from '1' or public.menu_device(a,'session')->>'slot' is distinct from '1' then
    raise exception 'Additional device replaced the original session';
  end if;
  perform public.menu_device(tablet,'invite',jsonb_build_object(
    'slot',1,'hash',encode(sha256(convert_to(repeat('4',48),'UTF8')),'hex')));
  perform public.menu_device(tablet,'backup',jsonb_build_object(
    'hash',encode(sha256(convert_to(repeat('7',48),'UTF8')),'hex')));
  perform public.menu_device(b,'revoke',jsonb_build_object('id',response->>'id'));
  begin
    perform public.menu_device(repeat('9',64),'connect',jsonb_build_object('code',repeat('7',48),'name','Too late'));
    raise exception 'Backup issued by a revoked device accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.menu_device(repeat('9',64),'connect',jsonb_build_object('code',repeat('4',48),'name','Too late'));
    raise exception 'Unused QR of a revoked device accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.menu_device(tablet,'read');
    raise exception 'Revoked device can still read';
  exception when insufficient_privilege then null; end;
  begin
    perform public.menu_device(tablet,'check',jsonb_build_object(
      'revision',4,'operation',gen_random_uuid(),'ingredient','potato','checked',true));
    raise exception 'Revoked device can still write';
  exception when insufficient_privilege then null; end;
end $$;

-- Simulate losing both sessions. Recovery keys belong to profiles, not browsers.
do $$
declare
  a text := repeat('1',64);
  b text := repeat('2',64);
  replacement_a text := repeat('4',64);
  replacement_b text := repeat('5',64);
  stranger text := repeat('9',64);
  snapshot jsonb;
  response jsonb;
  key_id text;
begin
  snapshot := public.menu_device(b,'read');
  perform public.menu_device(a,'backup',jsonb_build_object('hash',encode(sha256(convert_to(repeat('0',48),'UTF8')),'hex')));
  perform public.menu_device(a,'backup',jsonb_build_object('hash',encode(sha256(convert_to(repeat('c',48),'UTF8')),'hex')));
  perform public.menu_device(b,'backup',jsonb_build_object('hash',encode(sha256(convert_to(repeat('d',48),'UTF8')),'hex')));
  if public.menu_device(a,'session')->>'recovery' is distinct from 'true'
     or public.menu_device(b,'session')->>'recovery' is distinct from 'true' then
    raise exception 'Backup missing from one of the two profiles';
  end if;
  perform public.menu_device(a,'logout');
  perform public.menu_device(b,'logout');
  begin
    perform public.menu_device(a,'session');
    raise exception 'Logged-out token accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.menu_device(stranger,'connect',jsonb_build_object('code',repeat('0',48),'name','Stale'));
    raise exception 'A rotated recovery key was accepted';
  exception when insufficient_privilege then null; end;

  response := public.menu_device(replacement_a,'connect',jsonb_build_object('code',repeat('c',48),'name','New A'));
  if response->>'slot' is distinct from '1' or response->>'recovery' is distinct from 'false' then
    raise exception 'Wrong profile or unconsumed backup after A recovered';
  end if;
  response := public.menu_device(replacement_b,'connect',jsonb_build_object('code',repeat('d',48),'name','New B'));
  if response->>'slot' is distinct from '2' or response->>'recovery' is distinct from 'false' then
    raise exception 'Wrong profile or unconsumed backup after B recovered';
  end if;
  foreach key_id in array array['c','d'] loop
    begin
      perform public.menu_device(stranger,'connect',jsonb_build_object('code',repeat(key_id,48),'name','Replay'));
      raise exception 'Recovery key replay accepted';
    exception when insufficient_privilege then null; end;
  end loop;
  if public.menu_device(replacement_a,'read')->'state' is distinct from snapshot->'state'
     or public.menu_device(replacement_b,'read')->'state' is distinct from snapshot->'state' then
    raise exception 'Menu changed on recovery';
  end if;
  response := public.menu_device(replacement_a,'check',
    '{"revision":0,"operation":"20000000-0000-4000-8000-000000000001","ingredient":"daikon","checked":true}');
  if response->>'status' is distinct from 'duplicate' or response->>'revision' is distinct from '4'
     or response->'state' is distinct from snapshot->'state' then
    raise exception 'Receipt lost when the same profile changed devices';
  end if;
end $$;

reset role;
do $$
begin
  if (select count(*) from menu_private.applied_operations) <> 4
     or (select revision from public.menu_app_state where id = 'default') is distinct from 4
     or (select state ->> 'budgetCap' from menu_private.pre_auth_backup
         where household_id = 'default') is distinct from '5000' then
    raise exception 'Revision or backup integrity failed';
  end if;
end $$;
rollback;

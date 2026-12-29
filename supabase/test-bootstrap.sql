-- Synthetic CI fixture. Only for a fresh disposable PostgreSQL database.
begin;
do $$
begin
  if current_database() <> 'menu_test'
    or to_regnamespace('auth') is not null
    or to_regnamespace('menu_private') is not null
    or exists (select 1 from pg_class where relnamespace = 'public'::regnamespace) then
    raise exception 'Use an empty, isolated menu_test database only';
  end if;
end $$;

create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create role menu_test_reader nologin;
grant menu_test_reader to authenticated;
create schema auth;
create table auth.users (id uuid primary key);
comment on table auth.users is 'menu_test:synthetic-only';
create function auth.uid() returns uuid language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, public to authenticated, anon;

-- Reproduce public schema defaults typical of existing installations.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
create publication supabase_realtime;
create table public.menu_app_state (
  id text primary key,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter publication supabase_realtime add table public.menu_app_state;
alter table public.menu_app_state enable row level security;
create policy "Allow public access to menu_app_state" on public.menu_app_state
  for all to anon, authenticated using (true) with check (true);
create policy menu_app_state_anon_all on public.menu_app_state
  for all to anon, authenticated using (true) with check (true);
insert into public.menu_app_state(id, state, updated_at)
  values ('default', '{"week":null,"leftovers":[],"checkedShopping":[],"budgetCap":5000,"_sync":{"clientId":"old","revision":7}}',
          '2026-12-01 00:00:00+00');
-- Synthetic digest for callers that run all fixtures in one psql session.
select set_config('menu.bootstrap_hash',encode(sha256(convert_to(repeat('a',48),'UTF8')),'hex'),false);
commit;

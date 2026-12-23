-- Run this in the Supabase SQL Editor before expecting cross-device sync.

create table if not exists public.menu_app_state (
  id text primary key,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.menu_app_state enable row level security;

drop policy if exists "menu_app_state_anon_all" on public.menu_app_state;
create policy "menu_app_state_anon_all"
  on public.menu_app_state
  for all
  to anon, authenticated
  using (true)
  with check (true);

grant select, insert, update, delete on public.menu_app_state to anon, authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'menu_app_state'
  ) then
    alter publication supabase_realtime add table public.menu_app_state;
  end if;
end $$;

insert into public.menu_app_state (id, state)
values ('default', '{}'::jsonb)
on conflict (id) do nothing;

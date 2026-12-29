#!/usr/bin/env bash
# Run only on a fresh, disposable local PostgreSQL cluster.
set -euo pipefail
cd "$(dirname "$0")/.."
unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGOPTIONS

fixture() {
  local db=$1
  shift
  psql -X -h 127.0.0.1 -p 5432 -U postgres -d "$db" -v ON_ERROR_STOP=1 "$@"
}

# Each psql invocation has a separate session. This digest is synthetic.
bootstrap="select set_config('menu.bootstrap_hash',encode(sha256(convert_to(repeat('a',48),'UTF8')),'hex'),false)"
expect_rejection() {
  local setup=$1 expected=$2 output
  if output=$(fixture menu_test -c "$setup" -c "$bootstrap" -f supabase/schema.sql 2>&1); then
    echo "Migration should have failed: $expected" >&2
    exit 1
  fi
  if [[ "$output" != *"$expected"* ]]; then
    printf '%s\n' "$output" >&2
    exit 1
  fi
}

fixture menu_test -f supabase/test-bootstrap.sql -c 'create database menu_test_clean'
expect_rejection "insert into public.menu_app_state(id) values ('extra')" \
  'Unexpected source household'
expect_rejection "delete from public.menu_app_state where id='extra';
  grant select (state) on public.menu_app_state to menu_test_reader" \
  'Direct data access remains for authenticated'

fixture menu_test -c 'revoke select (state) on public.menu_app_state from menu_test_reader' \
  -c "$bootstrap" -f supabase/schema.sql
expect_rejection 'grant menu_test_reader to anon;
  grant select on menu_private.devices to menu_test_reader' \
  'Direct data access remains for anon'
fixture menu_test -c 'revoke select on menu_private.devices from menu_test_reader' \
  -f supabase/schema.sql -f supabase/test.sql

# No legacy table. A rerun must not record the placeholder as the original menu.
fixture menu_test_clean -c "$bootstrap" -f supabase/schema.sql -f supabase/schema.sql -f - <<'SQL'
do $$
begin
  if (select count(*) from public.menu_app_state) <> 1
    or not exists (select 1 from public.menu_app_state where id='default' and state='{}'::jsonb and revision=0)
    or exists (select 1 from menu_private.pre_auth_backup)
    or (select count(*) from menu_private.codes where kind='bootstrap') <> 1 then
    raise exception 'Clean install or rerun failed';
  end if;
end $$;
SQL

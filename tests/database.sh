#!/usr/bin/env bash
# All test data lives in an isolated, disposable PostgreSQL container.
set -euo pipefail
database=$(docker run --rm -d --network none -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-trixie)
trap 'docker stop -t 1 "$database" >/dev/null' EXIT
sql() {
  docker exec -i "$database" psql -XqAt -v ON_ERROR_STOP=1 -U postgres "$@"
}
for i in {1..30}; do
  if docker exec "$database" pg_isready -U postgres -h 127.0.0.1 >/dev/null; then break; fi
  sleep 1
done
sql <<'SQL'
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create table auth.users(id uuid primary key);
SQL
for migration in supabase/migrations/*access*.sql; do
  sql < "$migration"
done
sql <<'SQL'
insert into auth.users select ('00000000-0000-0000-0000-00000000000'||i)::uuid from generate_series(1,3) i;
alter table supagate.audit_events add constraint fail_approval check (current_setting('test.fail_approval',true) is distinct from 'on' or event_type <> 'access.request.approved');
set role service_role;
do $$
declare
  a uuid := '00000000-0000-0000-0000-000000000001';
  b uuid := '00000000-0000-0000-0000-000000000002';
  m uuid := '00000000-0000-0000-0000-000000000003';
  app uuid;
  req uuid;
  team uuid;
begin
  assert (supagate.register_member(a,'a@example.org',true)).role = 'admin';
  assert (supagate.register_member(b,'b@example.org',true)).role = 'member';
  assert (supagate.register_member(m,'m@example.org',false)).role = 'member';
  assert not supagate.change_member(a,a,'admin','disabled');
  assert not supagate.change_member(a,a,'member','active');
  assert supagate.change_member(a,b,'admin','active');
  assert supagate.change_member(b,a,'member','active');
  assert (supagate.register_member(a,'a@example.org',true)).role = 'member';
  assert supagate.change_member(b,a,'admin','active');
  assert not has_function_privilege('authenticated','supagate.approve_request(uuid,uuid)','execute');
  insert into supagate.apps(name,host,access_mode) values ('Example','app.example.org','restricted') returning id into app;
  assert not supagate.can_open(m,app);
  assert not supagate.can_open(m,gen_random_uuid());
  insert into supagate.groups(name) values ('Team') returning id into team;
  insert into supagate.app_group_access(app_id,group_id) values (app,team);
  assert not supagate.can_open(m,app);
  insert into supagate.group_members(group_id,user_id) values (team,m);
  assert supagate.can_open(m,app);
  assert (select count(*) from supagate.workspace_apps(m)) = 1;
  delete from supagate.group_members where user_id=m;
  assert not supagate.can_open(m,app);
  insert into supagate.access_requests(app_id,user_id) values (app,m) returning id into req;
  begin
    perform supagate.approve_request(m,req);
    raise exception 'non-admin approved a request';
  exception when raise_exception then
    if sqlerrm <> 'Active administrator required' then raise; end if;
  end;
  -- An audit failure must roll back both the decision and the grant.
  begin
    perform set_config('test.fail_approval','on',true);
    perform supagate.approve_request(a,req);
    raise exception 'Expected the audit insert to fail';
  exception when check_violation then
    assert (select status from supagate.access_requests where id=req) = 'pending';
    assert not supagate.can_open(m,app);
  end;
  assert supagate.approve_request(a,req);
  assert not supagate.approve_request(b,req);
  assert supagate.can_open(m,app);
  update supagate.apps set enabled=false;
  assert not supagate.can_open(m,app);
  update supagate.apps set enabled=true,access_mode='universal';
  assert supagate.can_open(a,app);
  assert supagate.change_member(a,m,'member','disabled');
  assert not supagate.can_open(m,app);
  assert (select count(*) from supagate.workspace_apps(m)) = 0;
  assert supagate.change_member(a,m,'member','active');
  update supagate.apps set access_mode='restricted';
  assert (select count(*) from supagate.app_user_access) = 1;
  assert (select count(*) from supagate.audit_events where event_type='access.request.approved') = 1;
end;
$$;
SQL

# The losing update must re-check the pending predicate after the row lock clears.
for decision in denied cancelled approved; do
  sql -c "delete from supagate.app_user_access; insert into supagate.access_requests(app_id,user_id) select id,'00000000-0000-0000-0000-000000000003' from supagate.apps"
  request=$(sql -c "select id from supagate.access_requests where status='pending'")
  approve="select supagate.approve_request('00000000-0000-0000-0000-000000000001','$request')"
  other="update supagate.access_requests set status='$decision' where id='$request' and status='pending'"
  if [[ $decision == approved ]]; then
    other="update supagate.access_requests set status='cancelled' where id='$request' and status='pending'"
    first=$approve
    second=$other
  else
    first=$other
    second=$approve
  fi
  # Wait until the first transaction has the row lock before attempting the second.
  sql -c "begin; $first; select pg_sleep(1); commit" >/dev/null &
  winner=$!
  locked=0
  for i in {1..30}; do
    if [[ $(sql -c "select count(*) from pg_stat_activity where wait_event='PgSleep' and query like 'begin;%$request%'") == 1 ]]; then
      locked=1
      break
    fi
    sleep 0.05
  done
  [[ $locked == 1 ]] || { echo "First transaction did not lock the request"; exit 1; }
  sql -c "$second" >/dev/null
  wait "$winner"
  result=$(sql -c "select status, exists(select from supagate.app_user_access) from supagate.access_requests where id='$request'")
  expected="$decision|f"
  if [[ $decision == approved ]]; then expected='approved|t'; fi
  [[ $result == "$expected" ]] || { echo "Expected $expected, got $result"; exit 1; }
  echo "Concurrent decision passed: $result"
done

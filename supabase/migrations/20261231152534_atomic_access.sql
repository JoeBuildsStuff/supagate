-- Only trusted server actions can call these functions. Keep the default invoker rights.
create function supagate.approve_request(p_actor uuid, p_request uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  req supagate.access_requests;
begin
  perform 1 from supagate.members
    where user_id = p_actor and role = 'admin' and status = 'active' for share;
  if not found then raise exception 'Active administrator required'; end if;

  -- Concurrent denials and cancellations also update only pending rows.
  update supagate.access_requests
    set status = 'approved', decided_by = p_actor, decided_at = now()
    where id = p_request and status = 'pending'
    returning * into req;
  if not found then return false; end if;

  insert into supagate.app_user_access(app_id, user_id)
    values (req.app_id, req.user_id) on conflict do nothing;
  insert into supagate.audit_events(event_type,actor_user_id,target_user_id,app_id,message,metadata)
    values ('access.request.approved',p_actor,req.user_id,req.app_id,
      'Approved access request and granted direct app access.',jsonb_build_object('requestId',p_request));
  return true;
end;
$$;

-- Serialize the first admin assignment and role changes across all app instances.
create function supagate.register_member(p_user uuid, p_email text, p_bootstrap boolean)
returns supagate.members language plpgsql security invoker set search_path = '' as $$
declare
  result supagate.members;
  initial_role text := 'member';
begin
  if p_bootstrap then
    perform pg_advisory_xact_lock(716301, 1);
    if not exists (select from supagate.members where role = 'admin') then
      initial_role := 'admin';
    end if;
  end if;
  insert into supagate.members(user_id,email,role) values (p_user,p_email,initial_role)
    on conflict (user_id) do update set email = excluded.email
    returning * into result;
  return result;
end;
$$;

create function supagate.change_member(p_actor uuid, p_target uuid, p_role text, p_status text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(716301, 1);
  perform 1 from supagate.members
    where user_id = p_actor and role = 'admin' and status = 'active' for share;
  if not found then raise exception 'Active administrator required'; end if;

  if (p_role <> 'admin' or p_status <> 'active') and not exists (
    select from supagate.members where role = 'admin' and status = 'active' and user_id <> p_target
  ) then return false; end if;

  update supagate.members set role = p_role, status = p_status where user_id = p_target;
  if not found then raise exception 'Unknown member'; end if;
  insert into supagate.audit_events(event_type,actor_user_id,target_user_id,message,metadata)
    values ('member.updated',p_actor,p_target,'Updated member role or status.',
            jsonb_build_object('role',p_role,'status',p_status));
  return true;
end;
$$;

revoke execute on function supagate.approve_request(uuid,uuid),
  supagate.register_member(uuid,text,boolean), supagate.change_member(uuid,uuid,text,text)
  from public, anon, authenticated;
grant execute on function supagate.approve_request(uuid,uuid),
  supagate.register_member(uuid,text,boolean), supagate.change_member(uuid,uuid,text,text)
  to service_role;

-- Use the same grant check for the workspace and forward auth.
create function supagate.can_open(p_user uuid, p_app uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (
    select from supagate.apps a, supagate.members m
    where a.id = p_app and a.enabled and m.user_id = p_user and m.status = 'active'
      and (a.access_mode = 'universal'
        or exists (select from supagate.app_user_access d where d.app_id = a.id and d.user_id = p_user)
        or exists (
          select from supagate.group_members gm
          join supagate.app_group_access ga using (group_id)
          where gm.user_id = p_user and ga.app_id = a.id
        ))
  );
$$;

create function supagate.workspace_apps(p_user uuid)
returns setof supagate.apps language sql stable security invoker set search_path = '' as $$
  select a.* from supagate.apps a where supagate.can_open(p_user, a.id) order by a.name;
$$;

revoke execute on function supagate.can_open(uuid,uuid), supagate.workspace_apps(uuid)
  from public, anon, authenticated;
grant execute on function supagate.can_open(uuid,uuid), supagate.workspace_apps(uuid)
  to service_role;

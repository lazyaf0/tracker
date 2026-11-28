-- Repairs accounts that signed in before the profile trigger existed.
-- Run after 0001_init.sql. Safe to run more than once.

do $$
begin
  if to_regclass('public.profiles') is null then
    raise exception 'Run 0001_init.sql before 0003_ensure_profile.sql';
  end if;
end;
$$;

create or replace function public.ensure_profile()
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text;
  v_meta jsonb;
  v_first boolean;
  v_profile public.profiles;
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_profile from public.profiles where id = v_user_id;
  if found then
    return v_profile;
  end if;

  select email, raw_user_meta_data
    into v_email, v_meta
    from auth.users
   where id = v_user_id;

  if not found then
    raise exception 'Auth user not found';
  end if;

  select not exists (select 1 from public.profiles) into v_first;

  insert into public.profiles (id, email, display_name, role)
  values (
    v_user_id,
    coalesce(v_email, ''),
    coalesce(
      nullif(v_meta ->> 'display_name', ''),
      nullif(v_meta ->> 'full_name', ''),
      split_part(coalesce(v_email, 'Friend'), '@', 1)
    ),
    case when v_first then 'admin' else 'user' end
  )
  on conflict (id) do nothing
  returning * into v_profile;

  if v_profile.id is null then
    select * into v_profile from public.profiles where id = v_user_id;
  end if;

  return v_profile;
end;
$$;

revoke all on function public.ensure_profile() from public;
grant execute on function public.ensure_profile() to authenticated;

-- Backfill every auth user that has no profile. The earliest account becomes
-- admin only when the profiles table is completely empty.
insert into public.profiles (id, email, display_name, role)
select
  u.id,
  coalesce(u.email, ''),
  coalesce(
    nullif(u.raw_user_meta_data ->> 'display_name', ''),
    nullif(u.raw_user_meta_data ->> 'full_name', ''),
    split_part(coalesce(u.email, 'Friend'), '@', 1)
  ),
  case
    when (select count(*) from public.profiles) = 0
     and u.id = (select id from auth.users order by created_at limit 1)
    then 'admin'
    else 'user'
  end
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null
on conflict (id) do nothing;

-- Keep the normal signup path in place.
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

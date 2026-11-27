-- Tracker: initial schema, row-level security and transactional RPCs.
-- Run this in the Supabase SQL editor, or with `supabase db push`.

create extension if not exists pg_trgm;
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.normalize_food_name(input text)
returns text
language sql
immutable
as $$
  select trim(regexp_replace(lower(coalesce(input, '')), '[^a-z0-9]+', ' ', 'g'));
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Core tables
-- ---------------------------------------------------------------------------

create table if not exists public.app_settings (
  id integer primary key default 1 check (id = 1),
  signups_enabled boolean not null default true,
  leaderboard_enabled boolean not null default true,
  announcement text,
  updated_at timestamptz not null default now()
);

insert into public.app_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.allowed_emails (
  email text primary key,
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text not null default 'Friend',
  avatar_url text,
  role text not null default 'user' check (role in ('user', 'admin')),
  timezone text not null default 'Asia/Kolkata',
  day_start_hour integer not null default 6 check (day_start_hour between 0 and 23),
  units text not null default 'metric' check (units in ('metric', 'imperial')),
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  water_goal_ml integer not null default 2000 check (water_goal_ml between 0 and 10000),
  water_cup_ml integer not null default 250 check (water_cup_ml between 50 and 1000),
  leaderboard_opt_in boolean not null default false,
  onboarding_complete boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  first_user boolean;
  signups_open boolean;
  email_allowed boolean;
  chosen_name text;
begin
  select not exists (select 1 from public.profiles) into first_user;
  select coalesce((select signups_enabled from public.app_settings where id = 1), true) into signups_open;
  select exists (select 1 from public.allowed_emails where lower(email) = lower(new.email)) into email_allowed;

  if not first_user and not signups_open and not email_allowed then
    raise exception 'Signups are currently closed. Ask the admin to add your email.';
  end if;

  chosen_name := coalesce(
    nullif(new.raw_user_meta_data ->> 'display_name', ''),
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    split_part(coalesce(new.email, 'Friend'), '@', 1)
  );

  insert into public.profiles (id, email, display_name, role)
  values (new.id, coalesce(new.email, ''), chosen_name, case when first_user then 'admin' else 'user' end)
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create table if not exists public.goals (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  calories integer not null check (calories between 800 and 8000),
  protein_g integer not null default 100 check (protein_g between 0 and 400),
  carbs_g integer not null default 200 check (carbs_g between 0 and 800),
  fat_g integer not null default 60 check (fat_g between 0 and 300),
  fiber_g integer not null default 28 check (fiber_g between 0 and 100),
  sugar_g integer not null default 50 check (sugar_g between 0 and 300),
  sodium_mg integer not null default 2300 check (sodium_mg between 0 and 10000),
  goal_type text not null default 'maintain' check (goal_type in ('lose', 'maintain', 'gain')),
  rate text not null default 'steady' check (rate in ('gentle', 'steady', 'driven')),
  age integer not null default 28 check (age between 13 and 100),
  sex text not null default 'other' check (sex in ('female', 'male', 'other')),
  height_cm numeric(5, 1) not null default 170 check (height_cm between 80 and 260),
  weight_kg numeric(5, 1) not null default 70 check (weight_kg between 25 and 400),
  target_weight_kg numeric(5, 1) check (target_weight_kg between 25 and 400),
  activity_level text not null default 'light' check (activity_level in ('sedentary', 'light', 'moderate', 'active', 'very_active')),
  updated_at timestamptz not null default now()
);

create table if not exists public.foods (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles (id) on delete set null,
  name text not null,
  brand text,
  barcode text,
  serving_name text,
  serving_grams numeric(8, 2) check (serving_grams is null or serving_grams > 0),
  default_unit text not null default 'g',
  unit_grams jsonb not null default '{}'::jsonb,
  per100g jsonb not null default '{}'::jsonb,
  source text not null default 'manual' check (source in ('ai', 'manual', 'openfoodfacts', 'usda', 'seed', 'admin')),
  confidence numeric(3, 2) check (confidence is null or confidence between 0 and 1),
  is_public boolean not null default false,
  is_verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists foods_name_trgm_idx on public.foods using gin (name gin_trgm_ops);
create index if not exists foods_barcode_idx on public.foods (barcode) where barcode is not null;
create index if not exists foods_owner_idx on public.foods (owner_id);
create index if not exists foods_public_idx on public.foods (is_public) where is_public = true;

create table if not exists public.food_aliases (
  id bigserial primary key,
  food_id uuid not null references public.foods (id) on delete cascade,
  alias text not null,
  normalized text not null,
  user_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (food_id, normalized)
);

create index if not exists food_aliases_normalized_idx on public.food_aliases (normalized);
create index if not exists food_aliases_trgm_idx on public.food_aliases using gin (normalized gin_trgm_ops);

create table if not exists public.saved_meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  notes text,
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists saved_meals_owner_idx on public.saved_meals (user_id);

create table if not exists public.saved_meal_items (
  id uuid primary key default gen_random_uuid(),
  saved_meal_id uuid not null references public.saved_meals (id) on delete cascade,
  food_id uuid not null references public.foods (id) on delete cascade,
  quantity numeric(10, 2) not null default 1 check (quantity > 0),
  unit text not null default 'g',
  grams numeric(10, 2) not null check (grams > 0),
  state text,
  sort_order integer not null default 0
);

create index if not exists saved_meal_items_meal_idx on public.saved_meal_items (saved_meal_id);

create table if not exists public.log_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  logged_at timestamptz not null default now(),
  local_date date not null,
  entry_type text not null default 'food' check (entry_type in ('food', 'exercise')),
  raw_input text,
  notes text,
  source text not null default 'ai' check (source in ('ai', 'manual', 'saved_meal', 'barcode', 'repeat')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists log_entries_user_date_idx on public.log_entries (user_id, local_date);
create index if not exists log_entries_date_idx on public.log_entries (local_date);

create table if not exists public.log_items (
  id uuid primary key default gen_random_uuid(),
  log_entry_id uuid not null references public.log_entries (id) on delete cascade,
  food_id uuid references public.foods (id) on delete set null,
  name text not null,
  quantity numeric(10, 2) not null default 1 check (quantity > 0),
  unit text not null default 'g',
  grams numeric(10, 2) not null check (grams > 0),
  state text,
  calories numeric(10, 2) not null default 0,
  carbs numeric(10, 2) not null default 0,
  protein numeric(10, 2) not null default 0,
  fat numeric(10, 2) not null default 0,
  fiber numeric(10, 2) not null default 0,
  sugar numeric(10, 2) not null default 0,
  sodium_mg numeric(10, 2) not null default 0,
  nutrients jsonb not null default '{}'::jsonb,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists log_items_entry_idx on public.log_items (log_entry_id);
create index if not exists log_items_food_idx on public.log_items (food_id);

create table if not exists public.water_logs (
  user_id uuid not null references public.profiles (id) on delete cascade,
  local_date date not null,
  amount_ml integer not null default 0 check (amount_ml between 0 and 15000),
  updated_at timestamptz not null default now(),
  primary key (user_id, local_date)
);

create table if not exists public.weight_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  local_date date not null,
  weight_kg numeric(5, 1) not null check (weight_kg between 25 and 400),
  created_at timestamptz not null default now(),
  unique (user_id, local_date)
);

create index if not exists weight_logs_user_date_idx on public.weight_logs (user_id, local_date desc);

create table if not exists public.exercise_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  local_date date not null,
  name text not null,
  minutes integer check (minutes is null or minutes between 0 and 1440),
  calories_burned integer not null default 0 check (calories_burned between 0 and 5000),
  created_at timestamptz not null default now()
);

create index if not exists exercise_logs_user_date_idx on public.exercise_logs (user_id, local_date);

create table if not exists public.ai_usage (
  user_id uuid not null references public.profiles (id) on delete cascade,
  usage_date date not null default current_date,
  requests integer not null default 0,
  tokens integer not null default 0,
  provider text,
  primary key (user_id, usage_date)
);

create table if not exists public.parse_cache (
  key text primary key,
  payload jsonb not null,
  provider text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  last_sent_at timestamptz
);

create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- updated_at triggers
drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
drop trigger if exists foods_updated_at on public.foods;
create trigger foods_updated_at before update on public.foods
  for each row execute function public.set_updated_at();
drop trigger if exists saved_meals_updated_at on public.saved_meals;
create trigger saved_meals_updated_at before update on public.saved_meals
  for each row execute function public.set_updated_at();
drop trigger if exists log_entries_updated_at on public.log_entries;
create trigger log_entries_updated_at before update on public.log_entries
  for each row execute function public.set_updated_at();
drop trigger if exists app_settings_updated_at on public.app_settings;
create trigger app_settings_updated_at before update on public.app_settings
  for each row execute function public.set_updated_at();

-- Protect privileged profile columns from ordinary users.
create or replace function public.protect_profile_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.id = old.id;
    new.email = old.email;
    new.role = old.role;
    new.created_at = old.created_at;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_protect_update on public.profiles;
create trigger profiles_protect_update before update on public.profiles
  for each row execute function public.protect_profile_update();

-- Users cannot self-publish content. Only admins can mark things global.
create or replace function public.protect_food_visibility()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.owner_id is null then new.owner_id = auth.uid(); end if;
    new.is_public = false;
    new.is_verified = false;
  end if;
  return new;
end;
$$;

drop trigger if exists foods_protect_visibility on public.foods;
create trigger foods_protect_visibility before insert or update on public.foods
  for each row execute function public.protect_food_visibility();

create or replace function public.protect_meal_visibility()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.is_public = false;
  end if;
  return new;
end;
$$;

drop trigger if exists saved_meals_protect_visibility on public.saved_meals;
create trigger saved_meals_protect_visibility before insert or update on public.saved_meals
  for each row execute function public.protect_meal_visibility();

-- ---------------------------------------------------------------------------
-- RLS helpers and policies
-- ---------------------------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select role = 'admin' from public.profiles where id = auth.uid()),
    false
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

alter table public.app_settings enable row level security;
alter table public.allowed_emails enable row level security;
alter table public.profiles enable row level security;
alter table public.goals enable row level security;
alter table public.foods enable row level security;
alter table public.food_aliases enable row level security;
alter table public.saved_meals enable row level security;
alter table public.saved_meal_items enable row level security;
alter table public.log_entries enable row level security;
alter table public.log_items enable row level security;
alter table public.water_logs enable row level security;
alter table public.weight_logs enable row level security;
alter table public.exercise_logs enable row level security;
alter table public.ai_usage enable row level security;
alter table public.parse_cache enable row level security;
alter table public.push_subscriptions enable row level security;

-- Profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()))
  with check (id = (select auth.uid()) or (select public.is_admin()));

-- Goals
drop policy if exists goals_select on public.goals;
create policy goals_select on public.goals
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists goals_insert on public.goals;
create policy goals_insert on public.goals
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists goals_update on public.goals;
create policy goals_update on public.goals
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists goals_delete on public.goals;
create policy goals_delete on public.goals
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- Foods
drop policy if exists foods_select on public.foods;
create policy foods_select on public.foods
  for select to authenticated
  using (
    owner_id = (select auth.uid())
    or is_public = true
    or (select public.is_admin())
  );

drop policy if exists foods_insert on public.foods;
create policy foods_insert on public.foods
  for insert to authenticated
  with check (owner_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists foods_update on public.foods;
create policy foods_update on public.foods
  for update to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_admin()))
  with check (owner_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists foods_delete on public.foods;
create policy foods_delete on public.foods
  for delete to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_admin()));

-- Food aliases
drop policy if exists food_aliases_select on public.food_aliases;
create policy food_aliases_select on public.food_aliases
  for select to authenticated
  using (
    exists (
      select 1 from public.foods f
      where f.id = food_id
        and (f.owner_id = (select auth.uid()) or f.is_public = true or (select public.is_admin()))
    )
  );

drop policy if exists food_aliases_insert on public.food_aliases;
create policy food_aliases_insert on public.food_aliases
  for insert to authenticated
  with check (
    exists (
      select 1 from public.foods f
      where f.id = food_id
        and (f.owner_id = (select auth.uid()) or (select public.is_admin()))
    )
  );

drop policy if exists food_aliases_delete on public.food_aliases;
create policy food_aliases_delete on public.food_aliases
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1 from public.foods f
      where f.id = food_id and f.owner_id = (select auth.uid())
    )
  );

-- Saved meals
drop policy if exists saved_meals_select on public.saved_meals;
create policy saved_meals_select on public.saved_meals
  for select to authenticated
  using (user_id = (select auth.uid()) or is_public = true or (select public.is_admin()));

drop policy if exists saved_meals_insert on public.saved_meals;
create policy saved_meals_insert on public.saved_meals
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists saved_meals_update on public.saved_meals;
create policy saved_meals_update on public.saved_meals
  for update to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()))
  with check (user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists saved_meals_delete on public.saved_meals;
create policy saved_meals_delete on public.saved_meals
  for delete to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists saved_meal_items_select on public.saved_meal_items;
create policy saved_meal_items_select on public.saved_meal_items
  for select to authenticated
  using (
    exists (
      select 1 from public.saved_meals m
      where m.id = saved_meal_id
        and (m.user_id = (select auth.uid()) or m.is_public = true or (select public.is_admin()))
    )
  );

drop policy if exists saved_meal_items_write on public.saved_meal_items;
create policy saved_meal_items_write on public.saved_meal_items
  for insert to authenticated
  with check (
    exists (
      select 1 from public.saved_meals m
      where m.id = saved_meal_id and m.user_id = (select auth.uid())
    )
  );

drop policy if exists saved_meal_items_delete on public.saved_meal_items;
create policy saved_meal_items_delete on public.saved_meal_items
  for delete to authenticated
  using (
    exists (
      select 1 from public.saved_meals m
      where m.id = saved_meal_id
        and (m.user_id = (select auth.uid()) or (select public.is_admin()))
    )
  );

-- Logs: reads only. Writes go through save_log().
drop policy if exists log_entries_select on public.log_entries;
create policy log_entries_select on public.log_entries
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists log_entries_delete on public.log_entries;
create policy log_entries_delete on public.log_entries
  for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists log_items_select on public.log_items;
create policy log_items_select on public.log_items
  for select to authenticated
  using (
    exists (
      select 1 from public.log_entries e
      where e.id = log_entry_id
        and (e.user_id = (select auth.uid()) or (select public.is_admin()))
    )
  );

-- Water
drop policy if exists water_select on public.water_logs;
create policy water_select on public.water_logs
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists water_write on public.water_logs;
create policy water_write on public.water_logs
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Weight
drop policy if exists weight_select on public.weight_logs;
create policy weight_select on public.weight_logs
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists weight_write on public.weight_logs;
create policy weight_write on public.weight_logs
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Exercise
drop policy if exists exercise_select on public.exercise_logs;
create policy exercise_select on public.exercise_logs
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists exercise_write on public.exercise_logs;
create policy exercise_write on public.exercise_logs
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- AI usage
drop policy if exists ai_usage_select on public.ai_usage;
create policy ai_usage_select on public.ai_usage
  for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- Push subscriptions
drop policy if exists push_select on public.push_subscriptions;
create policy push_select on public.push_subscriptions
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists push_write on public.push_subscriptions;
create policy push_write on public.push_subscriptions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- App settings and allowlist
drop policy if exists app_settings_select on public.app_settings;
create policy app_settings_select on public.app_settings
  for select to authenticated
  using (true);

drop policy if exists app_settings_update on public.app_settings;
create policy app_settings_update on public.app_settings
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists allowed_emails_admin on public.allowed_emails;
create policy allowed_emails_admin on public.allowed_emails
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

create or replace function public.match_food(p_query text, p_limit integer default 8)
returns setof public.foods
language sql
stable
security definer
set search_path = public
as $$
  with normalized as (
    select public.normalize_food_name(p_query) as q
  )
  select f.*
  from public.foods f
  cross join normalized n
  where (f.owner_id = auth.uid() or f.is_public = true or public.is_admin())
    and (
      public.normalize_food_name(f.name) = n.q
      or f.name ilike '%' || n.q || '%'
      or f.brand ilike '%' || n.q || '%'
      or exists (
        select 1 from public.food_aliases a
        where a.food_id = f.id
          and (a.normalized = n.q or a.normalized ilike '%' || n.q || '%')
      )
      or similarity(f.name, n.q) > 0.28
    )
  order by
    exists (
      select 1 from public.food_aliases a
      where a.food_id = f.id and a.normalized = n.q
    ) desc,
    public.normalize_food_name(f.name) = n.q desc,
    similarity(f.name, n.q) desc,
    f.is_verified desc,
    f.created_at desc
  limit greatest(1, least(coalesce(p_limit, 8), 25));
$$;

revoke all on function public.match_food(text, integer) from public;
grant execute on function public.match_food(text, integer) to authenticated;

create or replace function public.save_log(
  p_raw_input text,
  p_logged_at timestamptz,
  p_local_date date,
  p_source text,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_entry_id uuid := gen_random_uuid();
  v_item jsonb;
  v_index integer := 0;
  v_food_id uuid;
  v_food public.foods%rowtype;
  v_per100g jsonb;
  v_name text;
  v_grams numeric;
  v_quantity numeric;
  v_unit text;
  v_factor numeric;
  v_owner uuid;
  v_source text;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'At least one food item is required';
  end if;
  if p_source not in ('ai', 'manual', 'saved_meal', 'barcode', 'repeat') then
    p_source := 'manual';
  end if;

  insert into public.log_entries (id, user_id, logged_at, local_date, raw_input, source)
  values (
    v_entry_id,
    v_uid,
    coalesce(p_logged_at, now()),
    coalesce(p_local_date, current_date),
    nullif(p_raw_input, ''),
    p_source
  );

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_index := v_index + 1;
    v_grams := coalesce((v_item ->> 'grams')::numeric, 0);
    if v_grams <= 0 then
      raise exception 'Every item needs a positive gram weight';
    end if;
    v_quantity := greatest(coalesce((v_item ->> 'quantity')::numeric, 1), 0.01);
    v_unit := coalesce(nullif(v_item ->> 'unit', ''), 'g');

    v_food_id := nullif(v_item ->> 'food_id', '')::uuid;
    if v_food_id is not null then
      select * into v_food
      from public.foods f
      where f.id = v_food_id
        and (f.owner_id = v_uid or f.is_public = true or public.is_admin());
      if not found then
        raise exception 'Food % is not available', v_food_id;
      end if;
      v_per100g := v_food.per100g;
      v_name := v_food.name;
      v_owner := v_food.owner_id;
    else
      v_per100g := coalesce(v_item -> 'per100g', '{}'::jsonb);
      if v_per100g = '{}'::jsonb or coalesce((v_per100g ->> 'calories')::numeric, 0) <= 0 then
        raise exception 'New foods need per-100g nutrition values';
      end if;
      v_name := coalesce(nullif(v_item ->> 'name', ''), 'Food');
      v_owner := v_uid;
      insert into public.foods (
        owner_id, name, brand, barcode, serving_name, serving_grams, default_unit,
        unit_grams, per100g, source, confidence
      ) values (
        v_owner,
        v_name,
        nullif(v_item ->> 'brand', ''),
        nullif(v_item ->> 'barcode', ''),
        nullif(v_item ->> 'serving_name', ''),
        nullif(v_item ->> 'serving_grams', '')::numeric,
        coalesce(nullif(v_item ->> 'default_unit', ''), 'g'),
        coalesce(v_item -> 'unit_grams', '{}'::jsonb),
        v_per100g,
        coalesce(nullif(v_item ->> 'source', ''), 'ai'),
        nullif(v_item ->> 'confidence', '')::numeric
      )
      returning id into v_food_id;

      insert into public.food_aliases (food_id, alias, normalized, user_id)
      select v_food_id, alias, public.normalize_food_name(alias), v_uid
      from (
        select v_name as alias
        union
        select jsonb_array_elements_text(coalesce(v_item -> 'aliases', '[]'::jsonb))
      ) aliases
      where public.normalize_food_name(alias) <> ''
      on conflict (food_id, normalized) do nothing;
    end if;

    v_factor := v_grams / 100;
    insert into public.log_items (
      log_entry_id, food_id, name, quantity, unit, grams, state,
      calories, carbs, protein, fat, fiber, sugar, sodium_mg, nutrients, sort_order
    ) values (
      v_entry_id,
      v_food_id,
      v_name,
      v_quantity,
      v_unit,
      v_grams,
      nullif(v_item ->> 'state', ''),
      coalesce((v_per100g ->> 'calories')::numeric, 0) * v_factor,
      coalesce((v_per100g ->> 'carbs')::numeric, 0) * v_factor,
      coalesce((v_per100g ->> 'protein')::numeric, 0) * v_factor,
      coalesce((v_per100g ->> 'fat')::numeric, 0) * v_factor,
      coalesce((v_per100g ->> 'fiber')::numeric, 0) * v_factor,
      coalesce((v_per100g ->> 'sugar')::numeric, 0) * v_factor,
      coalesce((v_per100g ->> 'sodium_mg')::numeric, 0) * v_factor,
      (
        select coalesce(jsonb_object_agg(key, round((value::numeric * v_factor)::numeric, 2)), '{}'::jsonb)
        from jsonb_each_text(v_per100g)
      ),
      v_index
    );
  end loop;

  return v_entry_id;
end;
$$;

revoke all on function public.save_log(text, timestamptz, date, text, jsonb) from public;
grant execute on function public.save_log(text, timestamptz, date, text, jsonb) to authenticated;

create or replace function public.add_water(p_date date, p_ml integer)
returns public.water_logs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row public.water_logs%rowtype;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  insert into public.water_logs (user_id, local_date, amount_ml)
  values (v_uid, p_date, greatest(0, least(15000, p_ml)))
  on conflict (user_id, local_date) do update
    set amount_ml = greatest(0, least(15000, public.water_logs.amount_ml + p_ml)),
        updated_at = now()
  returning * into v_row;
  return v_row;
end;
$$;

revoke all on function public.add_water(date, integer) from public;
grant execute on function public.add_water(date, integer) to authenticated;

create or replace function public.save_entry_as_meal(
  p_entry_id uuid,
  p_name text,
  p_is_public boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_entry public.log_entries%rowtype;
  v_meal_id uuid := gen_random_uuid();
  v_item public.log_items%rowtype;
  v_food_id uuid;
  v_factor numeric;
  v_per100g jsonb;
  v_sort integer := 0;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  if p_is_public and not public.is_admin() then
    raise exception 'Only admins can publish meals';
  end if;

  select * into v_entry
  from public.log_entries
  where id = p_entry_id and (user_id = v_uid or public.is_admin());
  if not found then raise exception 'Entry not found'; end if;

  insert into public.saved_meals (id, user_id, name, is_public)
  values (v_meal_id, v_uid, coalesce(nullif(p_name, ''), v_entry.raw_input, 'Saved meal'), p_is_public);

  for v_item in
    select * from public.log_items where log_entry_id = p_entry_id order by sort_order
  loop
    v_sort := v_sort + 1;
    v_food_id := v_item.food_id;

    if p_is_public and v_food_id is not null then
      update public.foods
      set owner_id = null, is_public = true, is_verified = true
      where id = v_food_id;
    end if;

    if v_food_id is null then
      v_factor := v_item.grams / 100;
      select coalesce(jsonb_object_agg(key, round((value::numeric / v_factor)::numeric, 2)), '{}'::jsonb)
      into v_per100g
      from jsonb_each_text(v_item.nutrients);

      insert into public.foods (
        owner_id, name, default_unit, unit_grams, per100g, source, is_public, is_verified
      ) values (
        case when p_is_public then null else v_uid end,
        v_item.name,
        v_item.unit,
        jsonb_build_object(v_item.unit, greatest(v_item.grams / greatest(v_item.quantity, 1), 1)),
        v_per100g,
        'ai',
        p_is_public,
        p_is_public
      ) returning id into v_food_id;
    end if;

    insert into public.saved_meal_items (
      saved_meal_id, food_id, quantity, unit, grams, state, sort_order
    ) values (
      v_meal_id, v_food_id, v_item.quantity, v_item.unit, v_item.grams, v_item.state, v_sort
    );
  end loop;

  return v_meal_id;
end;
$$;

revoke all on function public.save_entry_as_meal(uuid, text, boolean) from public;
grant execute on function public.save_entry_as_meal(uuid, text, boolean) to authenticated;

create or replace function public.publish_food(p_food_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Admin only'; end if;
  update public.foods
  set owner_id = null, is_public = true, is_verified = true
  where id = p_food_id;
end;
$$;

revoke all on function public.publish_food(uuid) from public;
grant execute on function public.publish_food(uuid) to authenticated;

create or replace function public.publish_entry_as_meal(p_entry_id uuid, p_name text)
returns uuid
language sql
security definer
set search_path = public
as $$
  select public.save_entry_as_meal(p_entry_id, p_name, true);
$$;

revoke all on function public.publish_entry_as_meal(uuid, text) from public;
grant execute on function public.publish_entry_as_meal(uuid, text) to authenticated;

create or replace function public.get_daily_summaries(p_start date, p_end date)
returns table (
  local_date date,
  calories numeric,
  protein numeric,
  carbs numeric,
  fat numeric,
  water_ml integer,
  weight_kg numeric
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  return query
  select
    d::date,
    coalesce((
      select sum(li.calories)
      from public.log_entries e
      join public.log_items li on li.log_entry_id = e.id
      where e.user_id = v_uid and e.local_date = d::date
    ), 0)::numeric,
    coalesce((
      select sum(li.protein)
      from public.log_entries e
      join public.log_items li on li.log_entry_id = e.id
      where e.user_id = v_uid and e.local_date = d::date
    ), 0)::numeric,
    coalesce((
      select sum(li.carbs)
      from public.log_entries e
      join public.log_items li on li.log_entry_id = e.id
      where e.user_id = v_uid and e.local_date = d::date
    ), 0)::numeric,
    coalesce((
      select sum(li.fat)
      from public.log_entries e
      join public.log_items li on li.log_entry_id = e.id
      where e.user_id = v_uid and e.local_date = d::date
    ), 0)::numeric,
    coalesce((
      select w.amount_ml from public.water_logs w
      where w.user_id = v_uid and w.local_date = d::date
    ), 0)::integer,
    (
      select wl.weight_kg from public.weight_logs wl
      where wl.user_id = v_uid and wl.local_date <= d::date
      order by wl.local_date desc limit 1
    )
  from generate_series(p_start, p_end, interval '1 day') d
  order by d;
end;
$$;

revoke all on function public.get_daily_summaries(date, date) from public;
grant execute on function public.get_daily_summaries(date, date) to authenticated;

create or replace function public.get_leaderboard(p_week_start date)
returns table (
  rank integer,
  user_id uuid,
  display_name text,
  avatar_url text,
  days_logged integer,
  calorie_days integer,
  protein_days integer,
  score integer,
  is_me boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  return query
  with eligible as (
    select p.id, p.display_name, p.avatar_url
    from public.profiles p
    join public.goals g on g.user_id = p.id
    where p.leaderboard_opt_in = true
  ),
  daily as (
    select e.user_id, e.local_date, sum(li.calories) as calories, sum(li.protein) as protein
    from public.log_entries e
    join public.log_items li on li.log_entry_id = e.id
    where e.local_date between p_week_start and p_week_start + 6
    group by e.user_id, e.local_date
  ),
  scored as (
    select
      e.id,
      e.display_name,
      e.avatar_url,
      count(d.local_date)::integer as days_logged,
      count(*) filter (
        where d.calories between g.calories * 0.9 and g.calories * 1.1
      )::integer as calorie_days,
      count(*) filter (where d.protein >= g.protein_g)::integer as protein_days
    from eligible e
    join public.goals g on g.user_id = e.id
    left join daily d on d.user_id = e.id
    group by e.id, e.display_name, e.avatar_url, g.calories, g.protein_g
  )
  select
    rank() over (
      order by (calorie_days + protein_days) desc, days_logged desc, display_name
    )::integer,
    id,
    display_name,
    avatar_url,
    days_logged,
    calorie_days,
    protein_days,
    (calorie_days + protein_days)::integer,
    id = v_uid
  from scored
  where days_logged >= 3
  order by score desc, days_logged desc, display_name;
end;
$$;

revoke all on function public.get_leaderboard(date) from public;
grant execute on function public.get_leaderboard(date) to authenticated;

create or replace function public.admin_list_users()
returns table (
  id uuid,
  email text,
  display_name text,
  role text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  entry_count bigint,
  ai_requests_7d bigint
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Admin only'; end if;
  return query
  select
    p.id,
    p.email,
    p.display_name,
    p.role,
    p.created_at,
    u.last_sign_in_at,
    (select count(*) from public.log_entries e where e.user_id = p.id),
    (select coalesce(sum(a.requests), 0) from public.ai_usage a
      where a.user_id = p.id and a.usage_date >= current_date - 7)
  from public.profiles p
  left join auth.users u on u.id = p.id
  order by p.created_at;
end;
$$;

revoke all on function public.admin_list_users() from public;
grant execute on function public.admin_list_users() to authenticated;

create or replace function public.reset_my_data()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;
  delete from public.log_entries where user_id = v_uid;
  delete from public.saved_meals where user_id = v_uid;
  delete from public.water_logs where user_id = v_uid;
  delete from public.weight_logs where user_id = v_uid;
  delete from public.exercise_logs where user_id = v_uid;
  delete from public.push_subscriptions where user_id = v_uid;
  delete from public.ai_usage where user_id = v_uid;
  delete from public.goals where user_id = v_uid;
  delete from public.foods where owner_id = v_uid;
  update public.profiles
  set onboarding_complete = false, leaderboard_opt_in = false
  where id = v_uid;
end;
$$;

revoke all on function public.reset_my_data() from public;
grant execute on function public.reset_my_data() to authenticated;

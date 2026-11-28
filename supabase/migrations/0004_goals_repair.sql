-- Repairs projects where the goals table, its RLS policies, or its grants
-- did not get created correctly. Safe to run more than once.

do $$
begin
  if to_regclass('public.profiles') is null then
    raise exception 'Run 0001_init.sql before 0004_goals_repair.sql';
  end if;
end;
$$;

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

alter table public.goals enable row level security;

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

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.goals to authenticated;

notify pgrst, 'reload schema';

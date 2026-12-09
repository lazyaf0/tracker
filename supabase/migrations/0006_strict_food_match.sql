-- Cache lookups used while parsing a meal must be exact. The fuzzy `match_food`
-- RPC stays available for the food-library search box, but auto-matching
-- "chicken bone in" to "Chicken breast, cooked" is not acceptable.
create or replace function public.match_food_exact(p_query text, p_limit int default 5)
returns setof public.foods
language sql
stable
security invoker
set search_path = public
as $$
  with q as (
    select public.normalize_food_name(p_query) as name
  )
  select f.*
  from public.foods f, q
  where q.name <> ''
    and (
      public.normalize_food_name(f.name) = q.name
      or exists (
        select 1
        from public.food_aliases a
        where a.food_id = f.id and a.normalized = q.name
      )
    )
  order by
    case when public.normalize_food_name(f.name) = q.name then 0 else 1 end,
    f.is_verified desc,
    f.name
  limit greatest(1, least(coalesce(p_limit, 5), 20));
$$;

revoke all on function public.match_food_exact(text, int) from public;
grant execute on function public.match_food_exact(text, int) to authenticated;

notify pgrst, 'reload schema';

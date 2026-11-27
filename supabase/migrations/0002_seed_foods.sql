-- A small public food cache so the app is useful before the AI has learned anything.
-- These are approximate reference values per 100 g / 100 ml. Users can edit their own copies.

create or replace function public._seed_food(
  p_name text,
  p_aliases text[],
  p_serving_name text,
  p_serving_grams numeric,
  p_default_unit text,
  p_unit_grams jsonb,
  p_nutrients jsonb
)
returns void
language plpgsql
as $$
declare
  v_food_id uuid;
  v_alias text;
begin
  if exists (select 1 from public.foods where owner_id is null and lower(name) = lower(p_name)) then
    return;
  end if;

  insert into public.foods (
    owner_id, name, serving_name, serving_grams, default_unit, unit_grams, per100g,
    source, confidence, is_public, is_verified
  ) values (
    null, p_name, p_serving_name, p_serving_grams, p_default_unit, coalesce(p_unit_grams, '{}'::jsonb),
    p_nutrients, 'seed', 0.9, true, true
  ) returning id into v_food_id;

  foreach v_alias in array (p_aliases || p_name) loop
    if public.normalize_food_name(v_alias) <> '' then
      insert into public.food_aliases (food_id, alias, normalized)
      values (v_food_id, v_alias, public.normalize_food_name(v_alias))
      on conflict (food_id, normalized) do nothing;
    end if;
  end loop;
end;
$$;

select public._seed_food('Eggs, whole, cooked', array['egg','eggs','boiled egg','boiled eggs','anda'], 'egg', 50, 'egg', '{"egg": 50, "piece": 50}', '{"calories":155,"carbs":1.1,"protein":13,"fat":11,"fiber":0,"sugar":1.1,"saturated_fat":3.3,"cholesterol_mg":373,"sodium_mg":124}');
select public._seed_food('Chapati, whole wheat', array['chapati','chappati','roti','phulka'], 'piece', 60, 'piece', '{"piece": 60, "roti": 60}', '{"calories":297,"carbs":46,"protein":9,"fat":9,"fiber":6,"sugar":2,"sodium_mg":400}');
select public._seed_food('Paneer, full fat', array['paneer','cottage cheese'], '100 g', 100, 'g', '{}', '{"calories":265,"carbs":3.4,"protein":18,"fat":20,"fiber":0,"sugar":3.4,"saturated_fat":12,"sodium_mg":22}');
select public._seed_food('Paneer, high protein', array['high protein paneer','low fat paneer'], '100 g', 100, 'g', '{}', '{"calories":180,"carbs":5,"protein":25,"fat":7,"fiber":0,"sugar":3,"saturated_fat":4,"sodium_mg":30}');
select public._seed_food('Whey protein powder', array['whey','protein powder','protein shake','whey protein'], 'scoop', 30, 'scoop', '{"scoop": 30, "serving": 30}', '{"calories":400,"carbs":10,"protein":80,"fat":5,"fiber":0,"sugar":4,"sodium_mg":300}');
select public._seed_food('Whole wheat flour', array['atta','wheat flour','gehun atta'], '100 g', 100, 'g', '{}', '{"calories":340,"carbs":72,"protein":12,"fat":2,"fiber":12,"sugar":1,"sodium_mg":2}');
select public._seed_food('Rice, cooked white', array['rice','chawal','white rice'], '100 g', 100, 'g', '{}', '{"calories":130,"carbs":28,"protein":2.7,"fat":0.3,"fiber":0.4,"sugar":0.1,"sodium_mg":1}');
select public._seed_food('Toor dal, cooked', array['dal','toor dal','arhar dal','daal'], '100 g', 100, 'g', '{}', '{"calories":116,"carbs":20,"protein":7,"fat":0.4,"fiber":5,"sugar":1,"sodium_mg":5}');
select public._seed_food('Rajma, cooked', array['rajma','kidney beans'], '100 g', 100, 'g', '{}', '{"calories":127,"carbs":22.8,"protein":8.7,"fat":0.5,"fiber":6.4,"sugar":0.3,"sodium_mg":2}');
select public._seed_food('Chana, cooked', array['chana','chickpeas','chole'], '100 g', 100, 'g', '{}', '{"calories":164,"carbs":27,"protein":8.9,"fat":2.6,"fiber":7.6,"sugar":4.8,"sodium_mg":7}');
select public._seed_food('Chicken breast, cooked', array['chicken breast','grilled chicken','chicken'], '100 g', 100, 'g', '{}', '{"calories":165,"carbs":0,"protein":31,"fat":3.6,"fiber":0,"sugar":0,"saturated_fat":1,"cholesterol_mg":85,"sodium_mg":74}');
select public._seed_food('Curd, plain', array['curd','yogurt','dahi'], '100 g', 100, 'g', '{}', '{"calories":61,"carbs":4.7,"protein":3.5,"fat":3.3,"fiber":0,"sugar":4.7,"saturated_fat":2.1,"sodium_mg":46}');
select public._seed_food('Milk, whole', array['milk','doodh'], 'cup', 240, 'cup', '{"cup": 240, "ml": 1}', '{"calories":61,"carbs":4.8,"protein":3.2,"fat":3.3,"fiber":0,"sugar":4.8,"saturated_fat":1.9,"sodium_mg":43}');
select public._seed_food('Banana', array['kela'], 'banana', 118, 'piece', '{"piece": 118, "banana": 118}', '{"calories":89,"carbs":22.8,"protein":1.1,"fat":0.3,"fiber":2.6,"sugar":12.2,"sodium_mg":1}');
select public._seed_food('Apple', array['seb'], 'apple', 182, 'piece', '{"piece": 182, "apple": 182}', '{"calories":52,"carbs":13.8,"protein":0.3,"fat":0.2,"fiber":2.4,"sugar":10.4,"sodium_mg":1}');
select public._seed_food('Oats, dry', array['oats','oatmeal'], '100 g', 100, 'g', '{"cup": 80}', '{"calories":389,"carbs":66,"protein":16.9,"fat":6.9,"fiber":10.6,"sugar":1,"sodium_mg":2}');
select public._seed_food('Poha, cooked', array['poha','flattened rice','aval'], '100 g', 100, 'g', '{}', '{"calories":130,"carbs":26,"protein":2.6,"fat":2.5,"fiber":1.5,"sugar":1,"sodium_mg":250}');
select public._seed_food('Idli', array['idli','idly'], 'piece', 40, 'piece', '{"piece": 40}', '{"calories":130,"carbs":26,"protein":4,"fat":0.5,"fiber":1,"sugar":0.5,"sodium_mg":190}');
select public._seed_food('Dosa, plain', array['dosa','dosai'], 'piece', 80, 'piece', '{"piece": 80}', '{"calories":168,"carbs":28,"protein":4,"fat":5,"fiber":1,"sugar":0.5,"sodium_mg":210}');
select public._seed_food('Sambar', array['sambhar'], '100 g', 100, 'g', '{}', '{"calories":70,"carbs":9,"protein":3,"fat":2.5,"fiber":2,"sugar":2,"sodium_mg":300}');
select public._seed_food('Ghee', array['clarified butter'], 'tbsp', 15, 'tbsp', '{"tbsp": 15, "tsp": 5}', '{"calories":900,"carbs":0,"protein":0,"fat":100,"fiber":0,"sugar":0,"saturated_fat":62,"cholesterol_mg":256,"sodium_mg":2}');
select public._seed_food('Almonds', array['badam'], 'piece', 1.2, 'piece', '{"piece": 1.2, "tbsp": 9}', '{"calories":579,"carbs":21.6,"protein":21.2,"fat":49.9,"fiber":12.5,"sugar":4.4,"sodium_mg":1}');
select public._seed_food('Peanut butter', array['pb'], 'tbsp', 16, 'tbsp', '{"tbsp": 16}', '{"calories":588,"carbs":20,"protein":25,"fat":50,"fiber":6,"sugar":9,"sodium_mg":17}');
select public._seed_food('Bread, whole wheat', array['bread','whole wheat bread'], 'slice', 30, 'slice', '{"slice": 30}', '{"calories":247,"carbs":41,"protein":13,"fat":3.4,"fiber":6,"sugar":6,"sodium_mg":450}');
select public._seed_food('Butter', array['makhan'], 'tbsp', 14, 'tbsp', '{"tbsp": 14, "tsp": 5}', '{"calories":717,"carbs":0.1,"protein":0.9,"fat":81,"fiber":0,"sugar":0.1,"saturated_fat":51,"cholesterol_mg":215,"sodium_mg":11}');
select public._seed_food('Sugar', array['cheeni','white sugar'], 'tsp', 4, 'tsp', '{"tsp": 4, "tbsp": 12}', '{"calories":387,"carbs":100,"protein":0,"fat":0,"fiber":0,"sugar":100,"sodium_mg":1}');
select public._seed_food('Honey', array['shahad'], 'tbsp', 21, 'tbsp', '{"tbsp": 21, "tsp": 7}', '{"calories":304,"carbs":82,"protein":0.3,"fat":0,"fiber":0,"sugar":82,"sodium_mg":4}');
select public._seed_food('Potato, boiled', array['potato','aloo'], '100 g', 100, 'g', '{"piece": 150}', '{"calories":87,"carbs":20,"protein":1.9,"fat":0.1,"fiber":1.8,"sugar":0.9,"sodium_mg":4}');
select public._seed_food('Sweet potato, boiled', array['sweet potato','shakarkandi'], '100 g', 100, 'g', '{}', '{"calories":76,"carbs":17.7,"protein":1.4,"fat":0.1,"fiber":2.5,"sugar":5.7,"sodium_mg":27}');
select public._seed_food('Spinach, cooked', array['spinach','palak'], '100 g', 100, 'g', '{}', '{"calories":23,"carbs":3.6,"protein":2.9,"fat":0.4,"fiber":2.2,"sugar":0.4,"sodium_mg":70}');
select public._seed_food('Broccoli, cooked', array['broccoli'], '100 g', 100, 'g', '{}', '{"calories":35,"carbs":7.2,"protein":2.4,"fat":0.4,"fiber":3.3,"sugar":1.4,"sodium_mg":41}');
select public._seed_food('Tofu, firm', array['tofu'], '100 g', 100, 'g', '{}', '{"calories":144,"carbs":2.8,"protein":17.3,"fat":8.7,"fiber":2.3,"sugar":0.6,"sodium_mg":14}');
select public._seed_food('Soya chunks, dry', array['soya chunks','soya','meal maker'], '100 g', 100, 'g', '{}', '{"calories":336,"carbs":30,"protein":52,"fat":0.5,"fiber":13,"sugar":5,"sodium_mg":20}');
select public._seed_food('Salmon, cooked', array['salmon'], '100 g', 100, 'g', '{}', '{"calories":208,"carbs":0,"protein":20,"fat":13,"fiber":0,"sugar":0,"saturated_fat":3,"cholesterol_mg":55,"sodium_mg":59}');
select public._seed_food('Tuna, canned in water', array['tuna'], '100 g', 100, 'g', '{}', '{"calories":116,"carbs":0,"protein":25.5,"fat":0.8,"fiber":0,"sugar":0,"sodium_mg":247}');
select public._seed_food('Coffee with milk, no sugar', array['coffee','filter coffee'], 'cup', 240, 'cup', '{"cup": 240, "ml": 1}', '{"calories":30,"carbs":3,"protein":1.5,"fat":1.5,"fiber":0,"sugar":3,"sodium_mg":30}');
select public._seed_food('Tea with milk, no sugar', array['tea','chai'], 'cup', 240, 'cup', '{"cup": 240, "ml": 1}', '{"calories":35,"carbs":4,"protein":1.5,"fat":1.5,"fiber":0,"sugar":4,"sodium_mg":25}');
select public._seed_food('Cola, regular', array['coke','cola','soft drink'], '100 ml', 100, 'ml', '{"ml": 1, "can": 330}', '{"calories":42,"carbs":10.6,"protein":0,"fat":0,"fiber":0,"sugar":10.6,"sodium_mg":4}');
select public._seed_food('Olive oil', array['olive oil'], 'tbsp', 14, 'tbsp', '{"tbsp": 14, "tsp": 5}', '{"calories":884,"carbs":0,"protein":0,"fat":100,"fiber":0,"sugar":0,"saturated_fat":14,"sodium_mg":2}');
select public._seed_food('Cucumber', array['cucumber','kheera'], '100 g', 100, 'g', '{}', '{"calories":15,"carbs":3.6,"protein":0.7,"fat":0.1,"fiber":0.5,"sugar":1.7,"sodium_mg":2}');
select public._seed_food('Tomato', array['tamatar'], '100 g', 100, 'g', '{}', '{"calories":18,"carbs":3.9,"protein":0.9,"fat":0.2,"fiber":1.2,"sugar":2.6,"sodium_mg":5}');
select public._seed_food('Onion', array['pyaz','onions'], '100 g', 100, 'g', '{}', '{"calories":40,"carbs":9.3,"protein":1.1,"fat":0.1,"fiber":1.7,"sugar":4.2,"sodium_mg":4}');
select public._seed_food('Greek yogurt, plain', array['greek yogurt'], '100 g', 100, 'g', '{}', '{"calories":59,"carbs":3.6,"protein":10,"fat":0.4,"fiber":0,"sugar":3.2,"sodium_mg":36}');

drop function if exists public._seed_food(text, text[], text, numeric, text, jsonb, jsonb);

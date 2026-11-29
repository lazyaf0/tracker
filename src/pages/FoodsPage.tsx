import { Bookmark, Camera, Carrot, Loader2, Plus, ScanBarcode, Search, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BarcodeScanner } from "@/components/barcode-scanner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/auth";
import {
  createManualFood,
  getBarcodeProduct,
  isoForLocalDate,
  saveLog,
  searchFoods,
  todayFor
} from "@/lib/api";
import { gramsForPortion } from "@/lib/nutrients";
import { normalizeNutrients, scaleNutrients } from "@/lib/nutrients";
import type { BarcodeProduct, Food, FoodDraft } from "@/lib/types";
import { formatNumber } from "@/lib/utils";

export function FoodsPage() {
  const { profile } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Food | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [barcodeOpen, setBarcodeOpen] = useState(false);
  const today = profile ? todayFor(profile) : new Date().toISOString().slice(0, 10);
  const foodsQuery = useQuery({
    queryKey: ["foods", search],
    queryFn: () => searchFoods(search, 80),
    enabled: Boolean(profile)
  });

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ["foods"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    void queryClient.invalidateQueries({ queryKey: ["summaries"] });
    void queryClient.invalidateQueries({ queryKey: ["recent"] });
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Your ingredients</p>
          <h1 className="mt-1.5 text-[30px] font-semibold tracking-[-0.04em]">Food items</h1>
          <p className="mt-1 text-[13px] text-muted-foreground">Eggs, chapati, dosa, packaged foods — search once, reuse forever.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setBarcodeOpen(true)}>
            <ScanBarcode className="size-4" /> Scan barcode
          </Button>
          <Button onClick={() => setManualOpen(true)}>
            <Plus className="size-4" /> Add food
          </Button>
        </div>
      </header>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="pl-9"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search eggs, chapati, paneer, protein powder…"
          aria-label="Search food items"
        />
      </div>

      {foodsQuery.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => <Skeleton key={index} className="h-44" />)}
        </div>
      ) : foodsQuery.data?.length ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {foodsQuery.data.map((food) => (
            <FoodCard key={food.id} food={food} onAdd={() => setSelected(food)} />
          ))}
        </div>
      ) : (
        <Card className="border-dashed p-10 text-center">
          <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-surface-2 text-muted-foreground">
            <Carrot className="size-5" />
          </div>
          <p className="mt-3 text-[14px] font-medium">{search ? "No matching food items" : "Your food library is empty"}</p>
          <p className="mx-auto mt-1 max-w-sm text-[12px] leading-relaxed text-muted-foreground">
            {search ? "Try a shorter name, or add this ingredient manually." : "Add an ingredient manually or scan a packaged product barcode."}
          </p>
          <Button className="mt-4" onClick={() => setManualOpen(true)}>
            <Plus className="size-4" /> Add manually
          </Button>
        </Card>
      )}

      <PortionSheet
        food={selected}
        date={today}
        onClose={() => setSelected(null)}
        onSaved={(message) => {
          setSelected(null);
          refresh();
          toast(message, "success");
        }}
      />
      <ManualFoodSheet
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        onSaved={() => {
          setManualOpen(false);
          refresh();
          toast("Food item saved. It will appear in your library.", "success");
        }}
      />
      <BarcodeSheet
        open={barcodeOpen}
        date={today}
        onClose={() => setBarcodeOpen(false)}
        onSaved={(message) => {
          setBarcodeOpen(false);
          refresh();
          toast(message, "success");
        }}
      />
    </div>
  );
}

function FoodCard({ food, onAdd }: { food: Food; onAdd: () => void }) {
  const serving = food.serving_name || food.default_unit;
  return (
    <Card className="flex flex-col p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Carrot className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[14px] font-semibold">{food.name}</p>
            <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
              {food.brand || (food.serving_grams ? `1 ${serving} · ${formatNumber(food.serving_grams)} g` : "per 100 g")}
            </p>
          </div>
        </div>
        {food.source === "seed" && <Badge className="border-primary/30 text-primary">Basic</Badge>}
      </div>

      <div className="mt-3 grid grid-cols-4 gap-1.5">
        {[
          ["kcal", Math.round(food.per100g.calories)],
          ["carbs", Math.round(food.per100g.carbs)],
          ["protein", Math.round(food.per100g.protein)],
          ["fat", Math.round(food.per100g.fat)]
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg bg-surface/60 px-1.5 py-1.5 text-center">
            <p className="text-[12px] font-semibold numeric">{value}{label === "kcal" ? "" : "g"}</p>
            <p className="text-[9px] text-muted-foreground">{label}</p>
          </div>
        ))}
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <p className="text-[10px] text-muted-foreground">Values per 100 g</p>
        <Button size="sm" onClick={onAdd}>
          <Plus className="size-3.5" /> Add
        </Button>
      </div>
    </Card>
  );
}

function PortionSheet({
  food,
  date,
  onClose,
  onSaved
}: {
  food: Food | null;
  date: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { toast } = useToast();
  const [quantityText, setQuantityText] = useState("1");
  const [gramsText, setGramsText] = useState("100");
  const [unit, setUnit] = useState(food?.default_unit ?? "g");
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!food) return;
    setUnit(food.default_unit);
    setQuantityText("1");
    setGramsText(String(food.unit_grams?.[food.default_unit] ?? food.serving_grams ?? 100));
    setTouched(false);
  }, [food?.id]);

  if (!food) return null;
  const units = Array.from(new Set([food.default_unit, ...Object.keys(food.unit_grams), "g"]));
  const perUnit = food.unit_grams?.[unit] ?? (unit === "g" ? 1 : food.serving_grams ?? 100);
  const grams = Number(gramsText);
  const quantity = Number(quantityText) || 1;
  const validGrams = Number.isFinite(grams) && grams > 0;
  const showError = touched && !validGrams;
  const scaled = scaleNutrients(food.per100g, validGrams ? grams : 0);

  function changeQuantity(next: string) {
    setQuantityText(next);
    setTouched(true);
    const value = Number(next);
    if (!Number.isFinite(value) || value <= 0) return;
    const nextGrams = gramsForPortion(food!, value, unit) ?? (unit === "g" ? value : food!.serving_grams ?? 100);
    setGramsText(String(Math.round(nextGrams * 10) / 10));
  }

  function changeGrams(next: string) {
    setGramsText(next);
    setTouched(true);
    const value = Number(next);
    if (!Number.isFinite(value) || value <= 0) return;
    if (unit === "g") {
      setQuantityText(String(Math.round(value * 100) / 100));
    } else if (perUnit > 0) {
      setQuantityText(String(Math.round((value / perUnit) * 100) / 100));
    }
  }

  function changeUnit(next: string) {
    setUnit(next);
    const value = Number(gramsText);
    if (!Number.isFinite(value) || value <= 0) return;
    const nextPerUnit = food!.unit_grams?.[next] ?? (next === "g" ? 1 : food!.serving_grams ?? 100);
    setQuantityText(next === "g" ? String(value) : String(Math.round((value / Math.max(1, nextPerUnit)) * 100) / 100));
  }

  async function add() {
    if (!food) return;
    setTouched(true);
    if (!validGrams) {
      toast("Enter a weight greater than 0 g.", "error");
      return;
    }
    setBusy(true);
    try {
      const result = await saveLog({
        raw_input: `${quantityText || 1} ${unit} ${food.name}`,
        logged_at: isoForLocalDate(date),
        local_date: date,
        source: "manual",
        items: [
          {
            food_id: food.id,
            name: food.name,
            brand: food.brand,
            barcode: food.barcode,
            serving_name: food.serving_name,
            serving_grams: food.serving_grams,
            quantity: quantityText ? quantity : 1,
            unit,
            grams: validGrams ? grams : 1,
            per100g: food.per100g,
            unit_grams: food.unit_grams,
            default_unit: food.default_unit,
            aliases: [food.name],
            source: food.source,
            confidence: food.confidence ?? 1
          }
        ]
      });
      onSaved(result.queued ? "Saved offline. It will sync when you reconnect." : `${food.name} added to today.`);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not add this food.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={Boolean(food)}
      onClose={onClose}
      title="Add food item"
      description={`${food.name}${food.brand ? ` · ${food.brand}` : ""}`}
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="label-base" htmlFor="food-quantity">Quantity</label>
            <Input
              id="food-quantity"
              type="text"
              inputMode="decimal"
              value={quantityText}
              onChange={(event) => changeQuantity(event.target.value)}
            />
          </div>
          <div>
            <label className="label-base" htmlFor="food-unit">Unit</label>
            <Select id="food-unit" value={unit} onChange={(event) => changeUnit(event.target.value)}>
              {units.map((name) => <option key={name} value={name}>{name}</option>)}
            </Select>
          </div>
          <div>
            <label className="label-base" htmlFor="food-grams">Weight (g)</label>
            <Input
              id="food-grams"
              type="text"
              inputMode="decimal"
              value={gramsText}
              aria-invalid={showError}
              className={showError ? "border-destructive focus-visible:ring-destructive" : ""}
              onChange={(event) => changeGrams(event.target.value)}
              onBlur={() => setTouched(true)}
            />
            {showError && <p className="mt-1 text-[10px] text-destructive">Enter a weight above 0 g.</p>}
          </div>
        </div>

        <div className="rounded-xl border border-primary/25 bg-primary/[0.06] p-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[11px] text-muted-foreground">Portion</p>
              <p className="text-[20px] font-semibold numeric">{formatNumber(validGrams ? grams : 0)} g</p>
            </div>
            <div className="text-right">
              <p className="text-[22px] font-semibold numeric">{formatNumber(scaled.calories)} kcal</p>
              <p className="text-[10px] text-muted-foreground numeric">
                {formatNumber(scaled.carbs, 1)}c · {formatNumber(scaled.protein, 1)}p · {formatNumber(scaled.fat, 1)}f
              </p>
            </div>
          </div>
        </div>

        <Button className="w-full" onClick={add} disabled={busy || !validGrams}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
          Add to today
        </Button>
      </div>
    </Sheet>
  );
}

function BarcodeSheet({
  open,
  date,
  onClose,
  onSaved
}: {
  open: boolean;
  date: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { toast } = useToast();
  const [code, setCode] = useState("");
  const [product, setProduct] = useState<BarcodeProduct | null>(null);
  const [foodId, setFoodId] = useState<string | null>(null);
  const [grams, setGrams] = useState(100);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);

  async function lookup(nextCode = code) {
    if (!nextCode.trim()) return;
    setBusy(true);
    setProduct(null);
    setFoodId(null);
    try {
      const found = await getBarcodeProduct(nextCode.trim());
      setProduct(found);
      setFoodId(found.food_id ?? null);
      setGrams(found.serving_grams || 100);
      setScanning(false);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Product not found.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function ensureFood(current: BarcodeProduct) {
    if (foodId) return foodId;
    const food = await createManualFood({
      name: current.name,
      brand: current.brand,
      barcode: current.barcode,
      serving_name: current.serving_name || "serving",
      serving_grams: current.serving_grams,
      default_unit: "serving",
      unit_grams: current.serving_grams ? { serving: current.serving_grams } : {},
      per100g: current.per100g,
      source: "openfoodfacts",
      confidence: 0.8,
      aliases: [current.name, current.brand].filter(Boolean) as string[]
    });
    setFoodId(food.id);
    setProduct((value) => (value ? { ...value, food_id: food.id } : value));
    return food.id;
  }

  async function saveToLibrary() {
    if (!product) return;
    setBusy(true);
    try {
      await ensureFood(product);
      toast(`${product.name} saved to your food library.`, "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save this product.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function add() {
    if (!product) return;
    setBusy(true);
    try {
      const id = await ensureFood(product);
      const result = await saveLog({
        raw_input: `${formatNumber(grams)} g ${product.name}`,
        logged_at: isoForLocalDate(date),
        local_date: date,
        source: "barcode",
        items: [
          {
            food_id: id,
            name: product.name,
            brand: product.brand,
            barcode: product.barcode,
            serving_name: product.serving_name,
            serving_grams: product.serving_grams,
            quantity: 1,
            unit: "serving",
            grams,
            per100g: product.per100g,
            unit_grams: product.serving_grams ? { serving: product.serving_grams } : {},
            default_unit: "serving",
            aliases: [product.name, product.brand].filter(Boolean) as string[],
            source: "openfoodfacts",
            confidence: 1
          }
        ]
      });
      onSaved(result.queued ? "Saved offline. It will sync when you reconnect." : `${product.name} added to today.`);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not add this product.", "error");
    } finally {
      setBusy(false);
    }
  }

  const scaled = product ? scaleNutrients(product.per100g, grams) : null;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Scan a food item"
      description="Barcode lookup is for individual packaged ingredients, not whole meals."
    >
      <div className="space-y-4">
        <div className="flex gap-2">
          <Input
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="Enter barcode number"
            inputMode="numeric"
            aria-label="Barcode number"
          />
          <Button onClick={() => void lookup()} disabled={busy || !code.trim()} className="shrink-0">
            {busy ? <Loader2 className="size-4 animate-spin" /> : "Look up"}
          </Button>
        </div>

        <Button variant="outline" className="w-full" onClick={() => setScanning((current) => !current)}>
          {scanning ? <Camera className="size-4" /> : <ScanBarcode className="size-4" />}
          {scanning ? "Stop camera" : "Scan with camera"}
        </Button>

        {scanning && (
          <BarcodeScanner
            onDetected={(value) => {
              setCode(value);
              void lookup(value);
            }}
          />
        )}

        {product && scaled && (
          <div className="rounded-xl border border-primary/25 bg-primary/[0.06] p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[13px] font-semibold">{product.name}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">{product.brand || "Open Food Facts product"}</p>
              </div>
              <Badge className="border-primary/30 text-primary">Found</Badge>
            </div>
            <div className="mt-3 flex items-end gap-3">
              <div className="flex-1">
                <label className="label-base" htmlFor="barcode-grams">Portion (g)</label>
                <ClearableNumber id="barcode-grams" min={1} value={grams} onChange={setGrams} />
              </div>
              <div className="text-right">
                <p className="text-[20px] font-semibold numeric">{formatNumber(scaled.calories)} kcal</p>
                <p className="text-[10px] text-muted-foreground numeric">
                  {formatNumber(scaled.carbs, 1)}c · {formatNumber(scaled.protein, 1)}p · {formatNumber(scaled.fat, 1)}f
                </p>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => void saveToLibrary()} disabled={busy}>
                <Bookmark className="size-4" /> Save to library
              </Button>
              <Button onClick={add} disabled={busy}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                Add to today
              </Button>
            </div>
          </div>
        )}

        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Products are not published automatically. Save one to your library, and an admin can share it with everyone later. Indian packaged-food coverage in Open Food Facts is uneven, so manual entry remains available.
        </p>
      </div>
    </Sheet>
  );
}

function ManualFoodSheet({
  open,
  onClose,
  onSaved
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    name: "",
    brand: "",
    barcode: "",
    servingName: "serving",
    servingGrams: 100,
    calories: 0,
    carbs: 0,
    protein: 0,
    fat: 0,
    fiber: 0,
    sugar: 0,
    sodium_mg: 0,
    aliases: ""
  });

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!form.name.trim()) {
      toast("Give the food a name.", "error");
      return;
    }
    if (form.calories < 0 || form.carbs < 0 || form.protein < 0 || form.fat < 0) {
      toast("Nutrition values cannot be negative.", "error");
      return;
    }
    setBusy(true);
    try {
      const draft: FoodDraft = {
        name: form.name.trim(),
        brand: form.brand.trim() || null,
        barcode: form.barcode.trim() || null,
        serving_name: form.servingName.trim() || "serving",
        serving_grams: form.servingGrams || null,
        default_unit: "serving",
        unit_grams: form.servingGrams ? { serving: form.servingGrams } : {},
        per100g: normalizeNutrients({
          calories: form.calories,
          carbs: form.carbs,
          protein: form.protein,
          fat: form.fat,
          fiber: form.fiber,
          sugar: form.sugar,
          sodium_mg: form.sodium_mg
        }),
        source: "manual",
        confidence: 1,
        aliases: [form.name, ...form.aliases.split(",")].map((alias) => alias.trim()).filter(Boolean)
      };
      await createManualFood(draft);
      onSaved();
      setForm({ name: "", brand: "", barcode: "", servingName: "serving", servingGrams: 100, calories: 0, carbs: 0, protein: 0, fat: 0, fiber: 0, sugar: 0, sodium_mg: 0, aliases: "" });
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save this food.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Add a food item" description="Use values from the nutrition label. Enter macros per 100 g.">
      <form className="space-y-4" onSubmit={submit}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label-base" htmlFor="manual-food-name">Food name</label>
            <Input id="manual-food-name" value={form.name} onChange={(event) => set("name", event.target.value)} placeholder="e.g. Besan chilla" />
          </div>
          <div>
            <label className="label-base" htmlFor="manual-food-brand">Brand (optional)</label>
            <Input id="manual-food-brand" value={form.brand} onChange={(event) => set("brand", event.target.value)} />
          </div>
          <div>
            <label className="label-base" htmlFor="manual-food-barcode">Barcode (optional)</label>
            <Input id="manual-food-barcode" value={form.barcode} onChange={(event) => set("barcode", event.target.value)} inputMode="numeric" />
          </div>
          <div>
            <label className="label-base" htmlFor="manual-serving-name">Serving name</label>
            <Input id="manual-serving-name" value={form.servingName} onChange={(event) => set("servingName", event.target.value)} placeholder="piece / cup / 100 g" />
          </div>
          <div>
            <label className="label-base" htmlFor="manual-serving-grams">Serving size (g)</label>
            <ClearableNumber id="manual-serving-grams" min={1} value={form.servingGrams} onChange={(value) => set("servingGrams", value)} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["calories", "Calories", ""],
            ["carbs", "Carbs", "g"],
            ["protein", "Protein", "g"],
            ["fat", "Fat", "g"],
            ["fiber", "Fiber", "g"],
            ["sugar", "Sugar", "g"],
            ["sodium_mg", "Sodium", "mg"]
          ].map(([key, label, unit]) => (
            <div key={key}>
              <label className="label-base" htmlFor={`manual-${key}`}>{label} {unit && <span className="text-muted-foreground">({unit})</span>}</label>
              <ClearableNumber
                id={`manual-${key}`}
                min={0}
                value={form[key as keyof typeof form] as number}
                onChange={(value) => set(key as keyof typeof form, value as never)}
              />
            </div>
          ))}
        </div>

        <div>
          <label className="label-base" htmlFor="manual-aliases">Other names (comma separated)</label>
          <Input id="manual-aliases" value={form.aliases} onChange={(event) => set("aliases", event.target.value)} placeholder="chilla, besan pancake" />
          <p className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">
            <Sparkles className="size-3" /> These help the app remember your wording next time.
          </p>
        </div>

        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
          Save food item
        </Button>
      </form>
    </Sheet>
  );
}

function ClearableNumber({
  id,
  value,
  onChange,
  min = 0
}: {
  id: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
}) {
  const [text, setText] = useState(value ? String(value) : "");
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setText(value ? String(value) : "");
  }, [value]);

  return (
    <Input
      id={id}
      type="text"
      inputMode="decimal"
      value={text}
      placeholder="0"
      onFocus={() => { focused.current = true; }}
      onChange={(event) => {
        const next = event.target.value;
        setText(next);
        const parsed = Number(next);
        onChange(next.trim() && Number.isFinite(parsed) ? parsed : 0);
      }}
      onBlur={() => {
        focused.current = false;
        const parsed = Number(text);
        if (!text.trim() || !Number.isFinite(parsed)) {
          setText(value ? String(value) : "");
        } else {
          const bounded = Math.max(min, parsed);
          setText(String(bounded));
          onChange(bounded);
        }
      }}
    />
  );
}

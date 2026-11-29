import {
  ArrowRight,
  Bookmark,
  Carrot,
  Check,
  Dumbbell,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  ScanBarcode,
  Search,
  Sparkles,
  Trash2,
  UtensilsCrossed
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BarcodeScanner } from "@/components/barcode-scanner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import {
  addExercise,
  createManualFood,
  getBarcodeProduct,
  getDashboard,
  getRecentEntries,
  getSavedMeals,
  logSavedMeal,
  parseMealText,
  saveLog,
  searchFoods
} from "@/lib/api";
import { EMPTY_NUTRIENTS, type Food, type LogEntry, type ParseItem, type Profile, type SaveLogItem } from "@/lib/types";
import { normalizeNutrients, scaleNutrients } from "@/lib/nutrients";
import { totalsForItems } from "@/lib/parser";
import { formatNumber } from "@/lib/utils";
import { addDaysKey, localDateToIso, timeLabel } from "@/lib/date";
import { errorMessage } from "@/lib/errors";

type Tab = "describe" | "saved" | "foods" | "exercise" | "barcode" | "manual";
type EditableItem = ParseItem & { gramsText: string; proteinText: string; originalName: string };

const tabs: Array<{ id: Tab; label: string; icon: typeof Sparkles }> = [
  { id: "describe", label: "Describe", icon: Sparkles },
  { id: "saved", label: "Saved Meals", icon: Bookmark },
  { id: "foods", label: "Saved Foods", icon: Carrot },
  { id: "exercise", label: "Exercise", icon: Dumbbell },
  { id: "barcode", label: "Barcode", icon: ScanBarcode },
  { id: "manual", label: "Manual", icon: UtensilsCrossed }
];

const suggestions = [
  "2 eggs and 3 chapatis",
  "100g high-protein paneer",
  "1 scoop whey with milk",
  "50g atta and 1 bowl dal"
];

export function AddLogSheet({
  open,
  onClose,
  date,
  profile,
  onSaved
}: {
  open: boolean;
  onClose: () => void;
  date: string;
  profile: Profile;
  onSaved: () => void;
}) {
  const [tab, setTab] = useState<Tab>("describe");
  const [stack, setStack] = useState<SaveLogItem[]>([]);
  const [stackTime, setStackTime] = useState(() => new Date().toTimeString().slice(0, 5));
  const [stackBusy, setStackBusy] = useState(false);
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const stackCalories = useMemo(
    () => stack.reduce((total, item) => total + scaleNutrients(item.per100g ?? EMPTY_NUTRIENTS, item.grams).calories, 0),
    [stack]
  );

  function addToStack(item: SaveLogItem) {
    setStack((current) => [...current, item]);
    toast(`${item.name} added to the stack.`, "success");
  }

  async function logStack() {
    if (!stack.length) return;
    setStackBusy(true);
    try {
      const result = await saveLog({
        raw_input: stack.map((item) => item.name).join(", "),
        logged_at: localDateToIso(date, stackTime || "12:00"),
        local_date: date,
        source: "manual",
        items: stack
      });
      setStack([]);
      finish(result.queued ? "Saved offline. It will sync when you reconnect." : `${stack.length} foods added to your day.`);
    } catch (error) {
      toast(errorMessage(error, "Could not save the food stack."), "error");
    } finally {
      setStackBusy(false);
    }
  }

  function finish(message: string) {
    setStack([]);
    toast(message, "success");
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    void queryClient.invalidateQueries({ queryKey: ["summaries"] });
    void queryClient.invalidateQueries({ queryKey: ["recent"] });
    void queryClient.invalidateQueries({ queryKey: ["saved-meals"] });
    onSaved();
    onClose();
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Add to your day"
      description={date}
      className="sm:max-w-3xl"
    >
      <div className="no-scrollbar -mx-1 mb-5 flex gap-1 overflow-x-auto pb-1">
        {tabs.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors ${
                tab === item.id
                  ? "border-primary/40 bg-primary/10 text-primary"
                  : "border-transparent text-muted-foreground hover:bg-surface hover:text-foreground"
              }`}
            >
              <Icon className="size-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === "describe" && <DescribeTab date={date} profile={profile} onSaved={finish} />}
      {tab === "saved" && <SavedTab date={date} onSaved={finish} />}
      {tab === "foods" && <SavedFoodsTab onAdd={addToStack} />}
      {tab === "exercise" && <ExerciseTab date={date} onSaved={finish} />}
      {tab === "barcode" && <BarcodeTab onAdd={addToStack} />}
      {tab === "manual" && <ManualTab date={date} onSaved={finish} />}

      {stack.length > 0 && (
        <FoodStackTray
          items={stack}
          calories={stackCalories}
          time={stackTime}
          onTime={setStackTime}
          onRemove={(index) => setStack((current) => current.filter((_, itemIndex) => itemIndex !== index))}
          onLog={() => void logStack()}
          busy={stackBusy}
        />
      )}
    </Sheet>
  );
}

function DescribeTab({ date, profile, onSaved }: { date: string; profile: Profile; onSaved: (message: string) => void }) {
  const { toast } = useToast();
  const [text, setText] = useState("");
  const [items, setItems] = useState<EditableItem[] | null>(null);
  const [provider, setProvider] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState<number | null>(null);
  const [mealTime, setMealTime] = useState(() => new Date().toTimeString().slice(0, 5));

  const totals = useMemo(() => (items ? totalsForItems(items) : null), [items]);

  function editable(item: ParseItem): EditableItem {
    const scaled = scaleNutrients(item.per100g, item.grams);
    return {
      ...item,
      gramsText: String(Math.round(item.grams)),
      proteinText: String(Number(scaled.protein.toFixed(1))),
      originalName: item.name
    };
  }

  async function analyze() {
    if (!text.trim()) return;
    setBusy(true);
    setItems(null);
    try {
      const response = await parseMealText(text.trim(), profile.timezone, date);
      if (!response.items.length) {
        toast("Could not find any food in that. Try naming each item on a new line.", "error");
        return;
      }
      setItems(response.items.map(editable));
      setProvider(response.provider ?? null);
    } catch (error) {
      toast(errorMessage(error, "Could not analyze that meal."), "error");
    } finally {
      setBusy(false);
    }
  }

  function setGramsText(index: number, gramsText: string) {
    setItems((current) =>
      (current ?? []).map((item, itemIndex) => {
        if (itemIndex !== index) return item;
        const grams = Number(gramsText);
        if (!gramsText.trim() || !Number.isFinite(grams) || grams <= 0) {
          return { ...item, gramsText };
        }
        const scaled = scaleNutrients(item.per100g, grams);
        return {
          ...item,
          gramsText,
          grams,
          proteinText: String(Number(scaled.protein.toFixed(1)))
        };
      })
    );
  }

  function normalizeGrams(index: number) {
    setItems((current) =>
      (current ?? []).map((item, itemIndex) => {
        if (itemIndex !== index) return item;
        const grams = Number(item.gramsText);
        const safe = Number.isFinite(grams) && grams >= 1 ? grams : Math.max(1, item.grams);
        return {
          ...item,
          grams: safe,
          gramsText: String(Math.round(safe)),
          proteinText: String(Number(scaleNutrients(item.per100g, safe).protein.toFixed(1)))
        };
      })
    );
  }

  function setProteinText(index: number, proteinText: string) {
    setItems((current) =>
      (current ?? []).map((item, itemIndex) => {
        if (itemIndex !== index) return item;
        const protein = Number(proteinText);
        if (!proteinText.trim() || !Number.isFinite(protein) || protein < 0 || item.grams <= 0) {
          return { ...item, proteinText };
        }
        return {
          ...item,
          proteinText,
          per100g: { ...item.per100g, protein: (protein * 100) / item.grams }
        };
      })
    );
  }

  function normalizeProtein(index: number) {
    setItems((current) =>
      (current ?? []).map((item, itemIndex) => {
        if (itemIndex !== index) return item;
        return {
          ...item,
          proteinText: String(Number(scaleNutrients(item.per100g, item.grams).protein.toFixed(1)))
        };
      })
    );
  }

  async function refetchItem(index: number) {
    const item = items?.[index];
    if (!item || !item.name.trim() || refreshing !== null) return;
    if (item.name.trim() === item.originalName.trim()) return;
    setRefreshing(index);
    try {
      const response = await parseMealText(
        `${Math.round(item.grams)} g ${item.name.trim()}`,
        profile.timezone,
        date
      );
      const match = response.items[0];
      if (!match) {
        toast("That name did not match a food. You can edit the macros manually.", "error");
        return;
      }
      setItems((current) =>
        (current ?? []).map((row, itemIndex) => {
          if (itemIndex !== index) return row;
          return {
            ...row,
            food_id: match.food_id,
            per100g: match.per100g,
            unit_grams: match.unit_grams,
            default_unit: match.default_unit,
            aliases: match.aliases,
            state: match.state,
            confidence: match.confidence,
            matched: match.matched,
            originalName: row.name,
            proteinText: String(Number(scaleNutrients(match.per100g, row.grams).protein.toFixed(1)))
          };
        })
      );
      toast(match.matched ? "Updated from your food memory." : "Updated with a fresh AI estimate.", "success");
    } catch (error) {
      toast(errorMessage(error, "Could not look that food up."), "error");
    } finally {
      setRefreshing(null);
    }
  }

  async function save() {
    if (!items?.length) return;
    if (refreshing !== null) {
      toast("Wait for the updated food values first.", "error");
      return;
    }
    setSaving(true);
    try {
      const result = await saveLog({
        raw_input: text.trim(),
        logged_at: localDateToIso(date, mealTime || "12:00"),
        local_date: date,
        source: "ai",
        items: items.map((item) => ({
          food_id: item.food_id,
          name: item.name,
          brand: item.brand,
          quantity: item.quantity,
          unit: item.unit,
          grams: item.grams,
          state: item.state,
          per100g: item.per100g,
          unit_grams: item.unit_grams,
          default_unit: item.default_unit,
          aliases: item.aliases,
          source: "ai",
          confidence: item.confidence
        }))
      });
      onSaved(result.queued ? "Saved offline. It will sync when you reconnect." : "Added to your day.");
    } catch (error) {
      toast(errorMessage(error, "Could not save this entry."), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <Textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="What did you eat? e.g. 3 boiled eggs, 2 chapatis and a glass of milk"
          className="min-h-28 bg-surface/60 text-[15px]"
          autoFocus
        />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {suggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => setText(suggestion)}
              className="rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-primary/30 hover:text-foreground"
            >
              {suggestion}
            </button>
          ))}
        </div>
      </div>

      {!items ? (
        <Button onClick={analyze} disabled={busy || !text.trim()} size="lg" className="w-full">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          {busy ? "Reading your meal…" : "Analyze meal"}
        </Button>
      ) : (
        <>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[12px] font-semibold">{items.length} items found</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Review the portions before saving{provider ? ` · ${provider}` : ""}.
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setItems(null)}>
              Edit text
            </Button>
          </div>

          <div className="space-y-2">
            {items.map((item, index) => {
              const scaled = scaleNutrients(item.per100g, item.grams);
              return (
                <div key={index} className="rounded-xl border border-border bg-surface/50 p-3">
                  <div className="flex items-start gap-2">
                    <Input
                      value={item.name}
                      onChange={(event) =>
                        setItems((current) =>
                          (current ?? []).map((row, itemIndex) =>
                            itemIndex === index ? { ...row, name: event.target.value } : row
                          )
                        )
                      }
                      onBlur={() => void refetchItem(index)}
                      aria-label="Food name"
                      className="h-8 min-w-0 flex-1 text-[13px] font-semibold"
                    />
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Refresh food values"
                      onClick={() => void refetchItem(index)}
                      disabled={refreshing !== null}
                    >
                      <RefreshCw className={`size-3.5 ${refreshing === index ? "animate-spin" : ""}`} />
                    </Button>
                    <button
                      type="button"
                      aria-label={`Remove ${item.name}`}
                      onClick={() => setItems((current) => (current ?? []).filter((_, itemIndex) => itemIndex !== index))}
                      className="flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] text-muted-foreground">
                      {formatNumber(item.quantity, 2)} {item.unit} · {formatNumber(scaled.calories)} kcal
                    </span>
                    {item.confidence < 0.65 && <Badge className="border-amber-400/30 text-amber-300">Check this</Badge>}
                    {item.matched && <Badge className="border-primary/30 text-primary">Remembered</Badge>}
                  </div>
                  <div className="mt-2.5 grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                    <div>
                      <label className="label-base" htmlFor={`grams-${index}`}>Weight (g)</label>
                      <Input
                        id={`grams-${index}`}
                        type="text"
                        inputMode="decimal"
                        value={item.gramsText}
                        onChange={(event) => setGramsText(index, event.target.value)}
                        onBlur={() => normalizeGrams(index)}
                        className="h-8 text-[12px]"
                      />
                    </div>
                    <div>
                      <label className="label-base" htmlFor={`protein-${index}`}>Protein (g)</label>
                      <Input
                        id={`protein-${index}`}
                        type="text"
                        inputMode="decimal"
                        value={item.proteinText}
                        onChange={(event) => setProteinText(index, event.target.value)}
                        onBlur={() => normalizeProtein(index)}
                        className="h-8 text-[12px]"
                      />
                    </div>
                    <span className="pb-1.5 text-[10px] text-muted-foreground numeric">
                      {formatNumber(scaled.carbs, 1)}c · {formatNumber(scaled.protein, 1)}p · {formatNumber(scaled.fat, 1)}f
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {totals && (
            <div className="flex items-center justify-between rounded-xl border border-primary/20 bg-primary/[0.06] px-4 py-3">
              <div>
                <p className="text-[10px] uppercase tracking-[0.16em] text-primary">This entry</p>
                <p className="mt-0.5 text-[22px] font-semibold leading-none numeric">{formatNumber(totals.calories)} kcal</p>
              </div>
              <p className="text-right text-[11px] leading-relaxed text-muted-foreground numeric">
                {formatNumber(totals.carbs, 1)}g carbs<br />
                {formatNumber(totals.protein, 1)}g protein<br />
                {formatNumber(totals.fat, 1)}g fat
              </p>
            </div>
          )}

          <div className="flex items-center gap-3 rounded-xl border border-border bg-surface/40 px-3 py-2.5">
            <label className="text-[10px] uppercase tracking-wide text-muted-foreground" htmlFor="meal-time">Time eaten</label>
            <Input
              id="meal-time"
              type="time"
              value={mealTime}
              onChange={(event) => setMealTime(event.target.value)}
              className="h-8 w-32 text-[12px]"
            />
            <span className="ml-auto text-[10px] text-muted-foreground">{formatNumber(items.length)} items</span>
          </div>

          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setItems(null)}>
              Start over
            </Button>
            <Button className="flex-[1.4]" onClick={save} disabled={saving || !items.length}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
              {saving ? "Saving…" : "Add to day"}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

function SavedFoodsTab({ onAdd }: { onAdd: (item: SaveLogItem) => void }) {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Food | null>(null);
  const [quantityText, setQuantityText] = useState("1");
  const [gramsText, setGramsText] = useState("100");
  const [touched, setTouched] = useState(false);
  const foodsQuery = useQuery({ queryKey: ["foods", search], queryFn: () => searchFoods(search, 40) });

  const perUnit = selected ? selected.unit_grams?.[selected.default_unit] ?? selected.serving_grams ?? 100 : 100;
  const grams = Number(gramsText);
  const validGrams = Number.isFinite(grams) && grams > 0;

  useEffect(() => {
    if (!selected) return;
    setQuantityText("1");
    setGramsText(String(perUnit));
    setTouched(false);
  }, [selected?.id]);

  function add() {
    setTouched(true);
    if (!selected || !validGrams) return;
    onAdd({
      food_id: selected.id,
      name: selected.name,
      brand: selected.brand,
      barcode: selected.barcode,
      serving_name: selected.serving_name,
      serving_grams: selected.serving_grams,
      quantity: Math.max(1, Number(quantityText) || 1),
      unit: selected.default_unit || "serving",
      grams,
      per100g: selected.per100g,
      unit_grams: selected.unit_grams,
      default_unit: selected.default_unit,
      aliases: [selected.name],
      source: selected.source,
      confidence: selected.confidence ?? undefined
    });
    setSelected(null);
  }

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search saved foods, ingredients, barcodes…" className="pl-9" />
      </div>

      {selected ? (
        <div className="rounded-xl border border-primary/25 bg-primary/[0.055] p-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold">{selected.name}</p>
              <p className="mt-0.5 text-[10px] text-muted-foreground">
                {formatNumber(selected.per100g.calories)} kcal/100g · {selected.serving_name || selected.default_unit}
              </p>
            </div>
            <button type="button" className="text-[11px] text-muted-foreground hover:text-foreground" onClick={() => setSelected(null)}>Cancel</button>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="space-y-1.5">
              <span className="label-base">Quantity</span>
              <Input
                type="text"
                inputMode="decimal"
                value={quantityText}
                onChange={(event) => {
                  const next = event.target.value;
                  setQuantityText(next);
                  const value = Number(next);
                  if (Number.isFinite(value) && value > 0) setGramsText(String(Math.round(value * perUnit)));
                }}
              />
            </label>
            <label className="space-y-1.5">
              <span className="label-base">Weight (g)</span>
              <Input
                type="text"
                inputMode="decimal"
                value={gramsText}
                aria-invalid={touched && !validGrams}
                className={touched && !validGrams ? "border-destructive focus-visible:ring-destructive" : ""}
                onChange={(event) => {
                  const next = event.target.value;
                  setGramsText(next);
                  setTouched(true);
                  const value = Number(next);
                  if (Number.isFinite(value) && value > 0 && perUnit > 0) setQuantityText(String(Math.round((value / perUnit) * 100) / 100));
                }}
                onBlur={() => setTouched(true)}
              />
              {touched && !validGrams && <span className="text-[10px] text-destructive">Enter a weight above 0 g.</span>}
            </label>
          </div>
          <div className="mt-2 flex items-center justify-between">
            <p className="text-[10px] text-muted-foreground">
              {formatNumber(scaleNutrients(selected.per100g, validGrams ? grams : 0).calories)} kcal · {formatNumber(scaleNutrients(selected.per100g, validGrams ? grams : 0).protein, 1)}g protein
            </p>
            <Button size="sm" onClick={add} disabled={!validGrams}><Plus className="size-3.5" /> Add to stack</Button>
          </div>
        </div>
      ) : null}

      {foodsQuery.isLoading ? (
        <p className="py-6 text-center text-[12px] text-muted-foreground">Searching your food library…</p>
      ) : foodsQuery.data?.length ? (
        <div className="space-y-1.5">
          {foodsQuery.data.map((food) => (
            <button
              key={food.id}
              type="button"
              onClick={() => setSelected(food)}
              className="flex w-full items-center gap-3 rounded-xl border border-border bg-surface/40 p-3 text-left transition-colors hover:border-primary/25"
            >
              <span className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-primary"><Carrot className="size-3.5" /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-medium">{food.name}</span>
                <span className="mt-0.5 block truncate text-[10px] text-muted-foreground">
                  {food.brand ? `${food.brand} · ` : ""}{formatNumber(food.per100g.calories)} kcal/100g · {food.serving_name || food.default_unit}
                </span>
              </span>
              <Plus className="size-4 text-muted-foreground" />
            </button>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border px-4 py-6 text-center">
          <p className="text-[12px] font-medium">No saved foods found</p>
          <p className="mt-1 text-[11px] text-muted-foreground">Add a food from the Food items page or create it in Manual.</p>
        </div>
      )}
    </div>
  );
}

function BarcodeTab({ onAdd }: { onAdd: (item: SaveLogItem) => void }) {
  const { toast } = useToast();
  const [code, setCode] = useState("");
  const [product, setProduct] = useState<Awaited<ReturnType<typeof getBarcodeProduct>> | null>(null);
  const [gramsText, setGramsText] = useState("100");
  const [touched, setTouched] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const grams = Number(gramsText);
  const validGrams = Number.isFinite(grams) && grams > 0;

  async function lookup(raw = code) {
    const value = raw.trim();
    if (!value) return;
    setBusy(true);
    try {
      const found = await getBarcodeProduct(value);
      setProduct(found);
      setCode(found.barcode || value);
      setGramsText(String(found.serving_grams ?? 100));
      setTouched(false);
    } catch (error) {
      toast(errorMessage(error, "Could not find that barcode."), "error");
    } finally {
      setBusy(false);
    }
  }

  function add() {
    setTouched(true);
    if (!product || !validGrams) return;
    onAdd({
      food_id: product.food_id ?? null,
      name: product.name,
      brand: product.brand,
      barcode: product.barcode,
      serving_name: product.serving_name,
      serving_grams: product.serving_grams,
      quantity: 1,
      unit: "serving",
      grams: Math.max(1, grams),
      per100g: product.per100g,
      unit_grams: product.serving_grams ? { serving: product.serving_grams } : {},
      default_unit: "serving",
      aliases: [product.name],
      source: "openfoodfacts",
      confidence: 0.8
    });
    setProduct(null);
  }

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-border bg-surface/40 p-3.5 text-[11px] leading-relaxed text-muted-foreground">
        Scan a packaged ingredient, then add it to the stack. Barcodes are for individual foods, not an entire meal.
      </div>
      <div className="flex gap-2">
        <Input value={code} onChange={(event) => setCode(event.target.value)} placeholder="Barcode number" inputMode="numeric" />
        <Button variant="outline" onClick={() => setScanning((current) => !current)}>
          <ScanBarcode className="size-4" /> {scanning ? "Stop" : "Scan"}
        </Button>
        <Button onClick={() => void lookup()} disabled={busy || !code.trim()}>{busy ? <Loader2 className="size-4 animate-spin" /> : "Look up"}</Button>
      </div>
      {scanning && <BarcodeScanner onDetected={(value) => { setScanning(false); void lookup(value); }} />}

      {product && (
        <div className="rounded-xl border border-primary/25 bg-primary/[0.055] p-3.5">
          <p className="text-[13px] font-semibold">{product.name}</p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">{product.brand || product.barcode} · {formatNumber(product.per100g.calories)} kcal/100g</p>
          <div className="mt-3 flex items-end gap-2">
            <label className="flex-1 space-y-1.5">
              <span className="label-base">Weight (g)</span>
              <Input
                type="text"
                inputMode="decimal"
                value={gramsText}
                aria-invalid={touched && !validGrams}
                className={touched && !validGrams ? "border-destructive focus-visible:ring-destructive" : ""}
                onChange={(event) => { setGramsText(event.target.value); setTouched(true); }}
                onBlur={() => setTouched(true)}
              />
              {touched && !validGrams && <span className="text-[10px] text-destructive">Enter a weight above 0 g.</span>}
            </label>
            <Button onClick={add} disabled={!validGrams}><Plus className="size-3.5" /> Add to stack</Button>
          </div>
          <p className="mt-2 text-[10px] text-muted-foreground">Save it from Food items if you want it in your library.</p>
        </div>
      )}
    </div>
  );
}

function FoodStackTray({
  items,
  calories,
  time,
  onTime,
  onRemove,
  onLog,
  busy
}: {
  items: SaveLogItem[];
  calories: number;
  time: string;
  onTime: (value: string) => void;
  onRemove: (index: number) => void;
  onLog: () => void;
  busy: boolean;
}) {
  return (
    <div className="sticky bottom-0 mt-5 rounded-xl border border-primary/25 bg-card/95 p-3 shadow-lg backdrop-blur">
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-primary">Food stack · {items.length}</p>
        <p className="text-[11px] font-semibold numeric">{formatNumber(calories)} kcal</p>
      </div>
      <div className="mt-2 max-h-32 space-y-1 overflow-y-auto">
        {items.map((item, index) => (
          <div key={`${item.name}-${index}`} className="flex items-center gap-2 text-[10px] text-muted-foreground">
            <span className="min-w-0 flex-1 truncate">{item.name} · {formatNumber(item.grams)}g</span>
            <button type="button" onClick={() => onRemove(index)} aria-label={`Remove ${item.name}`} className="text-muted-foreground hover:text-destructive">
              <Trash2 className="size-3" />
            </button>
          </div>
        ))}
      </div>
      <div className="mt-2.5 flex items-center gap-2">
        <Input type="time" value={time} onChange={(event) => onTime(event.target.value)} className="h-8 w-28 text-[11px]" aria-label="Time eaten" />
        <Button className="flex-1" size="sm" onClick={onLog} disabled={busy}>
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
          {busy ? "Logging…" : `Log ${items.length} food${items.length === 1 ? "" : "s"}`}
        </Button>
      </div>
    </div>
  );
}

function ManualTab({ date, onSaved }: { date: string; onSaved: (message: string) => void }) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [servingName, setServingName] = useState("1 serving");
  const [servingGrams, setServingGrams] = useState(100);
  const [state, setState] = useState("");
  const [per100g, setPer100g] = useState({ ...EMPTY_NUTRIENTS });
  const [mealTime, setMealTime] = useState(() => new Date().toTimeString().slice(0, 5));
  const [busy, setBusy] = useState(false);

  function update(key: keyof typeof per100g, value: number) {
    setPer100g((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    if (per100g.calories <= 0) {
      toast("Add calories per 100 g first.", "error");
      return;
    }
    setBusy(true);
    try {
      const food = await createManualFood({
        name: name.trim(),
        serving_name: servingName,
        serving_grams: servingGrams,
        default_unit: "serving",
        unit_grams: servingGrams > 0 ? { serving: servingGrams } : {},
        per100g: normalizeNutrients(per100g),
        aliases: [name.trim()]
      });
      const result = await saveLog({
        raw_input: `${servingName} ${name.trim()}`,
        logged_at: localDateToIso(date, mealTime || "12:00"),
        local_date: date,
        source: "manual",
        items: [
          {
            food_id: food.id,
            name: food.name,
            quantity: 1,
            unit: "serving",
            grams: servingGrams,
            state: state || null,
            per100g: food.per100g,
            unit_grams: food.unit_grams,
            default_unit: food.default_unit,
            aliases: [food.name],
            confidence: 1
          }
        ]
      });
      onSaved(result.queued ? "Saved offline. It will sync when you reconnect." : "Food saved and added to your day.");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save the food.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="rounded-xl border border-border bg-surface/40 p-3.5 text-[12px] leading-relaxed text-muted-foreground">
        Nutrition labels usually show values per 100 g. Enter those here once; we&apos;ll remember the food for next time.
      </div>
      <div>
        <label className="label-base" htmlFor="manual-name">Food name</label>
        <Input id="manual-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Amul high-protein paneer" required />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label-base" htmlFor="serving-name">Serving label</label>
          <Input id="serving-name" value={servingName} onChange={(event) => setServingName(event.target.value)} placeholder="1 block" />
        </div>
        <div>
          <label className="label-base" htmlFor="serving-grams">Serving weight (g)</label>
          <ClearableNumber id="serving-grams" value={servingGrams} onChange={setServingGrams} />
        </div>
      </div>
      <div>
        <label className="label-base" htmlFor="manual-state">State (optional)</label>
        <Select id="manual-state" value={state} onChange={(event) => setState(event.target.value)}>
          <option value="">As eaten</option>
          <option value="raw">Raw</option>
          <option value="cooked">Cooked</option>
          <option value="boiled">Boiled</option>
          <option value="grilled">Grilled</option>
          <option value="fried">Fried</option>
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["calories", "Calories", "kcal"],
          ["carbs", "Carbs", "g"],
          ["protein", "Protein", "g"],
          ["fat", "Fat", "g"]
        ].map(([key, label, unit]) => (
          <div key={key}>
            <label className="label-base" htmlFor={`nutrient-${key}`}>{label} / 100g</label>
            <ClearableNumber
              id={`nutrient-${key}`}
              value={per100g[key as keyof typeof per100g]}
              onChange={(value) => update(key as keyof typeof per100g, value)}
            />
            <span className="mt-1 block text-right text-[10px] text-muted-foreground">{unit}</span>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label-base" htmlFor="fiber">Fibre / 100g</label>
          <ClearableNumber id="fiber" value={per100g.fiber} onChange={(value) => update("fiber", value)} />
        </div>
        <div>
          <label className="label-base" htmlFor="sugar">Sugar / 100g</label>
          <ClearableNumber id="sugar" value={per100g.sugar} onChange={(value) => update("sugar", value)} />
        </div>
      </div>
      <div>
        <label className="label-base" htmlFor="manual-time">Time eaten</label>
        <Input id="manual-time" type="time" value={mealTime} onChange={(event) => setMealTime(event.target.value)} className="h-9 w-40" />
      </div>
      <Button type="submit" className="w-full" size="lg" disabled={busy}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
        {busy ? "Saving…" : "Save food and add"}
      </Button>
    </form>
  );
}

function SavedTab({ date, onSaved }: { date: string; onSaved: (message: string) => void }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [mealTime, setMealTime] = useState(() => new Date().toTimeString().slice(0, 5));
  const savedQuery = useQuery({ queryKey: ["saved-meals"], queryFn: () => getSavedMeals() });
  const recentQuery = useQuery({ queryKey: ["recent", 6], queryFn: () => getRecentEntries(6) });

  async function logMeal(mealId: string) {
    const meal = savedQuery.data?.find((item) => item.id === mealId);
    if (!meal) return;
    setBusy(mealId);
    try {
      const result = await logSavedMeal(meal, date, localDateToIso(date, mealTime || "12:00"));
      onSaved(result.queued ? "Saved offline. It will sync when you reconnect." : "Saved meal added to your day.");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not log the saved meal.", "error");
    } finally {
      setBusy(null);
    }
  }

  async function copyYesterday() {
    setBusy("yesterday");
    try {
      const yesterday = await getDashboard(addDaysKey(date, -1));
      const items = yesterday.entries.flatMap((entry) =>
        entry.items.map((item) => ({
          food_id: item.food_id,
          name: item.name,
          quantity: item.quantity,
          unit: item.unit,
          grams: item.grams,
          state: item.state,
          per100g: item.food_id
            ? undefined
            : scaleNutrients(normalizeNutrients(item.nutrients), 100 / Math.max(1, item.grams)),
          aliases: [item.name]
        }))
      );
      if (!items.length) {
        toast("There is nothing logged yesterday to copy.", "error");
        return;
      }
      const result = await saveLog({
        raw_input: "Copy of yesterday",
        logged_at: localDateToIso(date, mealTime || "12:00"),
        local_date: date,
        source: "repeat",
        items
      });
      onSaved(result.queued ? "Saved offline. It will sync when you reconnect." : "Yesterday's meals copied.");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not copy yesterday.", "error");
    } finally {
      setBusy(null);
    }
  }

  async function repeatEntry(entry: LogEntry) {
    setBusy(entry.id);
    try {
      const result = await saveLog({
        raw_input: entry.raw_input || "Repeated entry",
        logged_at: localDateToIso(date, mealTime || "12:00"),
        local_date: date,
        source: "repeat",
        items: entry.items.map((item) => ({
          food_id: item.food_id,
          name: item.name,
          quantity: item.quantity,
          unit: item.unit,
          grams: item.grams,
          state: item.state,
          per100g: item.food_id ? undefined : scaleNutrients(normalizeNutrients(item.nutrients), 100 / Math.max(1, item.grams)),
          aliases: [item.name]
        }))
      });
      onSaved(result.queued ? "Saved offline. It will sync when you reconnect." : "Entry repeated.");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not repeat the entry.", "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 rounded-xl border border-border bg-surface/40 px-3 py-2.5">
        <label className="text-[10px] uppercase tracking-wide text-muted-foreground" htmlFor="saved-time">Time eaten</label>
        <Input id="saved-time" type="time" value={mealTime} onChange={(event) => setMealTime(event.target.value)} className="h-8 w-32 text-[12px]" />
      </div>

      <Button variant="outline" className="w-full" onClick={copyYesterday} disabled={busy !== null}>
        {busy === "yesterday" ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}
        Copy everything from yesterday
      </Button>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Saved meals</p>
          <span className="text-[10px] text-muted-foreground">{savedQuery.data?.length ?? 0}</span>
        </div>
        {savedQuery.isLoading ? (
          <p className="py-6 text-center text-[12px] text-muted-foreground">Loading saved meals…</p>
        ) : savedQuery.data?.length ? (
          <div className="space-y-2">
            {savedQuery.data.map((meal) => {
              const calories = meal.items.reduce(
                (sum, item) => sum + scaleNutrients(normalizeNutrients(item.food.per100g), item.grams).calories,
                0
              );
              return (
                <div key={meal.id} className="flex items-center gap-3 rounded-xl border border-border bg-surface/40 p-3">
                  <div className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Bookmark className="size-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold">{meal.name}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {meal.items.length} items · {formatNumber(calories)} kcal
                    </p>
                  </div>
                  <Button size="sm" onClick={() => logMeal(meal.id)} disabled={busy !== null}>
                    {busy === meal.id ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
                    Log
                  </Button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border px-4 py-6 text-center">
            <p className="text-[12px] font-medium">No saved meals yet</p>
            <p className="mt-1 text-[11px] text-muted-foreground">Tap any entry and choose Save as meal to build your library.</p>
          </div>
        )}
      </section>

      <section>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Repeat recent</p>
        {recentQuery.data?.length ? (
          <div className="space-y-2">
            {recentQuery.data.map((entry) => (
              <div key={entry.id} className="flex items-center gap-3 rounded-xl border border-border p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-medium">{entry.raw_input || "Entry"}</p>
                  <p className="mt-0.5 text-[10px] text-muted-foreground">
                    {timeLabel(entry.logged_at)} · {entry.local_date}
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => repeatEntry(entry)} disabled={busy !== null}>
                  {busy === entry.id ? <Loader2 className="size-3.5 animate-spin" /> : <ArrowRight className="size-3.5" />}
                  Repeat
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[12px] text-muted-foreground">Recent entries will appear here.</p>
        )}
      </section>
    </div>
  );
}

function ClearableNumber({
  id,
  value,
  onChange,
  placeholder
}: {
  id?: string;
  value: number;
  onChange: (value: number) => void;
  placeholder?: string;
}) {
  const [text, setText] = useState(value ? String(value) : "");

  useEffect(() => {
    if (document.activeElement?.id !== id) setText(value ? String(value) : "");
  }, [value, id]);

  return (
    <Input
      id={id}
      type="text"
      inputMode="decimal"
      value={text}
      placeholder={placeholder ?? "0"}
      onChange={(event) => {
        setText(event.target.value);
        const parsed = Number(event.target.value);
        onChange(Number.isFinite(parsed) ? parsed : 0);
      }}
      onBlur={() => setText(value ? String(value) : "")}
    />
  );
}

function ExerciseTab({ date, onSaved }: { date: string; onSaved: (message: string) => void }) {
  const { toast } = useToast();
  const [name, setName] = useState("Walk");
  const [minutes, setMinutes] = useState(30);
  const [calories, setCalories] = useState(150);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await addExercise(date, name.trim() || "Exercise", minutes, calories);
      onSaved("Exercise added to your day.");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not add exercise.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="rounded-xl border border-border bg-surface/40 p-3.5 text-[12px] leading-relaxed text-muted-foreground">
        Exercise adds calories back to your daily budget. Only add movement you want to eat back.
      </div>
      <div>
        <label className="label-base" htmlFor="exercise-name">Activity</label>
        <Select id="exercise-name" value={name} onChange={(event) => setName(event.target.value)}>
          {["Walk", "Run", "Cycling", "Gym", "Yoga", "Swimming", "Cricket", "Badminton", "Other"].map((item) => (
            <option key={item}>{item}</option>
          ))}
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label-base" htmlFor="exercise-minutes">Minutes</label>
          <ClearableNumber id="exercise-minutes" value={minutes} onChange={setMinutes} />
        </div>
        <div>
          <label className="label-base" htmlFor="exercise-calories">Calories burned</label>
          <ClearableNumber id="exercise-calories" value={calories} onChange={setCalories} />
        </div>
      </div>
      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
        <Minus className="size-3" /> Estimate: about {Math.round(minutes * 5)} kcal for an average walk. Adjust as needed.
      </div>
      <Button type="submit" className="w-full" size="lg" disabled={busy}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Dumbbell className="size-4" />}
        {busy ? "Saving…" : "Add exercise"}
      </Button>
    </form>
  );
}

import type { IScannerControls } from "@zxing/browser";
import {
  ArrowRight,
  Bookmark,
  Camera,
  Check,
  Dumbbell,
  Loader2,
  Minus,
  Plus,
  ScanBarcode,
  Sparkles,
  Trash2,
  UtensilsCrossed
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
  isoForLocalDate,
  logSavedMeal,
  parseMealText,
  saveLog
} from "@/lib/api";
import { EMPTY_NUTRIENTS, type BarcodeProduct, type LogEntry, type ParseItem, type Profile } from "@/lib/types";
import { normalizeNutrients, scaleNutrients } from "@/lib/nutrients";
import { totalsForItems } from "@/lib/parser";
import { formatNumber } from "@/lib/utils";
import { addDaysKey, timeLabel } from "@/lib/date";

type Tab = "describe" | "manual" | "barcode" | "saved" | "exercise";

const tabs: Array<{ id: Tab; label: string; icon: typeof Sparkles }> = [
  { id: "describe", label: "Describe", icon: Sparkles },
  { id: "manual", label: "Manual", icon: UtensilsCrossed },
  { id: "barcode", label: "Barcode", icon: ScanBarcode },
  { id: "saved", label: "Saved", icon: Bookmark },
  { id: "exercise", label: "Exercise", icon: Dumbbell }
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
  const queryClient = useQueryClient();
  const { toast } = useToast();

  function finish(message: string) {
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
      {tab === "manual" && <ManualTab date={date} onSaved={finish} />}
      {tab === "barcode" && <BarcodeTab date={date} onSaved={finish} />}
      {tab === "saved" && <SavedTab date={date} onSaved={finish} />}
      {tab === "exercise" && <ExerciseTab date={date} onSaved={finish} />}
    </Sheet>
  );
}

function DescribeTab({ date, profile, onSaved }: { date: string; profile: Profile; onSaved: (message: string) => void }) {
  const { toast } = useToast();
  const [text, setText] = useState("");
  const [items, setItems] = useState<ParseItem[] | null>(null);
  const [provider, setProvider] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  const totals = useMemo(() => (items ? totalsForItems(items) : null), [items]);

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
      setItems(response.items);
      setProvider(response.provider ?? null);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not analyze that meal.", "error");
    } finally {
      setBusy(false);
    }
  }

  function setGrams(index: number, grams: number) {
    setItems((current) =>
      (current ?? []).map((item, itemIndex) => (itemIndex === index ? { ...item, grams: Math.max(1, grams) } : item))
    );
  }

  async function save() {
    if (!items?.length) return;
    setSaving(true);
    try {
      const result = await saveLog({
        raw_input: text.trim(),
        logged_at: isoForLocalDate(date),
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
      toast(error instanceof Error ? error.message : "Could not save this entry.", "error");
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
                <div key={`${item.name}-${index}`} className="rounded-xl border border-border bg-surface/50 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-[13px] font-semibold">{item.name}</p>
                        {item.confidence < 0.65 && <Badge className="border-amber-400/30 text-amber-300">Check this</Badge>}
                        {item.matched && <Badge className="border-primary/30 text-primary">Remembered</Badge>}
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {formatNumber(item.quantity, 2)} {item.unit} · {formatNumber(scaled.calories)} kcal
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${item.name}`}
                      onClick={() => setItems((current) => (current ?? []).filter((_, itemIndex) => itemIndex !== index))}
                      className="flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                  <div className="mt-2.5 flex items-center gap-3">
                    <label className="text-[10px] uppercase tracking-wide text-muted-foreground" htmlFor={`grams-${index}`}>
                      Weight (g)
                    </label>
                    <Input
                      id={`grams-${index}`}
                      type="number"
                      min={1}
                      value={Math.round(item.grams)}
                      onChange={(event) => setGrams(index, Number(event.target.value))}
                      className="h-8 w-24 text-[12px]"
                    />
                    <span className="ml-auto text-[10px] text-muted-foreground numeric">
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

function ManualTab({ date, onSaved }: { date: string; onSaved: (message: string) => void }) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [servingName, setServingName] = useState("1 serving");
  const [servingGrams, setServingGrams] = useState(100);
  const [state, setState] = useState("");
  const [per100g, setPer100g] = useState({ ...EMPTY_NUTRIENTS });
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
        logged_at: isoForLocalDate(date),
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
          <Input id="serving-grams" type="number" min={1} value={servingGrams} onChange={(event) => setServingGrams(Number(event.target.value))} />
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
            <Input
              id={`nutrient-${key}`}
              type="number"
              min={0}
              step={key === "calories" ? 1 : 0.1}
              value={per100g[key as keyof typeof per100g]}
              onChange={(event) => update(key as keyof typeof per100g, Number(event.target.value))}
            />
            <span className="mt-1 block text-right text-[10px] text-muted-foreground">{unit}</span>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label-base" htmlFor="fiber">Fibre / 100g</label>
          <Input id="fiber" type="number" min={0} step={0.1} value={per100g.fiber} onChange={(event) => update("fiber", Number(event.target.value))} />
        </div>
        <div>
          <label className="label-base" htmlFor="sugar">Sugar / 100g</label>
          <Input id="sugar" type="number" min={0} step={0.1} value={per100g.sugar} onChange={(event) => update("sugar", Number(event.target.value))} />
        </div>
      </div>
      <Button type="submit" className="w-full" size="lg" disabled={busy}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
        {busy ? "Saving…" : "Save food and add"}
      </Button>
    </form>
  );
}

function BarcodeTab({ date, onSaved }: { date: string; onSaved: (message: string) => void }) {
  const { toast } = useToast();
  const [code, setCode] = useState("");
  const [product, setProduct] = useState<BarcodeProduct | null>(null);
  const [grams, setGrams] = useState(100);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);

  async function lookup(nextCode = code) {
    if (!nextCode.trim()) return;
    setBusy(true);
    setProduct(null);
    try {
      const found = await getBarcodeProduct(nextCode.trim());
      setProduct(found);
      setGrams(found.serving_grams || 100);
      setScanning(false);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Product not found.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!product) return;
    setBusy(true);
    try {
      const result = await saveLog({
        raw_input: product.name,
        logged_at: isoForLocalDate(date),
        local_date: date,
        source: "barcode",
        items: [
          {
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
      onSaved(result.queued ? "Saved offline. It will sync when you reconnect." : "Product added to your day.");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not add the product.", "error");
    } finally {
      setBusy(false);
    }
  }

  const scaled = product ? scaleNutrients(product.per100g, grams) : null;

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Input value={code} onChange={(event) => setCode(event.target.value)} placeholder="Enter barcode number" inputMode="numeric" />
        <Button onClick={() => lookup()} disabled={busy || !code.trim()} className="shrink-0">
          {busy ? <Loader2 className="size-4 animate-spin" /> : "Look up"}
        </Button>
      </div>
      <Button variant="outline" className="w-full" onClick={() => setScanning((current) => !current)}>
        <Camera className="size-4" /> {scanning ? "Stop camera" : "Scan with camera"}
      </Button>

      {scanning && (
        <BarcodeScanner
          onDetected={(value) => {
            setCode(value);
            void lookup(value);
          }}
          onError={(message) => {
            setScanning(false);
            toast(message, "error");
          }}
        />
      )}

      {product && scaled && (
        <div className="rounded-xl border border-primary/25 bg-primary/[0.06] p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[13px] font-semibold">{product.name}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">{product.brand || "Barcode product"}</p>
            </div>
            <Badge className="border-primary/30 text-primary">Found</Badge>
          </div>
          <div className="mt-3 flex items-end gap-3">
            <div className="flex-1">
              <label className="label-base" htmlFor="barcode-grams">Portion (g)</label>
              <Input id="barcode-grams" type="number" min={1} value={grams} onChange={(event) => setGrams(Number(event.target.value))} />
            </div>
            <div className="text-right">
              <p className="text-[20px] font-semibold numeric">{formatNumber(scaled.calories)} kcal</p>
              <p className="text-[10px] text-muted-foreground numeric">
                {formatNumber(scaled.carbs, 1)}c · {formatNumber(scaled.protein, 1)}p · {formatNumber(scaled.fat, 1)}f
              </p>
            </div>
          </div>
          <Button className="mt-3 w-full" onClick={save} disabled={busy}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
            Add product
          </Button>
        </div>
      )}

      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Barcode data comes from Open Food Facts. Indian packaged foods have uneven coverage, so manual entry is a good fallback.
      </p>
    </div>
  );
}

function BarcodeScanner({ onDetected, onError }: { onDetected: (code: string) => void; onError: (message: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const detectedRef = useRef(onDetected);
  const errorRef = useRef(onError);
  const [starting, setStarting] = useState(true);
  detectedRef.current = onDetected;
  errorRef.current = onError;

  useEffect(() => {
    let cancelled = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      errorRef.current("Camera access is not available in this browser.");
      return;
    }
    void (async () => {
      try {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        if (cancelled) return;
        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromConstraints(
          { video: { facingMode: { ideal: "environment" } } },
          videoRef.current ?? undefined,
          (result) => {
            if (result) {
              controlsRef.current?.stop();
              detectedRef.current(result.getText());
            }
          }
        );
        if (cancelled) {
          controls.stop();
        } else {
          controlsRef.current = controls;
          setStarting(false);
        }
      } catch (error) {
        if (!cancelled) errorRef.current(error instanceof Error ? error.message : "Could not start the camera.");
      }
    })();
    return () => {
      cancelled = true;
      controlsRef.current?.stop();
    };
  }, []);

  return (
    <div className="relative overflow-hidden rounded-xl border border-border bg-black">
      <video ref={videoRef} className="aspect-[4/3] w-full object-cover" muted playsInline />
      {starting && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-[12px] text-white">
          <Loader2 className="mr-2 size-4 animate-spin" /> Starting camera…
        </div>
      )}
      <div className="pointer-events-none absolute inset-[18%] rounded-xl border-2 border-primary/70" />
    </div>
  );
}

function SavedTab({ date, onSaved }: { date: string; onSaved: (message: string) => void }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const savedQuery = useQuery({ queryKey: ["saved-meals"], queryFn: () => getSavedMeals() });
  const recentQuery = useQuery({ queryKey: ["recent", 6], queryFn: () => getRecentEntries(6) });

  async function logMeal(mealId: string) {
    const meal = savedQuery.data?.find((item) => item.id === mealId);
    if (!meal) return;
    setBusy(mealId);
    try {
      const result = await logSavedMeal(meal, date, isoForLocalDate(date));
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
        logged_at: isoForLocalDate(date),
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
        logged_at: isoForLocalDate(date),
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
          <Input id="exercise-minutes" type="number" min={1} value={minutes} onChange={(event) => setMinutes(Number(event.target.value))} />
        </div>
        <div>
          <label className="label-base" htmlFor="exercise-calories">Calories burned</label>
          <Input id="exercise-calories" type="number" min={1} value={calories} onChange={(event) => setCalories(Number(event.target.value))} />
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

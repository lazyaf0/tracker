import { Bookmark, Globe2, Loader2, Plus, RefreshCw, Sparkles, Trash2, UtensilsCrossed } from "lucide-react";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/auth";
import {
  createSavedMeal,
  deleteSavedMeal,
  getSavedMeals,
  isoForLocalDate,
  logSavedMeal,
  parseMealText,
  todayFor
} from "@/lib/api";
import { normalizeNutrients, scaleNutrients } from "@/lib/nutrients";
import { totalsForItems } from "@/lib/parser";
import type { ParseItem, Profile, SaveLogItem } from "@/lib/types";
import { formatNumber } from "@/lib/utils";

type EditableItem = ParseItem & { gramsText: string; proteinText: string; originalName: string };

export function SavedPage() {
  const { profile } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const today = profile ? todayFor(profile) : new Date().toISOString().slice(0, 10);
  const mealsQuery = useQuery({ queryKey: ["saved-meals"], queryFn: () => getSavedMeals(), enabled: Boolean(profile) });

  async function logMeal(id: string) {
    const meal = mealsQuery.data?.find((item) => item.id === id);
    if (!meal || !profile) return;
    setBusy(id);
    try {
      const result = await logSavedMeal(meal, today, isoForLocalDate(today));
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["summaries"] });
      toast(result.queued ? "Saved offline. It will sync later." : `${meal.name} added to today.`, "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not log the meal.", "error");
    } finally {
      setBusy(null);
    }
  }

  async function remove(id: string, name: string) {
    if (!window.confirm(`Delete "${name}"?`)) return;
    setBusy(id);
    try {
      await deleteSavedMeal(id);
      void queryClient.invalidateQueries({ queryKey: ["saved-meals"] });
      toast("Saved meal deleted.", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not delete the meal.", "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Your library</p>
          <h1 className="mt-1.5 text-[30px] font-semibold tracking-[-0.04em]">Saved meals</h1>
          <p className="mt-1 text-[13px] text-muted-foreground">Repeat a whole meal in one tap — ingredient macros stay separate.</p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="size-4" /> Create meal
        </Button>
      </header>

      {mealsQuery.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-48" />)}
        </div>
      ) : mealsQuery.data?.length ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {mealsQuery.data.map((meal) => {
            const nutrients = meal.items.reduce(
              (acc, item) => {
                const scaled = scaleNutrients(normalizeNutrients(item.food.per100g), item.grams);
                acc.calories += scaled.calories;
                acc.carbs += scaled.carbs;
                acc.protein += scaled.protein;
                acc.fat += scaled.fat;
                return acc;
              },
              { calories: 0, carbs: 0, protein: 0, fat: 0 }
            );
            const mine = meal.user_id === profile?.id;
            return (
              <Card key={meal.id} className="flex flex-col p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                      {meal.is_public ? <Globe2 className="size-4" /> : <Bookmark className="size-4" />}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-semibold">{meal.name}</p>
                      <p className="mt-0.5 text-[10px] text-muted-foreground">{meal.items.length} ingredients</p>
                    </div>
                  </div>
                  <Badge className={meal.is_public ? "border-primary/30 text-primary" : ""}>{meal.is_public ? "Shared" : "Private"}</Badge>
                </div>

                <div className="mt-3 grid grid-cols-4 gap-1.5">
                  {[
                    ["kcal", Math.round(nutrients.calories)],
                    ["carbs", Math.round(nutrients.carbs)],
                    ["protein", Math.round(nutrients.protein)],
                    ["fat", Math.round(nutrients.fat)]
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-lg bg-surface/60 px-1.5 py-1.5 text-center">
                      <p className="text-[12px] font-semibold numeric">{value}{label === "kcal" ? "" : "g"}</p>
                      <p className="text-[9px] text-muted-foreground">{label}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-3 flex-1 space-y-1">
                  {meal.items.slice(0, 4).map((item) => (
                    <div key={item.id} className="flex items-center justify-between gap-3 text-[10px] text-muted-foreground">
                      <span className="truncate">{item.food.name} · {formatNumber(item.grams)}g</span>
                      <span className="shrink-0 numeric">{formatNumber(scaleNutrients(normalizeNutrients(item.food.per100g), item.grams).calories)}</span>
                    </div>
                  ))}
                  {meal.items.length > 4 && <p className="text-[10px] text-muted-foreground">+{meal.items.length - 4} more</p>}
                </div>

                <div className="mt-4 flex gap-2">
                  <Button size="sm" className="flex-1" onClick={() => logMeal(meal.id)} disabled={busy !== null}>
                    <Plus className="size-3.5" /> {busy === meal.id ? "Adding…" : "Log today"}
                  </Button>
                  {mine && (
                    <Button size="icon-sm" variant="ghost" aria-label={`Delete ${meal.name}`} onClick={() => remove(meal.id, meal.name)} disabled={busy !== null}>
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="border-dashed p-10 text-center">
          <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-surface-2 text-muted-foreground">
            <UtensilsCrossed className="size-5" />
          </div>
          <p className="mt-3 text-[14px] font-medium">Build your first saved meal</p>
          <p className="mx-auto mt-1 max-w-sm text-[12px] leading-relaxed text-muted-foreground">
            Describe the meal once. The AI estimates each ingredient, you can correct it, and it stays here for next time.
          </p>
          <Button className="mt-4" onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" /> Create a meal
          </Button>
        </Card>
      )}

      {profile && (
        <CustomMealSheet
          open={createOpen}
          profile={profile}
          date={today}
          onClose={() => setCreateOpen(false)}
          onSaved={() => {
            setCreateOpen(false);
            void queryClient.invalidateQueries({ queryKey: ["saved-meals"] });
            toast("Saved meal created.", "success");
          }}
        />
      )}
    </div>
  );
}

function CustomMealSheet({
  open,
  profile,
  date,
  onClose,
  onSaved
}: {
  open: boolean;
  profile: Profile;
  date: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [items, setItems] = useState<EditableItem[]>([]);
  const [provider, setProvider] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  function editable(item: ParseItem): EditableItem {
    return {
      ...item,
      gramsText: String(Math.round(item.grams)),
      proteinText: proteinText(item),
      originalName: item.name
    };
  }

  async function analyze() {
    if (!text.trim()) {
      toast("Describe the meal first.", "error");
      return;
    }
    setBusy(true);
    try {
      const result = await parseMealText(text, profile.timezone, date);
      setItems(result.items.map(editable));
      setProvider(result.provider ?? null);
      if (!name.trim()) setName(text.trim().split(/[/,\n]/)[0].slice(0, 50));
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not analyse the meal.", "error");
    } finally {
      setBusy(false);
    }
  }

  function updateItem(index: number, patch: Partial<EditableItem>) {
    setItems((current) => current.map((item, position) => (position === index ? { ...item, ...patch } : item)));
  }

  function setGrams(index: number, next: string) {
    const value = Number(next);
    setItems((current) =>
      current.map((item, position) => {
        if (position !== index) return item;
        if (!next.trim() || !Number.isFinite(value) || value <= 0) return { ...item, gramsText: next };
        return { ...item, gramsText: next, grams: value, proteinText: proteinText({ ...item, grams: value }) };
      })
    );
  }

  function normalizeGrams(index: number) {
    setItems((current) =>
      current.map((item, position) => (position === index && (!item.gramsText.trim() || item.grams <= 0)
        ? { ...item, grams: 1, gramsText: "1", proteinText: proteinText({ ...item, grams: 1 }) }
        : item))
    );
  }

  function setProtein(index: number, next: string) {
    const value = Number(next);
    setItems((current) =>
      current.map((item, position) => {
        if (position !== index) return item;
        if (!next.trim() || !Number.isFinite(value) || value < 0 || item.grams <= 0) return { ...item, proteinText: next };
        return { ...item, proteinText: next, per100g: { ...item.per100g, protein: (value * 100) / item.grams } };
      })
    );
  }

  function normalizeProtein(index: number) {
    setItems((current) =>
      current.map((item, position) => (position === index
        ? { ...item, proteinText: proteinText(item) }
        : item))
    );
  }

  async function refetchItem(index: number) {
    const item = items[index];
    if (!item || !item.name.trim() || item.grams <= 0) return;
    setRefreshing(index);
    try {
      const result = await parseMealText(`${item.grams} g ${item.name}`, profile.timezone, date, { fresh: true });
      const next = result.items[0];
      if (next) {
        updateItem(index, {
          ...next,
          quantity: item.quantity,
          unit: item.unit,
          grams: item.grams,
          gramsText: item.gramsText,
          proteinText: proteinText(next),
          originalName: next.name
        });
        setProvider(result.provider ?? null);
        toast(next.matched ? "Updated from your food cache." : "Updated with an AI estimate.", "success");
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not refresh this item.", "error");
    } finally {
      setRefreshing(null);
    }
  }

  async function save() {
    if (!name.trim()) {
      toast("Give the meal a name.", "error");
      return;
    }
    if (!items.length) {
      toast("Analyse at least one ingredient first.", "error");
      return;
    }
    setSaving(true);
    try {
      const payload: SaveLogItem[] = items.map((item) => ({
        food_id: item.food_id ?? null,
        name: item.name,
        brand: item.brand,
        barcode: null,
        serving_name: null,
        serving_grams: null,
        quantity: item.quantity,
        unit: item.unit,
        grams: item.grams,
        state: item.state,
        per100g: item.per100g,
        unit_grams: item.unit_grams,
        default_unit: item.default_unit,
        aliases: item.aliases,
        source: item.matched ? "manual" : "ai",
        confidence: item.confidence
      }));
      await createSavedMeal(name.trim(), payload);
      setName("");
      setText("");
      setItems([]);
      setProvider(null);
      onSaved();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save the meal.", "error");
    } finally {
      setSaving(false);
    }
  }

  const totals = totalsForItems(items);

  return (
    <Sheet open={open} onClose={onClose} title="Create a saved meal" description="Describe the whole meal. AI will estimate each ingredient, then you can correct it.">
      <div className="space-y-4">
        <div>
          <label className="label-base" htmlFor="saved-meal-name">Meal name</label>
          <Input id="saved-meal-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Sunday breakfast" />
        </div>
        <div>
          <label className="label-base" htmlFor="saved-meal-text">What is in it?</label>
          <Textarea
            id="saved-meal-text"
            rows={3}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="3 eggs, 2 chapatis, 1 bowl dal…"
          />
        </div>
        <Button variant="outline" className="w-full" onClick={() => void analyze()} disabled={busy}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          {busy ? "Analysing…" : items.length ? "Analyse again" : "Analyse with AI"}
        </Button>

        {items.length > 0 && (
          <div className="space-y-2">
            {items.map((item, index) => {
              const scaled = scaleNutrients(item.per100g, item.grams);
              return (
                <div key={index} className="rounded-xl border border-border bg-surface/40 p-3">
                  <div className="flex items-start gap-2">
                    <Input
                      value={item.name}
                      onChange={(event) => updateItem(index, { name: event.target.value })}
                      onBlur={() => {
                        if (item.name.trim() && item.name.trim() !== item.originalName) void refetchItem(index);
                      }}
                      aria-label={`Ingredient ${index + 1} name`}
                    />
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Refresh this ingredient"
                      onClick={() => void refetchItem(index)}
                      disabled={refreshing === index}
                    >
                      {refreshing === index ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
                    </Button>
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label="Remove ingredient"
                      onClick={() => setItems((current) => current.filter((_, position) => position !== index))}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                  <p className="mt-2 text-[10px] text-muted-foreground">
                    {formatNumber(item.quantity, 2)} {item.unit} · {formatNumber(scaled.calories)} kcal ·{" "}
                    {formatNumber(scaled.carbs, 1)}c · {formatNumber(scaled.protein, 1)}p · {formatNumber(scaled.fat, 1)}f
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <div>
                      <label className="label-base text-[10px]">Weight (g)</label>
                      <Input
                        inputMode="decimal"
                        value={item.gramsText}
                        onChange={(event) => setGrams(index, event.target.value)}
                        onBlur={() => normalizeGrams(index)}
                      />
                    </div>
                    <div>
                      <label className="label-base text-[10px]">Protein (g)</label>
                      <Input
                        inputMode="decimal"
                        value={item.proteinText}
                        onChange={(event) => setProtein(index, event.target.value)}
                        onBlur={() => normalizeProtein(index)}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
            <div className="flex items-center justify-between rounded-xl bg-surface/60 px-3 py-2 text-[12px] font-semibold">
              <span>{formatNumber(totals.calories)} kcal</span>
              <span className="text-muted-foreground numeric">
                {formatNumber(totals.carbs, 1)}c · {formatNumber(totals.protein, 1)}p · {formatNumber(totals.fat, 1)}f
              </span>
            </div>
            {provider && <p className="text-[10px] text-muted-foreground">Parsed by {provider}. Verify before saving.</p>}
          </div>
        )}

        <Button className="w-full" onClick={() => void save()} disabled={saving || !items.length || !name.trim()}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Bookmark className="size-4" />}
          {saving ? "Saving…" : "Save meal"}
        </Button>
      </div>
    </Sheet>
  );
}

function proteinText(item: ParseItem) {
  const value = (item.per100g.protein * item.grams) / 100;
  return String(Math.round(value * 10) / 10);
}

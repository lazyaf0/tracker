import { BookmarkPlus, Flame, Share2, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/auth";
import { deleteLog, isoForLocalDate, publishEntry, saveEntryAsMeal, saveLog, todayFor } from "@/lib/api";
import { normalizeNutrients, scaleNutrients, sumNutrients, healthAnalysis, netCarbs } from "@/lib/nutrients";
import { timeLabel } from "@/lib/date";
import { formatNumber, percent } from "@/lib/utils";
import type { Goals, LogEntry, LogItem, Nutrients } from "@/lib/types";

function itemNutrients(item: LogItem): Nutrients {
  const stored = item.nutrients;
  if (stored && Number(stored.calories) > 0) return normalizeNutrients(stored);
  return normalizeNutrients({
    calories: item.calories,
    carbs: item.carbs,
    protein: item.protein,
    fat: item.fat,
    fiber: item.fiber,
    sugar: item.sugar,
    sodium_mg: item.sodium_mg
  });
}

export function EntryDetailSheet({
  entry,
  goals,
  open,
  onClose,
  timezone
}: {
  entry: LogEntry | null;
  goals: Goals | null;
  open: boolean;
  onClose: () => void;
  timezone: string;
}) {
  const { profile } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [mealName, setMealName] = useState("");
  const [showMealForm, setShowMealForm] = useState(false);
  const [busy, setBusy] = useState(false);

  const total = useMemo(
    () => sumNutrients((entry?.items ?? []).map(itemNutrients)),
    [entry]
  );

  if (!entry) return null;
  const activeEntry = entry;

  function invalidate() {
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    void queryClient.invalidateQueries({ queryKey: ["recent"] });
    void queryClient.invalidateQueries({ queryKey: ["summaries"] });
  }

  async function remove() {
    if (!window.confirm("Delete this entry? This cannot be undone.")) return;
    setBusy(true);
    try {
      await deleteLog(activeEntry.id);
      invalidate();
      toast("Entry deleted.", "success");
      onClose();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not delete the entry.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function saveMeal() {
    if (!mealName.trim()) return;
    setBusy(true);
    try {
      await saveEntryAsMeal(activeEntry.id, mealName.trim());
      void queryClient.invalidateQueries({ queryKey: ["saved-meals"] });
      toast("Saved for next time.", "success");
      setShowMealForm(false);
      setMealName("");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not save the meal.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function repeat() {
    if (!profile) return;
    const today = todayFor(profile);
    setBusy(true);
    try {
      const result = await saveLog({
        raw_input: activeEntry.raw_input || "Repeated entry",
        logged_at: isoForLocalDate(today),
        local_date: today,
        source: "repeat",
        items: activeEntry.items.map((item) => ({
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
      });
      invalidate();
      toast(result.queued ? "Saved offline. It will sync when you reconnect." : "Entry repeated today.", "success");
      onClose();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not repeat the entry.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    setBusy(true);
    try {
      await publishEntry(activeEntry.id, activeEntry.raw_input || "Shared meal");
      void queryClient.invalidateQueries({ queryKey: ["recent"] });
      toast("Published to everyone's saved meals.", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not publish the entry.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Entry details" description={entry.raw_input ?? undefined}>
      <div className="space-y-5 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge>{entry.local_date}</Badge>
          <Badge>{timeLabel(entry.logged_at, timezone)}</Badge>
          <Badge className="capitalize">{entry.source.replace("_", " ")}</Badge>
        </div>

        <div className="rounded-xl border border-border bg-surface/60 p-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">Calories</p>
              <p className="mt-1 text-[32px] font-semibold leading-none numeric">{formatNumber(total.calories)}</p>
            </div>
            <p className="text-[12px] text-muted-foreground">
              {goals ? `${Math.round(percent(total.calories, goals.calories))}% of daily target` : "kcal"}
            </p>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2">
            {[
              ["Carbs", total.carbs, "text-[hsl(210_85%_72%)]"],
              ["Protein", total.protein, "text-[hsl(330_80%_76%)]"],
              ["Fat", total.fat, "text-[hsl(35_90%_68%)]"]
            ].map(([label, value, tone]) => (
              <div key={label} className="rounded-lg bg-background/70 px-2.5 py-2">
                <p className={`text-[15px] font-semibold numeric ${tone}`}>{formatNumber(Number(value), 1)}g</p>
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
              </div>
            ))}
          </div>
        </div>

        <section>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Items</p>
          <div className="divide-y divide-border rounded-xl border border-border">
            {entry.items.map((item) => {
              const nutrients = itemNutrients(item);
              return (
                <div key={item.id} className="flex items-center justify-between gap-3 px-3.5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium">{item.name}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {formatNumber(item.quantity, 2)} {item.unit} · {formatNumber(item.grams, 0)}g
                      {item.state ? ` · ${item.state}` : ""}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[13px] font-semibold numeric">{formatNumber(nutrients.calories)} kcal</p>
                    <p className="text-[10px] text-muted-foreground numeric">
                      {formatNumber(nutrients.carbs, 1)}c · {formatNumber(nutrients.protein, 1)}p · {formatNumber(nutrients.fat, 1)}f
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl border border-border bg-surface/40 p-4">
          <div className="flex items-start gap-2.5">
            <Flame className="mt-0.5 size-4 shrink-0 text-orange-500 dark:text-orange-300" />
            <div>
              <p className="text-[12px] font-semibold">Health analysis</p>
              <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                {healthAnalysis(total, goals ?? undefined)}
              </p>
            </div>
          </div>
        </section>

        <section>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Nutritional information</p>
          <div className="overflow-hidden rounded-xl border border-border">
            <table className="w-full text-[12px]">
              <tbody className="divide-y divide-border">
                {nutritionRows(total).map(([label, value, strong]) => (
                  <tr key={label} className={strong ? "bg-surface/50" : ""}>
                    <td className={`px-3.5 py-2 ${strong ? "font-semibold" : "text-muted-foreground"}`}>{label}</td>
                    <td className={`px-3.5 py-2 text-right numeric ${strong ? "font-semibold" : ""}`}>{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
            Values are estimated from your food database and AI parsing. They are a guide, not a lab measurement.
          </p>
        </section>

        {showMealForm ? (
          <div className="rounded-xl border border-primary/25 bg-primary/[0.06] p-3.5">
            <p className="text-[12px] font-semibold">Name this saved meal</p>
            <div className="mt-2 flex gap-2">
              <Input
                value={mealName}
                onChange={(event) => setMealName(event.target.value)}
                placeholder="e.g. Sunday breakfast"
                autoFocus
              />
              <Button onClick={saveMeal} disabled={busy || !mealName.trim()} className="shrink-0">
                Save
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              onClick={() => setShowMealForm(true)}
            >
              <BookmarkPlus className="size-4" /> Save as meal
            </Button>
            {profile?.role === "admin" ? (
              <Button variant="outline" onClick={share} disabled={busy}>
                <Share2 className="size-4" /> Share entry
              </Button>
            ) : (
              <Button variant="outline" onClick={repeat} disabled={busy}>
                <Share2 className="size-4" /> Repeat today
              </Button>
            )}
            <Button variant="ghost" className="col-span-2 text-destructive hover:text-destructive" onClick={remove} disabled={busy}>
              <Trash2 className="size-4" /> Delete entry
            </Button>
          </div>
        )}

      </div>
    </Sheet>
  );
}

function nutritionRows(nutrients: Nutrients): Array<[string, string, boolean?]> {
  const grams = (value: number) => `${formatNumber(value, 1)} g`;
  return [
    ["Calories", `${formatNumber(nutrients.calories)} kcal`, true],
    ["Total carbohydrates", grams(nutrients.carbs), true],
    ["Dietary fibre", grams(nutrients.fiber)],
    ["Sugar", grams(nutrients.sugar)],
    ["Added sugars", grams(nutrients.added_sugar)],
    ["Sugar alcohols", grams(nutrients.sugar_alcohol)],
    ["Net carbs", grams(netCarbs(nutrients))],
    ["Protein", grams(nutrients.protein), true],
    ["Total fat", grams(nutrients.fat), true],
    ["Saturated fat", grams(nutrients.saturated_fat)],
    ["Trans fat", grams(nutrients.trans_fat)],
    ["Polyunsaturated fat", grams(nutrients.polyunsaturated_fat)],
    ["Monounsaturated fat", grams(nutrients.monounsaturated_fat)],
    ["Cholesterol", `${formatNumber(nutrients.cholesterol_mg)} mg`],
    ["Sodium", `${formatNumber(nutrients.sodium_mg)} mg`],
    ["Calcium", `${formatNumber(nutrients.calcium_mg)} mg`],
    ["Iron", `${formatNumber(nutrients.iron_mg, 1)} mg`],
    ["Potassium", `${formatNumber(nutrients.potassium_mg)} mg`],
    ["Vitamin A", `${formatNumber(nutrients.vitamin_a_iu)} IU`],
    ["Vitamin C", `${formatNumber(nutrients.vitamin_c_mg, 1)} mg`],
    ["Vitamin D", `${formatNumber(nutrients.vitamin_d_iu)} IU`]
  ];
}

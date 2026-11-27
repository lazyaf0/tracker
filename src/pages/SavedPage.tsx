import { Bookmark, Globe2, Plus, Trash2, UtensilsCrossed } from "lucide-react";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/auth";
import { deleteSavedMeal, getSavedMeals, isoForLocalDate, logSavedMeal, todayFor } from "@/lib/api";
import { normalizeNutrients, scaleNutrients } from "@/lib/nutrients";
import { formatNumber } from "@/lib/utils";

export function SavedPage() {
  const { profile } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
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
        <Button variant="outline" onClick={() => navigate("/")}>
          <Plus className="size-4" /> Log something new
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
            Log a meal normally, open it, and tap “Save as meal”. Next time it is one tap.
          </p>
          <Button className="mt-4" onClick={() => navigate("/")}>Go to today</Button>
        </Card>
      )}
    </div>
  );
}

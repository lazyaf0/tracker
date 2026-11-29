import { Scale, Trash2, TrendingDown, TrendingUp } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/auth";
import { deleteWeight, getDailySummaries, getGoals, getWeights, saveWeight, todayFor } from "@/lib/api";
import { addDaysKey, formatDateKey } from "@/lib/date";
import { errorMessage } from "@/lib/errors";
import { formatNumber, percent, todayIso } from "@/lib/utils";
import type { WeightLog } from "@/lib/types";

export function ProgressPage() {
  const { profile } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const today = profile ? todayFor(profile) : todayIso().slice(0, 10);
  const [weight, setWeight] = useState("");
  const [weightDate, setWeightDate] = useState(today);
  const [attempted, setAttempted] = useState(false);
  const weightInvalid = attempted && (!Number(weight) || Number(weight) < 20 || Number(weight) > 300);
  const [busy, setBusy] = useState(false);

  const weightsQuery = useQuery({ queryKey: ["weights"], queryFn: () => getWeights(90), enabled: Boolean(profile) });
  const goalsQuery = useQuery({ queryKey: ["goals", profile?.id], queryFn: () => getGoals(profile!.id), enabled: Boolean(profile) });
  const summaryQuery = useQuery({
    queryKey: ["progress", addDaysKey(today, -29), today],
    queryFn: () => getDailySummaries(addDaysKey(today, -29), today),
    enabled: Boolean(profile)
  });

  const weights = useMemo(
    () => [...(weightsQuery.data ?? [])].sort((a, b) => a.local_date.localeCompare(b.local_date)),
    [weightsQuery.data]
  );
  const latest = weights[weights.length - 1];
  const monthAgo = weights.find((row) => row.local_date >= addDaysKey(today, -30)) ?? weights[0];
  const change = latest && monthAgo ? latest.weight_kg - monthAgo.weight_kg : null;
  const goal = goalsQuery.data;
  const selectedWeight = weights.find((row) => row.local_date === weightDate);

  useEffect(() => {
    setWeight(selectedWeight ? String(selectedWeight.weight_kg) : "");
  }, [weightDate, weightsQuery.data]);

  const summary = summaryQuery.data ?? [];
  const loggedDays = summary.filter((row) => row.calories > 0);
  const averageCalories = loggedDays.length
    ? loggedDays.reduce((sum, row) => sum + row.calories, 0) / loggedDays.length
    : 0;
  const averageProtein = loggedDays.length
    ? loggedDays.reduce((sum, row) => sum + row.protein, 0) / loggedDays.length
    : 0;

  async function submitWeight(event: FormEvent) {
    event.preventDefault();
    setAttempted(true);
    const value = Number(weight);
    if (!value || value < 20 || value > 300) {
      toast("Enter a weight between 20 and 300 kg.", "error");
      return;
    }
    if (weightDate > today) {
      toast("You cannot log a future weight.", "error");
      return;
    }
    setBusy(true);
    try {
      await saveWeight(weightDate, value);
      void queryClient.invalidateQueries({ queryKey: ["weights"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["summaries"] });
      toast(selectedWeight ? "Weight updated." : "Weight logged.", "success");
    } catch (error) {
      toast(errorMessage(error, "Could not save your weight."), "error");
    } finally {
      setBusy(false);
    }
  }

  async function removeWeight(row: WeightLog) {
    if (!window.confirm(`Delete the ${formatDateKey(row.local_date, "d MMM yyyy")} weight entry?`)) return;
    setBusy(true);
    try {
      await deleteWeight(row.id);
      void queryClient.invalidateQueries({ queryKey: ["weights"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      void queryClient.invalidateQueries({ queryKey: ["summaries"] });
      toast("Weight entry deleted.", "success");
    } catch (error) {
      toast(errorMessage(error, "Could not delete the weight entry."), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Trends</p>
        <h1 className="mt-1.5 text-[30px] font-semibold tracking-[-0.04em]">Progress</h1>
        <p className="mt-1 text-[13px] text-muted-foreground">Weight and consistency over the last 30 days.</p>
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ["Current weight", latest ? `${formatNumber(latest.weight_kg, 1)} kg` : "—", latest ? formatDateKey(latest.local_date, "d MMM") : "not logged"],
          ["30-day change", change === null ? "—" : `${change > 0 ? "+" : ""}${formatNumber(change, 1)} kg`, change === null ? "need two logs" : change < 0 ? "down" : change > 0 ? "up" : "stable"],
          ["Daily average", `${formatNumber(averageCalories)} kcal`, `${loggedDays.length} logged days`]
        ].map(([label, value, hint]) => (
          <Card key={label} className="p-4">
            <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{label}</p>
            <p className="mt-2 text-[26px] font-semibold leading-none tracking-[-0.03em] numeric">{value}</p>
            <p className="mt-1 text-[10px] text-muted-foreground">{hint}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <Card className="p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-[13px] font-semibold">Weight trend</h2>
              <p className="mt-0.5 text-[11px] text-muted-foreground">Last 90 days</p>
            </div>
            <Scale className="size-4 text-muted-foreground" />
          </div>
          {weightsQuery.isLoading ? (
            <Skeleton className="h-48 w-full" />
          ) : weights.length >= 2 ? (
            <WeightChart rows={weights} target={goal?.target_weight_kg ?? null} />
          ) : (
            <div className="flex h-48 flex-col items-center justify-center rounded-xl border border-dashed border-border text-center">
              <p className="text-[12px] font-medium">Log two weights to see a trend</p>
              <p className="mt-1 text-[11px] text-muted-foreground">One weigh-in a week is enough.</p>
            </div>
          )}
          <form onSubmit={submitWeight} className="mt-4 grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <div>
              <label className="label-base" htmlFor="weight-date">Date</label>
              <Input id="weight-date" type="date" max={today} value={weightDate} onChange={(event) => setWeightDate(event.target.value)} />
            </div>
            <div>
              <label className="label-base" htmlFor="weight">{selectedWeight ? "Update weight (kg)" : "Weight (kg)"}</label>
              <Input
                id="weight"
                type="text"
                inputMode="decimal"
                value={weight}
                onChange={(event) => setWeight(event.target.value)}
                placeholder="e.g. 72.4"
                aria-invalid={weightInvalid}
                className={weightInvalid ? "border-destructive focus-visible:ring-destructive" : ""}
              />
            </div>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : selectedWeight ? "Update" : "Log weight"}</Button>
          </form>
          <p className="mt-2 text-[10px] text-muted-foreground">
            One entry per date. Pick an earlier date to add or correct history.
          </p>

          {weights.length > 0 && (
            <div className="mt-4 border-t border-border pt-3">
              <p className="mb-2 text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Weight log</p>
              <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                {[...weights].reverse().map((row, reverseIndex) => {
                  const index = weights.length - 1 - reverseIndex;
                  const previous = index > 0 ? weights[index - 1] : null;
                  const difference = previous ? row.weight_kg - previous.weight_kg : null;
                  return (
                    <div key={row.id} className="flex items-center gap-2 rounded-lg border border-border bg-surface/40 px-2.5 py-2">
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left"
                        onClick={() => setWeightDate(row.local_date)}
                      >
                        <span className="text-[11px] font-medium">{formatDateKey(row.local_date, "d MMM yyyy")}</span>
                        {row.local_date === today && <span className="ml-1.5 text-[9px] text-primary">today</span>}
                      </button>
                      <span className="text-[12px] font-semibold numeric">{formatNumber(row.weight_kg, 1)} kg</span>
                      <span className={`w-14 text-right text-[10px] numeric ${difference === null ? "text-muted-foreground/50" : difference < 0 ? "text-primary" : difference > 0 ? "text-[hsl(4_72%_64%)]" : "text-muted-foreground"}`}>
                        {difference === null ? "—" : `${difference > 0 ? "+" : ""}${formatNumber(difference, 1)}`}
                      </span>
                      <Button type="button" size="icon-sm" variant="ghost" aria-label="Delete weight entry" onClick={() => void removeWeight(row)} disabled={busy}>
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="text-[13px] font-semibold">30-day consistency</h2>
          <div className="mt-4 space-y-4">
            <TrendRow label="Calorie goal" value={averageCalories} target={goal?.calories ?? 0} tone="hsl(210 85% 68%)" />
            <TrendRow label="Protein" value={averageProtein} target={goal?.protein_g ?? 0} tone="hsl(330 80% 74%)" />
            <TrendRow label="Days logged" value={loggedDays.length} target={30} tone="hsl(93 65% 62%)" suffix="days" />
          </div>
          <div className={`mt-5 flex items-start gap-2.5 rounded-xl border p-3 text-[11px] leading-relaxed ${averageCalories > (goal?.calories ?? 0) * 1.1 ? "border-amber-400/25 bg-amber-400/[0.06]" : "border-border bg-surface/50"}`}>
            {change !== null && change < 0 ? <TrendingDown className="mt-0.5 size-4 shrink-0 text-primary" /> : <TrendingUp className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
            <span className="text-muted-foreground">
              {loggedDays.length < 7
                ? "Keep logging for a few more days before reading too much into the trend."
                : averageCalories > (goal?.calories ?? 0) * 1.1
                  ? "Average intake is above your target. Check portions rather than cutting meals."
                  : "Your average intake is close to plan. Weight trend is the best signal — not a single day."}
            </span>
          </div>
        </Card>
      </div>

      <Card className="p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-[13px] font-semibold">Calories, day by day</h2>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Bars above the line are over goal</p>
          </div>
          <p className="text-[10px] text-muted-foreground">{goal ? `${formatNumber(goal.calories)} kcal goal` : ""}</p>
        </div>
        {summaryQuery.isLoading ? (
          <Skeleton className="h-36 w-full" />
        ) : (
          <CaloriesBars rows={summary} goal={goal?.calories ?? 0} />
        )}
      </Card>
    </div>
  );
}

function WeightChart({ rows, target }: { rows: WeightLog[]; target: number | null }) {
  const width = 620;
  const height = 190;
  const padding = 18;
  const values = rows.map((row) => row.weight_kg);
  const min = Math.min(...values, target ?? Infinity) - 1;
  const max = Math.max(...values, target ?? -Infinity) + 1;
  const x = (index: number) => padding + (index / Math.max(1, rows.length - 1)) * (width - padding * 2);
  const y = (value: number) => padding + ((max - value) / Math.max(0.1, max - min)) * (height - padding * 2);
  const points = rows.map((row, index) => `${x(index)},${y(row.weight_kg)}`).join(" ");
  const area = `${padding},${height - padding} ${points} ${width - padding},${height - padding}`;
  const targetY = target ? y(target) : null;

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface/30">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-48 w-full" role="img" aria-label="Weight trend chart">
        <defs>
          <linearGradient id="weight-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(93 65% 62%)" stopOpacity="0.24" />
            <stop offset="100%" stopColor="hsl(93 65% 62%)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((fraction) => (
          <line key={fraction} x1={padding} x2={width - padding} y1={padding + fraction * (height - padding * 2)} y2={padding + fraction * (height - padding * 2)} stroke="hsl(var(--border))" strokeWidth="1" />
        ))}
        {targetY !== null && (
          <>
            <line x1={padding} x2={width - padding} y1={targetY} y2={targetY} stroke="hsl(330 80% 74%)" strokeDasharray="4 4" strokeWidth="1.2" opacity="0.7" />
            <text x={width - padding} y={targetY - 5} textAnchor="end" fill="hsl(330 80% 74%)" fontSize="9">target {formatNumber(target!, 1)} kg</text>
          </>
        )}
        <polygon points={area} fill="url(#weight-fill)" />
        <polyline points={points} fill="none" stroke="hsl(93 65% 62%)" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
        {rows.map((row, index) => (
          <circle key={row.id} cx={x(index)} cy={y(row.weight_kg)} r={index === rows.length - 1 ? 4 : 2.2} fill="hsl(93 65% 62%)" />
        ))}
        <text x={padding} y={height - 3} fill="hsl(var(--muted-foreground))" fontSize="9">{formatDateKey(rows[0].local_date, "d MMM")}</text>
        <text x={width - padding} y={height - 3} textAnchor="end" fill="hsl(var(--muted-foreground))" fontSize="9">{formatDateKey(rows[rows.length - 1].local_date, "d MMM")}</text>
      </svg>
    </div>
  );
}

function CaloriesBars({ rows, goal }: { rows: Array<{ local_date: string; calories: number }>; goal: number }) {
  const max = Math.max(goal, ...rows.map((row) => row.calories), 1);
  return (
    <div className="flex h-36 items-end gap-1">
      {rows.map((row) => {
        const ratio = row.calories / max;
        const over = goal > 0 && row.calories > goal * 1.1;
        return (
          <div key={row.local_date} className="group relative flex h-full flex-1 flex-col justify-end">
            <div
              className={`w-full rounded-t-[3px] transition-colors ${row.calories === 0 ? "bg-track" : over ? "bg-[hsl(4_72%_60%)]" : "bg-[hsl(210_85%_66%)]"}`}
              style={{ height: `${Math.max(3, ratio * 100)}%` }}
              title={`${formatDateKey(row.local_date, "d MMM")}: ${formatNumber(row.calories)} kcal`}
            />
          </div>
        );
      })}
      {goal > 0 && (
        <span className="pointer-events-none absolute" aria-hidden="true" />
      )}
    </div>
  );
}

function TrendRow({ label, value, target, tone, suffix = "g" }: { label: string; value: number; target: number; tone: string; suffix?: string }) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-[11px] text-muted-foreground">{label}</span>
        <span className="text-[11px] font-semibold numeric">
          {formatNumber(value, 0)} <span className="font-normal text-muted-foreground">/ {formatNumber(target, 0)} {suffix}</span>
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-track">
        <div className="h-full rounded-full" style={{ width: `${percent(value, target)}%`, backgroundColor: tone }} />
      </div>
    </div>
  );
}

import {
  ChevronLeft,
  ChevronRight,
  Droplets,
  Dumbbell,
  Flame,
  Minus,
  Plus,
  Sparkles,
  Utensils
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type TouchEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import { AddLogSheet } from "@/components/add-log-sheet";
import { BurnItOff } from "@/components/burn-it-off";
import { EntryDetailSheet } from "@/components/entry-detail-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/auth";
import { addWater, getDailySummaries, getDashboard, getGoals, todayFor } from "@/lib/api";
import { addDaysKey, formatDateKey, timeLabel, weekdayShort, dayNumber } from "@/lib/date";
import { dailyReview } from "@/lib/goals";
import { formatNumber, percent } from "@/lib/utils";
import type { LogEntry } from "@/lib/types";

const macroMeta = [
  { key: "carbs", label: "Carbs", color: "hsl(210 85% 68%)", target: "carbs_g" },
  { key: "protein", label: "Protein", color: "hsl(330 80% 74%)", target: "protein_g" },
  { key: "fat", label: "Fat", color: "hsl(35 90% 66%)", target: "fat_g" }
] as const;

export function DashboardPage() {
  const { profile } = useAuth();
  const params = useParams();
  const navigate = useNavigate();
  const [addOpen, setAddOpen] = useState(false);
  const [selectedEntry, setSelectedEntry] = useState<LogEntry | null>(null);
  const [burnDismissed, setBurnDismissed] = useState(false);
  const [swipeX, setSwipeX] = useState(0);
  const [swipeAnimating, setSwipeAnimating] = useState(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const swipeDirection = useRef<1 | -1 | null>(null);
  const swiped = useRef(false);
  const queryClient = useQueryClient();
  const today = profile ? todayFor(profile) : new Date().toISOString().slice(0, 10);
  const date = params.date ?? today;
  const isToday = date === today;

  const dashboardQuery = useQuery({
    queryKey: ["dashboard", date],
    queryFn: () => getDashboard(date),
    enabled: Boolean(profile)
  });
  const goalsQuery = useQuery({
    queryKey: ["goals", profile?.id],
    queryFn: () => getGoals(profile!.id),
    enabled: Boolean(profile)
  });
  const summaryQuery = useQuery({
    queryKey: ["summaries", addDaysKey(today, -30), today],
    queryFn: () => getDailySummaries(addDaysKey(today, -30), today),
    enabled: Boolean(profile)
  });

  const dashboard = dashboardQuery.data;
  const goals = goalsQuery.data;
  const calories = dashboard?.totals.calories ?? 0;
  const exercise = dashboard?.exercise_calories ?? 0;
  const goal = goals?.calories ?? 2000;
  const remaining = goal - calories + exercise;
  const excess = Math.max(0, Math.round(-remaining));
  const burnKey = `tracker.burn.${date}.${excess}`;
  const weightKg = goals?.weight_kg ?? dashboard?.weight?.weight_kg ?? 70;

  useEffect(() => {
    setBurnDismissed(window.localStorage.getItem(burnKey) === "1");
  }, [burnKey]);

  function dismissBurn() {
    window.localStorage.setItem(burnKey, "1");
    setBurnDismissed(true);
  }

  useEffect(() => {
    const direction = swipeDirection.current;
    if (!direction) return;
    swipeDirection.current = null;
    setSwipeAnimating(false);
    setSwipeX(direction > 0 ? window.innerWidth : -window.innerWidth);
    const frame = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setSwipeAnimating(true);
        setSwipeX(0);
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [date]);

  function preloadDay(day: string) {
    void queryClient.prefetchQuery({ queryKey: ["dashboard", day], queryFn: () => getDashboard(day) });
  }

  function onTouchStart(event: TouchEvent<HTMLDivElement>) {
    if (event.touches.length !== 1) return;
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, select, [data-no-swipe]")) return;
    touchStart.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    preloadDay(addDaysKey(date, -1));
    preloadDay(addDaysKey(date, 1));
  }

  function onTouchMove(event: TouchEvent<HTMLDivElement>) {
    const start = touchStart.current;
    if (!start || event.touches.length !== 1) return;
    const dx = event.touches[0].clientX - start.x;
    const dy = event.touches[0].clientY - start.y;
    if (Math.abs(dx) <= Math.abs(dy) * 1.2) return;
    const resistance = Math.max(-window.innerWidth * 0.35, Math.min(window.innerWidth * 0.35, dx));
    setSwipeAnimating(false);
    setSwipeX(resistance);
  }

  function onTouchEnd(event: TouchEvent<HTMLDivElement>) {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start || event.changedTouches.length !== 1) {
      setSwipeX(0);
      return;
    }
    const dx = event.changedTouches[0].clientX - start.x;
    const dy = event.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) < 65 || Math.abs(dx) < Math.abs(dy) * 1.5) {
      setSwipeAnimating(true);
      setSwipeX(0);
      return;
    }
    const direction = dx < 0 ? 1 : -1;
    swipeDirection.current = direction;
    swiped.current = true;
    setSwipeAnimating(true);
    setSwipeX(dx < 0 ? -window.innerWidth : window.innerWidth);
    window.setTimeout(() => {
      go(addDaysKey(date, direction));
      window.setTimeout(() => { swiped.current = false; }, 350);
    }, 165);
  }

  const week = useMemo(() => {
    const result: string[] = [];
    for (let index = 6; index >= 0; index -= 1) result.push(addDaysKey(today, -index));
    return result;
  }, [today]);

  const summaryMap = useMemo(
    () => new Map((summaryQuery.data ?? []).map((row) => [row.local_date, row])),
    [summaryQuery.data]
  );

  const streak = useMemo(() => {
    let count = 0;
    let key = summaryMap.get(today)?.calories ? today : addDaysKey(today, -1);
    while (summaryMap.get(key)?.calories) {
      count += 1;
      key = addDaysKey(key, -1);
    }
    return count;
  }, [summaryMap, today]);

  const review = dashboard
    ? dailyReview({
        calories,
        exercise,
        goal,
        protein: dashboard!.totals.protein,
        proteinGoal: goals?.protein_g ?? 90,
        fiber: dashboard!.totals.fiber,
        fiberGoal: goals?.fiber_g ?? 28
      })
    : [];

  function go(dateKey: string) {
    navigate(dateKey === today ? "/" : `/day/${dateKey}`);
  }

  return (
    <div className="overflow-x-clip pb-28">

      <header className="mb-5 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Button variant="ghost" size="icon-sm" aria-label="Previous day" onClick={() => go(addDaysKey(date, -1))}>
            <ChevronLeft className="size-4" />
          </Button>
          <div className="min-w-0">
            <h1 className="truncate text-[22px] font-semibold leading-none tracking-[-0.035em]">
              {formatDateKey(date, "EEEE, d MMM")}
            </h1>
          </div>
          <Button variant="ghost" size="icon-sm" aria-label="Next day" onClick={() => go(addDaysKey(date, 1))}>
            <ChevronRight className="size-4" />
          </Button>
        </div>
        {!isToday && (
          <Button variant="outline" size="sm" onClick={() => go(today)}>
            Today
          </Button>
        )}
      </header>

      <div className="mb-5 grid grid-cols-7 gap-1" aria-label="Week" data-no-swipe>
        {week.map((key) => {
          const summary = summaryMap.get(key);
          const dayCalories = summary && summary.calories > 0 ? summary.calories : null;
          const dayOver = dayCalories !== null && goal > 0 && dayCalories > goal;
          const selected = key === date;
          return (
            <button
              key={key}
              type="button"
              onClick={() => go(key)}
              className={`flex min-w-0 flex-col items-center rounded-xl border px-0.5 py-2 transition-colors ${
                selected
                  ? "border-primary/30 bg-primary/10 text-foreground"
                  : "border-transparent bg-surface/30 text-muted-foreground hover:bg-surface"
              }`}
            >
              <span className={`text-[8px] font-semibold uppercase tracking-wide ${selected ? "text-primary" : ""}`}>
                {weekdayShort(key)}
              </span>
              <span className={`mt-0.5 text-[15px] font-semibold leading-none ${selected ? "text-foreground" : ""}`}>{dayNumber(key)}</span>
              <span className={`mt-1 text-[7.5px] font-medium numeric ${dayCalories === null ? "text-muted-foreground/40" : dayOver ? "text-[hsl(4_70%_65%)]" : "text-primary/70"}`}>
                {dayCalories === null ? "—" : formatNumber(dayCalories)}
              </span>
            </button>
          );
        })}
      </div>

      <div
        className="min-h-[50vh] will-change-transform"
        style={{ transform: `translateX(${swipeX}px)`, transition: swipeAnimating ? "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)" : "none" }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={() => { touchStart.current = null; setSwipeAnimating(true); setSwipeX(0); }}
        onClickCapture={(event) => {
          if (!swiped.current) return;
          event.preventDefault();
          event.stopPropagation();
          swiped.current = false;
        }}
      >
      {dashboardQuery.isLoading ? (
        <DashboardSkeleton />
      ) : dashboardQuery.isError ? (
        <Card className="p-6 text-center">
          <p className="text-[13px] font-semibold">Could not load this day</p>
          <p className="mt-1 text-[12px] text-muted-foreground">
            {dashboardQuery.error instanceof Error ? dashboardQuery.error.message : "Check your connection and try again."}
          </p>
          <Button className="mt-4" variant="outline" onClick={() => void dashboardQuery.refetch()}>
            Try again
          </Button>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_310px]">
          <div className="min-w-0 space-y-4">
            {remaining < 0 && !burnDismissed && (
              <BurnItOff
                excess={excess}
                weightKg={weightKg}
                date={date}
                onDismiss={dismissBurn}
                onLogged={() => {
                  void dashboardQuery.refetch();
                  void summaryQuery.refetch();
                }}
              />
            )}
            <Card className="card-sheen overflow-hidden p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] uppercase tracking-[0.17em] text-muted-foreground">{remaining < 0 ? "Over goal" : "Remaining"}</p>
                  <p className={`mt-1 text-[38px] font-semibold leading-none tracking-[-0.04em] numeric ${remaining < 0 ? "text-[hsl(4_72%_64%)]" : ""}`}>
                    {formatNumber(Math.abs(remaining))}
                  </p>
                  <p className={`mt-1 text-[11px] text-muted-foreground ${remaining < 0 ? "text-[hsl(4_72%_64%)]" : ""}`}>
                    {remaining < 0 ? "Calories over goal" : "Calories left today"}
                  </p>
                </div>
                <div className="flex size-11 items-center justify-center rounded-full bg-orange-500/10 text-orange-600 dark:text-orange-300">
                  <Flame className="size-5" />
                </div>
              </div>
              <div className="mt-4">
                <Progress
                  value={percent(calories, goal)}
                  className="h-2.5"
                  indicatorClassName={calories > goal ? "bg-[hsl(4_72%_58%)]" : "bg-[hsl(210_85%_66%)]"}
                  label="Calories consumed"
                />
              </div>
              <div className="mt-4 grid grid-cols-3 divide-x divide-border rounded-xl border border-border bg-surface/50">
                {[
                  ["Food", formatNumber(calories), "kcal"],
                  ["Exercise", formatNumber(exercise), "kcal"],
                  ["Goal", formatNumber(goal), "kcal"]
                ].map(([label, value, unit]) => (
                  <div key={label} className="px-3 py-2.5 text-center">
                    <p className="text-[15px] font-semibold leading-none numeric">{value}</p>
                    <p className="mt-1 text-[9px] uppercase tracking-[0.14em] text-muted-foreground">{label} · {unit}</p>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[13px] font-semibold">Macros</h2>
                <span className="text-[10px] text-muted-foreground">Today&apos;s balance</span>
              </div>
              <div className="space-y-3.5">
                {macroMeta.map((macro) => {
                  const value = dashboard!.totals[macro.key];
                  const target = goals?.[macro.target] ?? 0;
                  return (
                    <div key={macro.key}>
                      <div className="mb-1.5 flex items-baseline justify-between">
                        <span className="text-[11px] font-medium text-muted-foreground">{macro.label}</span>
                        <span className="text-[11px] font-semibold numeric">
                          {formatNumber(value, 1)} <span className="font-normal text-muted-foreground">/ {formatNumber(target)} g</span>
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-track">
                        <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${percent(value, target)}%`, backgroundColor: macro.color }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>

            <WaterCard water={dashboard!.water_ml} goalMl={profile?.water_goal_ml ?? 2000} cupMl={profile?.water_cup_ml ?? 250} date={date} />
            <DailyReviewCard lines={review} protein={dashboard!.totals.protein} proteinGoal={goals?.protein_g ?? 0} streak={streak} />

            <section>
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="text-[13px] font-semibold">Your day</h2>
                <span className="text-[10px] text-muted-foreground">{dashboard!.entries.length} entries</span>
              </div>
              {dashboard!.entries.length || dashboard!.exercise.length ? (
                <div className="space-y-2.5">
                  {dashboard!.entries.map((entry) => (
                    <EntryCard key={entry.id} entry={entry} timezone={profile?.timezone ?? "Asia/Kolkata"} onClick={() => setSelectedEntry(entry)} />
                  ))}
                  {dashboard!.exercise.map((item) => (
                    <div key={item.id} className="flex items-center gap-3 rounded-xl border border-border bg-card px-3.5 py-3">
                      <div className="flex size-8 items-center justify-center rounded-full bg-sky-500/10 text-sky-600 dark:text-sky-300">
                        <Dumbbell className="size-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] font-medium">{item.name}</p>
                        <p className="text-[10px] text-muted-foreground">{item.minutes ? `${item.minutes} min` : "Exercise"}</p>
                      </div>
                      <p className="text-[12px] font-semibold text-sky-600 dark:text-sky-300 numeric">−{formatNumber(item.calories_burned)}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <Card className="border-dashed p-8 text-center">
                  <div className="mx-auto flex size-10 items-center justify-center rounded-full bg-surface-2 text-muted-foreground">
                    <Utensils className="size-4" />
                  </div>
                  <p className="mt-3 text-[13px] font-medium">Nothing logged yet</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">Describe your first meal below, in plain language.</p>
                </Card>
              )}
            </section>
          </div>

          <aside className="space-y-4">
            <Card className="p-4">
              <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Quick numbers</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {[
                  ["Fibre", `${formatNumber(dashboard!.totals.fiber, 1)}g`, goals ? `${formatNumber(goals.fiber_g)}g goal` : "daily"],
                  ["Sugar", `${formatNumber(dashboard!.totals.sugar, 1)}g`, goals ? `${formatNumber(goals.sugar_g)}g limit` : "daily"],
                  ["Sodium", `${formatNumber(dashboard!.totals.sodium_mg)}mg`, "2,300mg limit"],
                  ["Weight", dashboard!.weight ? `${formatNumber(dashboard!.weight.weight_kg, 1)}kg` : "—", dashboard!.weight ? "latest" : "not logged"]
                ].map(([label, value, hint]) => (
                  <div key={label} className="rounded-lg border border-border bg-surface/50 px-2.5 py-2">
                    <p className="text-[9px] uppercase tracking-wide text-muted-foreground">{label}</p>
                    <p className="mt-0.5 text-[14px] font-semibold numeric">{value}</p>
                    <p className="text-[9px] text-muted-foreground">{hint}</p>
                  </div>
                ))}
              </div>
            </Card>
          </aside>
        </div>
      )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border/80 bg-background/90 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-md lg:left-[238px]">
        <div className="mx-auto flex max-w-3xl items-center gap-2">
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="flex h-12 flex-1 items-center gap-3 rounded-xl border border-border bg-surface px-4 text-left text-[13px] text-muted-foreground transition-colors hover:border-primary/30 hover:bg-surface-2"
          >
            <Plus className="size-4 text-primary" />
            <span>What did you eat or exercise?</span>
          </button>
          <Button size="icon" className="size-12 shrink-0" aria-label="Add food" onClick={() => setAddOpen(true)}>
            <Plus className="size-5" />
          </Button>
        </div>
      </div>

      {profile && <AddLogSheet open={addOpen} onClose={() => setAddOpen(false)} date={date} profile={profile} onSaved={() => void dashboardQuery.refetch()} />}
      <EntryDetailSheet
        entry={selectedEntry}
        goals={goals ?? null}
        open={Boolean(selectedEntry)}
        onClose={() => setSelectedEntry(null)}
        timezone={profile?.timezone ?? "Asia/Kolkata"}
      />
    </div>
  );
}

function EntryCard({ entry, timezone, onClick }: { entry: LogEntry; timezone: string; onClick: () => void }) {
  const total = entry.items.reduce((sum, item) => sum + Number(item.calories || 0), 0);
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full rounded-xl border border-border bg-card px-3.5 py-3 text-left transition-colors hover:border-primary/25 hover:bg-surface/40"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[12px] font-medium">{entry.raw_input || "Logged meal"}</p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">{timeLabel(entry.logged_at, timezone)}</p>
        </div>
        <p className="shrink-0 text-[12px] font-semibold numeric">{formatNumber(total)} kcal</p>
      </div>
      <div className="mt-2.5 space-y-1">
        {entry.items.map((item) => (
          <div key={item.id} className="flex items-center justify-between gap-3 text-[10px] text-muted-foreground">
            <span className="truncate">{item.name} <span className="text-muted-foreground/60">({formatNumber(item.quantity, 2)} {item.unit})</span></span>
            <span className="shrink-0 numeric">{formatNumber(item.calories)} kcal</span>
          </div>
        ))}
      </div>
      {entry.source === "ai" && (
        <Badge className="mt-2 border-border/70 text-[9px] text-muted-foreground">AI estimate · tap to review</Badge>
      )}
    </button>
  );
}

function WaterCard({ water, goalMl, cupMl, date }: { water: number; goalMl: number; cupMl: number; date: string }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const cups = Math.floor(water / cupMl);
  const targetCups = Math.round(goalMl / cupMl);

  async function change(delta: number) {
    try {
      await addWater(date, delta * cupMl);
      void queryClient.invalidateQueries({ queryKey: ["dashboard", date] });
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not update water.", "error");
    }
  }

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-full bg-cyan-500/10 text-cyan-600 dark:text-cyan-300">
            <Droplets className="size-4" />
          </span>
          <div>
            <h2 className="text-[13px] font-semibold">Water</h2>
            <p className="text-[10px] text-muted-foreground">{formatNumber(water / 1000, 2)} L · {cups} of {targetCups} cups</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="icon-sm" aria-label="Remove a cup" onClick={() => void change(-1)} disabled={water <= 0}>
            <Minus className="size-3.5" />
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void change(1)}>
            <Plus className="size-3.5" /> Cup
          </Button>
        </div>
      </div>
      <div className="mt-3 flex gap-1" aria-hidden="true">
        {Array.from({ length: Math.max(8, targetCups) }).map((_, index) => (
          <span
            key={index}
            className={`h-1.5 flex-1 rounded-full ${index < cups ? "bg-[hsl(205_85%_62%)]" : "bg-track"}`}
          />
        ))}
      </div>
    </Card>
  );
}

function DailyReviewCard({
  lines,
  protein,
  proteinGoal,
  streak
}: {
  lines: string[];
  protein: number;
  proteinGoal: number;
  streak: number;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="size-3.5 text-primary" />
          <h2 className="text-[12px] font-semibold">Daily review</h2>
        </div>
        <span className="text-[10px] text-muted-foreground numeric">{formatNumber(protein)}/{formatNumber(proteinGoal)}g protein · {streak}d</span>
      </div>
      <div className="mt-2.5 space-y-1.5">
        {lines.map((line) => <p key={line} className="text-[11px] leading-relaxed text-muted-foreground">{line}</p>)}
      </div>
    </Card>
  );
}

function DashboardSkeleton() {
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_310px]">
      <div className="space-y-4">
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-36 w-full" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
      <div className="hidden space-y-4 lg:block">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    </div>
  );
}


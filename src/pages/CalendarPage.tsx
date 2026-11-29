import { addMonths } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/auth";
import { getDailySummaries, getGoals, todayFor } from "@/lib/api";
import { addDaysKey, dateFromKey, formatDateKey, monthLabel, monthMatrix } from "@/lib/date";
import { formatNumber, formatSigned } from "@/lib/utils";

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function CalendarPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const today = profile ? todayFor(profile) : new Date().toISOString().slice(0, 10);
  const [anchor, setAnchor] = useState(`${today.slice(0, 8)}01`);

  const cells = useMemo(() => monthMatrix(anchor), [anchor]);
  const first = cells[0]?.key ?? anchor;
  const last = cells[cells.length - 1]?.key ?? anchor;

  const goalsQuery = useQuery({
    queryKey: ["goals", profile?.id],
    queryFn: () => getGoals(profile!.id),
    enabled: Boolean(profile)
  });
  const summaryQuery = useQuery({
    queryKey: ["calendar", first, last],
    queryFn: () => getDailySummaries(first, last),
    enabled: Boolean(profile)
  });

  const goal = goalsQuery.data?.calories ?? 2000;
  const map = useMemo(() => new Map((summaryQuery.data ?? []).map((row) => [row.local_date, row])), [summaryQuery.data]);
  const mealRows = (summaryQuery.data ?? []).filter((row) => row.calories > 0);
  const average =
    mealRows.length > 0
      ? mealRows.reduce((sum, row) => sum + goal - row.calories, 0) / mealRows.length
      : null;
  const mealStreak = useMemo(() => {
    let cursor = today;
    if (!(map.get(cursor)?.calories)) cursor = addDaysKey(cursor, -1);
    let count = 0;
    while ((map.get(cursor)?.calories ?? 0) > 0) {
      count += 1;
      cursor = addDaysKey(cursor, -1);
    }
    return count;
  }, [map, today]);

  function shift(delta: number) {
    const next = addMonths(dateFromKey(anchor), delta);
    setAnchor(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-01`);
  }

  return (
    <div className="space-y-5">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">History</p>
        <h1 className="mt-1.5 text-[30px] font-semibold tracking-[-0.04em]">Calendar</h1>
        <p className="mt-1 text-[13px] text-muted-foreground">A month at a glance. Tap a day to open it.</p>
      </header>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <Button variant="ghost" size="icon-sm" onClick={() => shift(-1)} aria-label="Previous month">
            <ChevronLeft className="size-4" />
          </Button>
          <div className="text-center">
            <p className="text-[14px] font-semibold">{formatDateKey(anchor, "MMMM yyyy")}</p>
            <p className="text-[10px] text-muted-foreground">Daily calories</p>
          </div>
          <Button variant="ghost" size="icon-sm" onClick={() => shift(1)} aria-label="Next month">
            <ChevronRight className="size-4" />
          </Button>
        </div>

        <div className="px-3 pb-4 pt-3 sm:px-5">
          <div className="mb-1 grid grid-cols-7">
            {weekdays.map((day) => (
              <p key={day} className="py-1 text-center text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
                {day}
              </p>
            ))}
          </div>
          {summaryQuery.isLoading ? (
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: 35 }).map((_, index) => <Skeleton key={index} className="aspect-square" />)}
            </div>
          ) : (
            <div className="grid grid-cols-7 gap-1">
              {cells.map((cell) => {
                const row = map.get(cell.key);
                const consumed = row && row.calories > 0 ? row.calories : null;
                const over = consumed !== null && goal > 0 && consumed > goal;
                const isToday = cell.key === today;
                const hasData = Boolean(row && (row.calories > 0 || row.water_ml > 0));
                return (
                  <button
                    key={cell.key}
                    type="button"
                    onClick={() => navigate(cell.key === today ? "/" : `/day/${cell.key}`)}
                    className={`relative flex aspect-square flex-col items-center justify-center rounded-lg border text-center transition-colors ${
                      isToday
                        ? "border-primary/40 bg-primary/10"
                        : hasData
                          ? "border-border bg-surface/50 hover:border-primary/25"
                          : "border-transparent hover:bg-surface"
                    } ${cell.inMonth ? "" : "opacity-30"}`}
                  >
                    <span className={`text-[11px] font-medium ${isToday ? "text-primary" : ""}`}>{cell.day}</span>
                    <span
                      className={`mt-0.5 text-[8px] font-medium numeric ${
                        consumed === null
                          ? "text-muted-foreground/40"
                          : over
                            ? "text-[hsl(4_70%_63%)]"
                            : "text-primary/75"
                      }`}
                    >
                      {consumed === null ? "·" : formatNumber(consumed)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="grid grid-cols-3 divide-x divide-border border-t border-border bg-surface/30">
          {[
            ["Meal days", String(mealRows.length)],
            ["Avg remaining", average === null ? "—" : `${formatSigned(average)} kcal`],
            ["Goal", `${formatNumber(goal)} kcal`]
          ].map(([label, value]) => (
            <div key={label} className="px-3 py-3 text-center">
              <p className="text-[13px] font-semibold numeric">{value}</p>
              <p className="mt-0.5 text-[9px] uppercase tracking-wide text-muted-foreground">{label}</p>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="p-4">
          <p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">This month</p>
          <p className="mt-2 text-[28px] font-semibold leading-none tracking-[-0.03em] numeric">
            {average === null ? "—" : formatSigned(average)}
            <span className="ml-1 text-[12px] font-medium tracking-normal text-muted-foreground">kcal/day</span>
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            Average remaining across logged days. Green is under goal; red is over.
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">Meal streak</p>
          <p className="mt-2 text-[28px] font-semibold leading-none tracking-[-0.03em] numeric">
            {mealStreak}<span className="ml-1 text-[12px] font-medium tracking-normal text-muted-foreground">days</span>
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            Consecutive days with a meal entry in {monthLabel(anchor)}. A skipped day resets it.
          </p>
        </Card>
      </div>
    </div>
  );
}

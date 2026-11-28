import { Activity, ArrowRight, Check, Dumbbell, Flame, Footprints, Timer, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { addExercise } from "@/lib/api";
import { formatNumber } from "@/lib/utils";

type Mode = "walk" | "run" | "workout";

type Workout = {
  id: string;
  name: string;
  met: number;
  rate: number;
  unit: "reps" | "seconds";
  glyph: string;
};

const WORKOUTS: Workout[] = [
  { id: "pushup", name: "Push-up", met: 8, rate: 20, unit: "reps", glyph: "🤸" },
  { id: "pullup", name: "Pull-up", met: 8, rate: 10, unit: "reps", glyph: "🧗" },
  { id: "squat", name: "Squat", met: 5, rate: 22, unit: "reps", glyph: "🏋️" },
  { id: "plank", name: "Plank", met: 3.8, rate: 60, unit: "seconds", glyph: "🧘" },
  { id: "lunge", name: "Lunge", met: 4, rate: 20, unit: "reps", glyph: "🚶" },
  { id: "burpee", name: "Burpee", met: 8, rate: 12, unit: "reps", glyph: "🔥" },
  { id: "jumping-jack", name: "Jumping jack", met: 8, rate: 40, unit: "reps", glyph: "⭐" },
  { id: "mountain-climber", name: "Mountain climber", met: 8, rate: 50, unit: "reps", glyph: "⛰️" },
  { id: "situp", name: "Sit-up", met: 4, rate: 20, unit: "reps", glyph: "🧘" },
  { id: "glute-bridge", name: "Glute bridge", met: 3.5, rate: 20, unit: "reps", glyph: "🌉" },
  { id: "high-knees", name: "High knees", met: 8, rate: 60, unit: "reps", glyph: "🏃" },
  { id: "dip", name: "Dip", met: 5, rate: 15, unit: "reps", glyph: "💪" }
];

const SPEED = { walk: 5, run: 9.7 };
const MET = { walk: 3.5, run: 9.8 };
const MODE_LABEL: Record<Mode, string> = { walk: "Walking", run: "Running", workout: "Workout" };

export function BurnItOff({
  excess,
  weightKg,
  date,
  onLogged,
  onDismiss
}: {
  excess: number;
  weightKg: number;
  date: string;
  onLogged: () => void;
  onDismiss: () => void;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("walk");
  const [selected, setSelected] = useState<string[]>(["pushup", "squat", "plank"]);
  const [saving, setSaving] = useState(false);

  const kcalPerMinute = (met: number) => Math.max(1, (met * 3.5 * Math.max(35, weightKg)) / 200);

  const walkPlan = useMemo(() => {
    const minutes = Math.max(1, Math.ceil(excess / kcalPerMinute(MET.walk)));
    return { minutes, distance: (SPEED.walk * minutes) / 60 };
  }, [excess, weightKg]);

  const runPlan = useMemo(() => {
    const minutes = Math.max(1, Math.ceil(excess / kcalPerMinute(MET.run)));
    return { minutes, distance: (SPEED.run * minutes) / 60 };
  }, [excess, weightKg]);

  const workoutPlan = useMemo(() => {
    const chosen = WORKOUTS.filter((workout) => selected.includes(workout.id));
    if (!chosen.length) return [];
    const share = excess / chosen.length;
    return chosen.map((workout) => {
      const minutes = Math.max(1, share / kcalPerMinute(workout.met));
      const total = Math.max(1, Math.ceil(minutes * workout.rate));
      const perSet = workout.unit === "seconds" ? 30 : Math.min(15, total);
      const sets = Math.max(1, Math.ceil(total / perSet));
      return { ...workout, minutes, total: perSet * sets, sets, perSet };
    });
  }, [excess, selected, weightKg]);

  const totalWorkoutMinutes = Math.max(1, Math.ceil(workoutPlan.reduce((sum, item) => sum + item.minutes, 0)));

  async function markDone() {
    setSaving(true);
    try {
      const name =
        mode === "workout"
          ? `Workout: ${workoutPlan.map((item) => item.name).join(", ")}`
          : `${MODE_LABEL[mode]} ${formatNumber((mode === "walk" ? walkPlan : runPlan).distance, 1)} km`;
      const minutes = mode === "workout" ? totalWorkoutMinutes : (mode === "walk" ? walkPlan : runPlan).minutes;
      await addExercise(date, name, minutes, Math.round(excess));
      toast("Workout logged. Your remaining calories were updated.", "success");
      setOpen(false);
      onLogged();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not log the workout.", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Card className="border-amber-400/25 bg-amber-400/[0.055] p-3.5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-amber-400/15 text-amber-600 dark:text-amber-300">
            <Flame className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-semibold">You are {formatNumber(excess)} kcal over goal</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">Want to burn it off? Pick something quick and I&apos;ll make a plan.</p>
          </div>
          <button type="button" onClick={onDismiss} aria-label="Dismiss burn suggestion" className="text-muted-foreground/70 hover:text-foreground">
            <X className="size-3.5" />
          </button>
        </div>
        <Button size="sm" className="mt-3 w-full" onClick={() => setOpen(true)}>
          Show me a plan <ArrowRight className="size-3.5" />
        </Button>
      </Card>

      <Sheet open={open} onClose={() => setOpen(false)} title={`Burn ${formatNumber(excess)} kcal`} description="A rough guide based on your current weight. Move at your own pace.">
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {(["walk", "run", "workout"] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setMode(option)}
                className={`rounded-xl border px-2 py-3 text-center text-[11px] font-medium transition-colors ${mode === option ? "border-primary/40 bg-primary/10 text-primary" : "border-border bg-surface/40 text-muted-foreground hover:text-foreground"}`}
              >
                {option === "walk" ? <Footprints className="mx-auto mb-1.5 size-4" /> : option === "run" ? <Activity className="mx-auto mb-1.5 size-4" /> : <Dumbbell className="mx-auto mb-1.5 size-4" />}
                {MODE_LABEL[option]}
              </button>
            ))}
          </div>

          {mode !== "workout" ? (
            <div className="rounded-xl border border-border bg-surface/40 p-4">
              <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{mode === "walk" ? "Walk it off" : "Run it off"}</p>
              <p className="mt-2 text-[30px] font-semibold leading-none tracking-[-0.03em] numeric">
                {mode === "walk" ? walkPlan.minutes : runPlan.minutes} <span className="text-[13px] font-normal text-muted-foreground">min</span>
              </p>
              <p className="mt-1 text-[12px] text-muted-foreground">
                About <strong className="text-foreground">{formatNumber((mode === "walk" ? walkPlan : runPlan).distance, 1)} km</strong> at a {mode === "walk" ? "brisk walking" : "steady running"} pace.
              </p>
              <p className="mt-3 text-[10px] leading-relaxed text-muted-foreground">Calories are an estimate. You can log a shorter session and still make progress.</p>
            </div>
          ) : (
            <>
              <div>
                <p className="mb-2 text-[11px] font-medium">Choose exercises</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {WORKOUTS.map((workout) => {
                    const active = selected.includes(workout.id);
                    return (
                      <button
                        key={workout.id}
                        type="button"
                        onClick={() => setSelected((current) => active ? current.filter((id) => id !== workout.id) : [...current, workout.id])}
                        className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-[11px] transition-colors ${active ? "border-primary/35 bg-primary/10 text-foreground" : "border-border bg-surface/30 text-muted-foreground"}`}
                      >
                        <span className="text-[16px]" aria-hidden="true">{workout.glyph}</span>
                        <span className="flex-1">{workout.name}</span>
                        {active && <Check className="size-3 text-primary" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {workoutPlan.length ? (
                <div className="rounded-xl border border-border bg-surface/40 p-3.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Your {Math.round(totalWorkoutMinutes)} min plan</p>
                    <span className="flex items-center gap-1 text-[10px] text-muted-foreground"><Timer className="size-3" /> approx</span>
                  </div>
                  <div className="mt-2.5 space-y-2">
                    {workoutPlan.map((item) => (
                      <div key={item.id} className="flex items-center gap-2 text-[11px]">
                        <span className="text-[16px]" aria-hidden="true">{item.glyph}</span>
                        <span className="flex-1">{item.name}</span>
                        <span className="text-right font-semibold numeric">
                          {item.sets} × {item.perSet} {item.unit === "seconds" ? "sec" : "reps"}
                          <span className="block text-[9px] font-normal text-muted-foreground">{item.total} total {item.unit === "seconds" ? "sec" : "reps"}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 text-[10px] leading-relaxed text-muted-foreground">Rest 45–60 seconds between sets. Stop if anything hurts.</p>
                </div>
              ) : (
                <p className="text-[11px] text-muted-foreground">Pick at least one exercise to build a plan.</p>
              )}
            </>
          )}

          <Button className="w-full" onClick={() => void markDone()} disabled={saving || (mode === "workout" && !workoutPlan.length)}>
            {saving ? "Logging…" : "Mark activity done"}
          </Button>
        </div>
      </Sheet>
    </>
  );
}

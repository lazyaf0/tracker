import { ArrowRight, Sparkles } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { NumberField } from "@/components/ui/number-field";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/auth";
import { saveGoals } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import {
  ACTIVITY_LABELS,
  GOAL_LABELS,
  RATE_LABELS,
  calculateGoals,
  defaultGoalInput,
  goalsFromCalculator,
  validateGoalInput,
  type GoalCalculatorInput
} from "@/lib/goals";
import { TIMEZONES, currentTimezone } from "@/lib/date";
import type { ActivityLevel, BiologicalSex, GoalRate, GoalType } from "@/lib/types";

export function OnboardingPage() {
  const { profile, patchProfile } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [name, setName] = useState(profile?.display_name || "");
  const [timezone, setTimezone] = useState(profile?.timezone || currentTimezone());
  const [input, setInput] = useState<GoalCalculatorInput>(() => defaultGoalInput());
  const [busy, setBusy] = useState(false);
  const [attempted, setAttempted] = useState(false);

  const plan = useMemo(() => calculateGoals(input), [input]);
  const ageInvalid = attempted && (input.age < 13 || input.age > 100);
  const heightInvalid = attempted && (input.height_cm < 80 || input.height_cm > 260);
  const weightInvalid = attempted && (input.weight_kg < 25 || input.weight_kg > 400);

  if (!profile) return <Navigate to="/login" replace />;
  if (profile.onboarding_complete) return <Navigate to="/" replace />;

  function update<K extends keyof GoalCalculatorInput>(key: K, value: GoalCalculatorInput[K]) {
    setInput((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!profile) return;
    setAttempted(true);
    const invalid = validateGoalInput(input);
    if (invalid) {
      toast(invalid, "error");
      return;
    }
    setBusy(true);
    try {
      const goals = goalsFromCalculator(input);
      await saveGoals(profile.id, { ...goals, user_id: profile.id });
      await patchProfile({
        display_name: name.trim() || profile.email.split("@")[0],
        timezone,
        onboarding_complete: true,
        water_goal_ml: Math.round((input.weight_kg * 35) / 50) * 50,
        water_cup_ml: 250
      });
      toast("Your plan is ready.", "success");
      navigate("/", { replace: true });
    } catch (error) {
      console.error("Could not save plan", error);
      const detail = errorMessage(error, "");
      toast(detail ? `Could not save your plan: ${detail}` : "Could not save your plan.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-dvh bg-background">
      <div className="mx-auto grid min-h-dvh max-w-6xl lg:grid-cols-[0.85fr_1.15fr]">
        <aside className="relative hidden overflow-hidden border-r border-border bg-card p-10 lg:flex lg:flex-col lg:justify-between">
          <Brand />
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">
              <Sparkles className="size-3" /> Set your baseline
            </span>
            <h1 className="mt-6 text-balance text-[38px] font-medium leading-[1.08] tracking-[-0.04em]">
              A target that fits your real life.
            </h1>
            <p className="mt-4 max-w-sm text-[14px] leading-relaxed text-muted-foreground">
              We use the Mifflin-St Jeor equation, your activity level, and a pace you choose. You can change every number later.
            </p>
            <div className="mt-9 space-y-3">
              {[
                ["1", "Tell us the basics"],
                ["2", "Pick a direction and pace"],
                ["3", "Review and adjust your targets"]
              ].map(([step, label]) => (
                <div key={step} className="flex items-center gap-3 rounded-xl border border-border bg-background/50 px-3.5 py-3">
                  <span className="flex size-6 items-center justify-center rounded-full bg-primary/10 text-[11px] font-bold text-primary">
                    {step}
                  </span>
                  <span className="text-[13px] text-muted-foreground">{label}</span>
                </div>
              ))}
            </div>
          </div>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Estimates are a starting point, not medical advice. Adjust based on how your weight and energy respond.
          </p>
        </aside>

        <section className="px-5 py-8 sm:px-10 lg:px-14">
          <div className="mb-8 lg:hidden">
            <Brand />
          </div>
          <form onSubmit={submit} className="mx-auto max-w-2xl space-y-8 pb-12">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">Your setup</p>
              <h2 className="mt-2 text-[30px] font-semibold tracking-[-0.035em]">Let&apos;s build your plan</h2>
              <p className="mt-2 text-[14px] text-muted-foreground">Takes about a minute. Only you see these numbers.</p>
            </div>

            <section className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label-base" htmlFor="name">What should we call you?</label>
                  <Input id="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name" />
                </div>
                <div>
                  <label className="label-base" htmlFor="timezone">Timezone</label>
                  <Select id="timezone" value={timezone} onChange={(event) => setTimezone(event.target.value)}>
                    {TIMEZONES.map((zone) => <option key={zone}>{zone}</option>)}
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="label-base" htmlFor="age">Age</label>
                  <NumberField id="age" min={13} max={100} required invalid={ageInvalid} value={input.age} onChange={(value) => update("age", value)} />
                </div>
                <div>
                  <label className="label-base" htmlFor="height">Height (cm)</label>
                  <NumberField id="height" min={80} max={260} required invalid={heightInvalid} value={input.height_cm} onChange={(value) => update("height_cm", value)} />
                </div>
                <div>
                  <label className="label-base" htmlFor="weight">Weight (kg)</label>
                  <NumberField id="weight" min={25} max={400} step={0.1} required invalid={weightInvalid} value={input.weight_kg} onChange={(value) => update("weight_kg", value)} />
                </div>
              </div>
              <div>
                <label className="label-base" htmlFor="sex">Biological sex used for BMR</label>
                <Select id="sex" value={input.sex} onChange={(event) => update("sex", event.target.value as BiologicalSex)}>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Prefer not to say / other</option>
                </Select>
              </div>
            </section>

            <section className="space-y-4">
              <div>
                <p className="label-base">Your direction</p>
                <div className="grid grid-cols-3 gap-2">
                  {(Object.keys(GOAL_LABELS) as GoalType[]).map((goal) => (
                    <button
                      key={goal}
                      type="button"
                      onClick={() => update("goal_type", goal)}
                      className={`rounded-xl border px-3 py-3 text-left transition-colors ${input.goal_type === goal ? "border-primary bg-primary/10" : "border-border bg-card hover:bg-surface"}`}
                    >
                      <span className="block text-[13px] font-semibold">{GOAL_LABELS[goal]}</span>
                      <span className="mt-0.5 block text-[11px] text-muted-foreground">
                        {goal === "lose" ? "A deficit" : goal === "gain" ? "A surplus" : "Stay level"}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="label-base" htmlFor="activity">Activity level</label>
                <Select id="activity" value={input.activity_level} onChange={(event) => update("activity_level", event.target.value as ActivityLevel)}>
                  {(Object.keys(ACTIVITY_LABELS) as ActivityLevel[]).map((level) => (
                    <option key={level} value={level}>{ACTIVITY_LABELS[level].label} — {ACTIVITY_LABELS[level].hint}</option>
                  ))}
                </Select>
              </div>
              {input.goal_type !== "maintain" && (
                <div>
                  <p className="label-base">Pace</p>
                  <div className="grid grid-cols-3 gap-2">
                    {(Object.keys(RATE_LABELS) as GoalRate[]).map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => update("rate", rate)}
                        className={`rounded-xl border px-3 py-3 text-left transition-colors ${input.rate === rate ? "border-primary bg-primary/10" : "border-border bg-card hover:bg-surface"}`}
                      >
                        <span className="block text-[13px] font-semibold">{RATE_LABELS[rate].label}</span>
                        <span className="mt-0.5 block text-[11px] text-muted-foreground">
                          {rate === "gentle" ? "−250" : rate === "steady" ? "−500" : "−750"} kcal/day
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <section className="rounded-xl border border-primary/25 bg-primary/[0.06] p-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Your daily target</p>
                  <p className="mt-1.5 text-[38px] font-semibold leading-none tracking-[-0.04em] numeric">
                    {plan.calories.toLocaleString("en-IN")} <span className="text-[14px] font-medium tracking-normal text-muted-foreground">kcal</span>
                  </p>
                  <p className="mt-1 text-[12px] text-muted-foreground">Maintenance is about {plan.maintenance_calories.toLocaleString("en-IN")} kcal.</p>
                </div>
                <div className="grid grid-cols-3 gap-3 text-center">
                  {[
                    ["Carbs", plan.carbs_g],
                    ["Protein", plan.protein_g],
                    ["Fat", plan.fat_g]
                  ].map(([label, value]) => (
                    <div key={label}>
                      <p className="text-[18px] font-semibold numeric">{value}g</p>
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-4 border-t border-primary/20 pt-3">
                <p className="text-[11px] font-medium text-foreground">Fine-tune your daily targets</p>
                <p className="mt-0.5 text-[10px] text-muted-foreground">Leave a field blank to use the suggestion.</p>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <label className="label-base" htmlFor="override-calories">Calories</label>
                    <Input
                      id="override-calories"
                      type="number"
                      min={800}
                      max={8000}
                      placeholder={`${plan.calories}`}
                      value={input.calorie_override ?? ""}
                      onChange={(event) => update("calorie_override", event.target.value ? Number(event.target.value) : null)}
                    />
                  </div>
                  <div>
                    <label className="label-base" htmlFor="override-protein">Protein (g)</label>
                    <Input
                      id="override-protein"
                      type="number"
                      min={20}
                      max={400}
                      placeholder={`${plan.protein_g}`}
                      value={input.protein_override ?? ""}
                      onChange={(event) => update("protein_override", event.target.value ? Number(event.target.value) : null)}
                    />
                  </div>
                  <div>
                    <label className="label-base" htmlFor="override-carbs">Carbs (g)</label>
                    <Input
                      id="override-carbs"
                      type="number"
                      min={0}
                      max={800}
                      placeholder={`${plan.carbs_g}`}
                      value={input.carbs_override ?? ""}
                      onChange={(event) => update("carbs_override", event.target.value ? Number(event.target.value) : null)}
                    />
                  </div>
                  <div>
                    <label className="label-base" htmlFor="override-fat">Fat (g)</label>
                    <Input
                      id="override-fat"
                      type="number"
                      min={0}
                      max={300}
                      placeholder={`${plan.fat_g}`}
                      value={input.fat_override ?? ""}
                      onChange={(event) => update("fat_override", event.target.value ? Number(event.target.value) : null)}
                    />
                  </div>
                </div>
              </div>
            </section>

            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? "Saving your plan…" : "Start tracking"}
              {!busy && <ArrowRight className="size-4" />}
            </Button>
            <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
              Day starts at 6:00 AM by default, so late-night snacks count toward the previous day. Change this in Settings.
            </p>
          </form>
        </section>
      </div>
    </main>
  );
}

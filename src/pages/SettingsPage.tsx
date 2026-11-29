import {
  Bell,
  ChevronRight,
  Download,
  Droplets,
  LogOut,
  Shield,
  Sparkles,
  Trash2,
  UserRound
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { NumberField } from "@/components/ui/number-field";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/auth";
import {
  deleteAccount,
  exportMyData,
  getCurrentAiUsage,
  getGoals,
  resetMyData,
  saveGoals,
  savePushSubscription
} from "@/lib/api";
import { TIMEZONES } from "@/lib/date";
import { ACTIVITY_LABELS, GOAL_LABELS, RATE_LABELS, calculateGoals, defaultGoalInput, goalsFromCalculator, validateGoalInput, type GoalCalculatorInput } from "@/lib/goals";
import { errorMessage } from "@/lib/errors";
import { downloadJson, formatNumber } from "@/lib/utils";
import { VAPID_PUBLIC_KEY } from "@/lib/supabase";
import type { ActivityLevel, BiologicalSex, GoalRate, GoalType, Profile, ThemePreference, UnitSystem } from "@/lib/types";

export function SettingsPage() {
  const { profile, patchProfile, signOut, isDemo } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const goalsQuery = useQuery({ queryKey: ["goals", profile?.id], queryFn: () => getGoals(profile!.id), enabled: Boolean(profile) });
  const usageQuery = useQuery({ queryKey: ["ai-usage"], queryFn: getCurrentAiUsage, enabled: Boolean(profile) });
  const [busy, setBusy] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);

  async function updateProfile(patch: Parameters<typeof patchProfile>[0]) {
    try {
      await patchProfile(patch);
      toast("Settings saved.", "success");
    } catch (error) {
      toast(errorMessage(error, "Could not save settings."), "error");
    }
  }

  async function requestNotifications() {
    if (!window.isSecureContext || !("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      toast("Notifications need HTTPS and a browser with push support.", "error");
      return;
    }
    if (!VAPID_PUBLIC_KEY) {
      toast("Push notifications are not configured yet. Add VITE_VAPID_PUBLIC_KEY and redeploy.", "error");
      return;
    }
    if (Notification.permission === "denied") {
      toast("Notifications are blocked for this site. Allow them in the browser's site settings.", "error");
      return;
    }

    setPushBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        toast("Notification permission was not granted.", "error");
        return;
      }

      let registration = await navigator.serviceWorker.getRegistration();
      if (!registration) {
        registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      }
      registration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<never>((_, reject) =>
          window.setTimeout(
            () => reject(new Error("The offline worker did not start. Reload once, then try again.")),
            12_000
          )
        )
      ]);

      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
        }));
      await savePushSubscription(subscription.toJSON());
      toast("Daily reminder enabled.", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not enable notifications.", "error");
    } finally {
      setPushBusy(false);
    }
  }

  async function exportData() {
    setBusy("export");
    try {
      const data = await exportMyData();
      downloadJson(`tracker-export-${new Date().toISOString().slice(0, 10)}.json`, data);
      toast("Export downloaded.", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not export data.", "error");
    } finally {
      setBusy(null);
    }
  }

  async function resetData() {
    if (!window.confirm("Delete all food logs, water, weight and saved meals? Your account stays.")) return;
    setBusy("reset");
    try {
      await resetMyData();
      void queryClient.invalidateQueries();
      toast("Your tracking data was reset.", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not reset data.", "error");
    } finally {
      setBusy(null);
    }
  }

  async function removeAccount() {
    if (!window.confirm("Delete your account and all your data permanently? This cannot be undone.")) return;
    setBusy("delete");
    try {
      await deleteAccount();
      await signOut();
      if (isDemo) toast("Demo data reset.", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not delete the account.", "error");
    } finally {
      setBusy(null);
    }
  }

  if (!profile) return null;

  return (
    <div className="space-y-6">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Your account</p>
        <h1 className="mt-1.5 text-[30px] font-semibold tracking-[-0.04em]">Settings</h1>
        <p className="mt-1 text-[13px] text-muted-foreground">Targets, units, reminders and your data.</p>
      </header>

      <Section icon={UserRound} title="Profile" description="How the app addresses you and counts your day.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label-base" htmlFor="display-name">Display name</label>
            <Input
              id="display-name"
              defaultValue={profile.display_name}
              onBlur={(event) => {
                if (event.target.value.trim() && event.target.value.trim() !== profile.display_name) {
                  void updateProfile({ display_name: event.target.value.trim() });
                }
              }}
            />
          </div>
          <div>
            <label className="label-base" htmlFor="email">Email</label>
            <Input id="email" value={profile.email} disabled />
          </div>
          <div>
            <label className="label-base" htmlFor="timezone-setting">Timezone</label>
            <Select id="timezone-setting" value={profile.timezone} onChange={(event) => void updateProfile({ timezone: event.target.value })}>
              {TIMEZONES.map((zone) => <option key={zone}>{zone}</option>)}
            </Select>
          </div>
          <div>
            <label className="label-base" htmlFor="day-start">Day starts at</label>
            <Select id="day-start" value={profile.day_start_hour} onChange={(event) => void updateProfile({ day_start_hour: Number(event.target.value) })}>
              {Array.from({ length: 12 }).map((_, hour) => (
                <option key={hour} value={hour}>{hour === 0 ? "12:00 AM" : `${hour}:00 AM`}</option>
              ))}
            </Select>
          </div>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label-base" htmlFor="units">Units</label>
            <Select id="units" value={profile.units} onChange={(event) => void updateProfile({ units: event.target.value as UnitSystem })}>
              <option value="metric">Metric (kg, cm)</option>
              <option value="imperial">Imperial (lb, ft)</option>
            </Select>
          </div>
          <div>
            <label className="label-base" htmlFor="theme">Appearance</label>
            <Select id="theme" value={profile.theme} onChange={(event) => void updateProfile({ theme: event.target.value as ThemePreference })}>
              <option value="system">Follow system</option>
              <option value="dark">Dark</option>
              <option value="light">Light</option>
            </Select>
          </div>
        </div>
      </Section>

      <GoalSettings profileId={profile.id} goals={goalsQuery.data ?? null} onSaved={() => void queryClient.invalidateQueries({ queryKey: ["goals"] })} />

      <WaterSettings profile={profile} onSave={(patch) => updateProfile(patch)} />

      <Section icon={Bell} title="Reminders" description="One daily nudge at 8:00 PM in your timezone.">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[12px] font-medium">Daily reminder</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">A quiet reminder if you have not logged by evening.</p>
          </div>
          <Button variant="outline" onClick={requestNotifications} disabled={pushBusy}>
            <Bell className="size-4" /> {pushBusy ? "Enabling…" : "Enable notifications"}
          </Button>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <div>
            <p className="text-[12px] font-medium">Weekly leaderboard</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Show your goal-hit days to friends.</p>
          </div>
          <Switch
            checked={profile.leaderboard_opt_in}
            onCheckedChange={(next) => void updateProfile({ leaderboard_opt_in: next })}
            label="Show me on the leaderboard"
          />
        </div>
      </Section>

      <Section icon={Sparkles} title="AI usage" description="Natural-language parsing has a daily cap to keep the app free.">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-[22px] font-semibold numeric">
              {usageQuery.data?.requests ?? 0}
              <span className="text-[12px] font-normal text-muted-foreground"> / {usageQuery.data?.limit ?? 30} today</span>
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              Cached foods and saved meals do not use AI requests.
            </p>
          </div>
          <div className="h-2 w-32 overflow-hidden rounded-full bg-track">
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${Math.min(100, ((usageQuery.data?.requests ?? 0) / (usageQuery.data?.limit ?? 30)) * 100)}%` }}
            />
          </div>
        </div>
      </Section>

      <Section icon={Download} title="Your data" description="Export or clear everything. You own this.">
        <div className="space-y-2">
          <Button variant="outline" className="w-full justify-start" onClick={exportData} disabled={busy !== null}>
            <Download className="size-4" /> Export all data as JSON
            <ChevronRight className="ml-auto size-3.5 text-muted-foreground" />
          </Button>
          <Button variant="outline" className="w-full justify-start text-destructive hover:text-destructive" onClick={resetData} disabled={busy !== null}>
            <Trash2 className="size-4" /> Reset tracking data
            <ChevronRight className="ml-auto size-3.5 text-muted-foreground" />
          </Button>
          <Button variant="ghost" className="w-full justify-start text-destructive hover:text-destructive" onClick={removeAccount} disabled={busy !== null}>
            <Trash2 className="size-4" /> Delete account
          </Button>
        </div>
      </Section>

      {profile.role === "admin" && (
        <Link to="/admin" className="flex items-center justify-between rounded-xl border border-primary/25 bg-primary/[0.06] p-4 transition-colors hover:bg-primary/10">
          <div className="flex items-center gap-3">
            <Shield className="size-4 text-primary" />
            <div>
              <p className="text-[12px] font-semibold">Admin console</p>
              <p className="text-[10px] text-muted-foreground">Users, shared foods and logs</p>
            </div>
          </div>
          <ChevronRight className="size-4 text-primary" />
        </Link>
      )}

      {!isDemo && (
        <Button variant="ghost" className="w-full" onClick={() => void signOut()}>
          <LogOut className="size-4" /> Sign out
        </Button>
      )}
      <p className="pb-4 text-center text-[10px] text-muted-foreground">
        Tracker · A small, free calorie tracker. Not medical advice.
      </p>
    </div>
  );
}

function GoalSettings({ profileId, goals, onSaved }: { profileId: string; goals: import("@/lib/types").Goals | null; onSaved: () => void }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const initial = useMemo<GoalCalculatorInput>(() => {
    if (!goals) return defaultGoalInput();
    return {
      age: goals.age,
      sex: goals.sex,
      height_cm: goals.height_cm,
      weight_kg: goals.weight_kg,
      target_weight_kg: goals.target_weight_kg,
      activity_level: goals.activity_level,
      goal_type: goals.goal_type,
      rate: goals.rate,
      calorie_override: goals.calories,
      protein_override: goals.protein_g,
      carbs_override: goals.carbs_g,
      fat_override: goals.fat_g
    };
  }, [goals]);
  const [input, setInput] = useState<GoalCalculatorInput>(initial);
  const [attempted, setAttempted] = useState(false);
  const plan = useMemo(() => calculateGoals(input), [input]);
  const ageInvalid = attempted && (input.age < 13 || input.age > 100);
  const heightInvalid = attempted && (input.height_cm < 80 || input.height_cm > 260);
  const weightInvalid = attempted && (input.weight_kg < 25 || input.weight_kg > 400);

  useEffect(() => {
    setInput(initial);
  }, [initial]);

  function update<K extends keyof GoalCalculatorInput>(key: K, value: GoalCalculatorInput[K]) {
    setInput((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setAttempted(true);
    const invalid = validateGoalInput(input);
    if (invalid) {
      toast(invalid, "error");
      return;
    }
    setBusy(true);
    try {
      const next = goalsFromCalculator(input);
      await saveGoals(profileId, { ...next, user_id: profileId });
      onSaved();
      setOpen(false);
      toast("Daily targets updated.", "success");
    } catch (error) {
      toast(errorMessage(error, "Could not update targets."), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section icon={Sparkles} title="Daily targets" description="Recalculate from your body stats, or set calories manually.">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex gap-6">
          {[
            ["Calories", goals?.calories ?? plan.calories, "kcal"],
            ["Protein", goals?.protein_g ?? plan.protein_g, "g"],
            ["Carbs", goals?.carbs_g ?? plan.carbs_g, "g"],
            ["Fat", goals?.fat_g ?? plan.fat_g, "g"]
          ].map(([label, value, unit]) => (
            <div key={label}>
              <p className="text-[20px] font-semibold leading-none numeric">{formatNumber(Number(value))}<span className="ml-0.5 text-[10px] font-normal text-muted-foreground">{unit}</span></p>
              <p className="mt-1 text-[9px] uppercase tracking-wide text-muted-foreground">{label}</p>
            </div>
          ))}
        </div>
        <Button variant="outline" onClick={() => { setInput(initial); setOpen((current) => !current); }}>
          {open ? "Close" : "Adjust targets"}
        </Button>
      </div>

      {open && (
        <form onSubmit={submit} className="mt-5 space-y-4 border-t border-border pt-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label-base" htmlFor="settings-age">Age</label>
              <NumberField id="settings-age" min={13} max={100} invalid={ageInvalid} value={input.age} onChange={(value) => update("age", value)} />
            </div>
            <div>
              <label className="label-base" htmlFor="settings-height">Height cm</label>
              <NumberField id="settings-height" min={80} max={260} invalid={heightInvalid} value={input.height_cm} onChange={(value) => update("height_cm", value)} />
            </div>
            <div>
              <label className="label-base" htmlFor="settings-weight">Weight kg</label>
              <NumberField id="settings-weight" min={25} max={400} step={0.1} invalid={weightInvalid} value={input.weight_kg} onChange={(value) => update("weight_kg", value)} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label-base" htmlFor="settings-sex">Sex used for BMR</label>
              <Select id="settings-sex" value={input.sex} onChange={(event) => update("sex", event.target.value as BiologicalSex)}>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other / prefer not to say</option>
              </Select>
            </div>
            <div>
              <label className="label-base" htmlFor="settings-activity">Activity</label>
              <Select id="settings-activity" value={input.activity_level} onChange={(event) => update("activity_level", event.target.value as ActivityLevel)}>
                {(Object.keys(ACTIVITY_LABELS) as ActivityLevel[]).map((level) => <option key={level} value={level}>{ACTIVITY_LABELS[level].label}</option>)}
              </Select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label-base" htmlFor="settings-goal">Goal</label>
              <Select id="settings-goal" value={input.goal_type} onChange={(event) => update("goal_type", event.target.value as GoalType)}>
                {(Object.keys(GOAL_LABELS) as GoalType[]).map((goal) => <option key={goal} value={goal}>{GOAL_LABELS[goal]}</option>)}
              </Select>
            </div>
            <div>
              <label className="label-base" htmlFor="settings-rate">Pace</label>
              <Select id="settings-rate" value={input.rate} onChange={(event) => update("rate", event.target.value as GoalRate)} disabled={input.goal_type === "maintain"}>
                {(Object.keys(RATE_LABELS) as GoalRate[]).map((rate) => <option key={rate} value={rate}>{RATE_LABELS[rate].label} · {RATE_LABELS[rate].delta} kcal</option>)}
              </Select>
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between gap-3">
              <label className="label-base">Daily targets</label>
              <button
                type="button"
                className="text-[10px] font-medium text-primary hover:underline"
                onClick={() => setInput((current) => ({
                  ...current,
                  calorie_override: null,
                  protein_override: null,
                  carbs_override: null,
                  fat_override: null
                }))}
              >
                Use suggested values
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="label-base" htmlFor="settings-calories">Calories</label>
                <Input
                  id="settings-calories"
                  type="number"
                  min={800}
                  max={8000}
                  placeholder={`${plan.calories}`}
                  value={input.calorie_override ?? ""}
                  onChange={(event) => update("calorie_override", event.target.value ? Number(event.target.value) : null)}
                />
              </div>
              <div>
                <label className="label-base" htmlFor="settings-protein">Protein (g)</label>
                <Input
                  id="settings-protein"
                  type="number"
                  min={20}
                  max={400}
                  placeholder={`${plan.protein_g}`}
                  value={input.protein_override ?? ""}
                  onChange={(event) => update("protein_override", event.target.value ? Number(event.target.value) : null)}
                />
              </div>
              <div>
                <label className="label-base" htmlFor="settings-carbs">Carbs (g)</label>
                <Input
                  id="settings-carbs"
                  type="number"
                  min={0}
                  max={800}
                  placeholder={`${plan.carbs_g}`}
                  value={input.carbs_override ?? ""}
                  onChange={(event) => update("carbs_override", event.target.value ? Number(event.target.value) : null)}
                />
              </div>
              <div>
                <label className="label-base" htmlFor="settings-fat">Fat (g)</label>
                <Input
                  id="settings-fat"
                  type="number"
                  min={0}
                  max={300}
                  placeholder={`${plan.fat_g}`}
                  value={input.fat_override ?? ""}
                  onChange={(event) => update("fat_override", event.target.value ? Number(event.target.value) : null)}
                />
              </div>
            </div>
            <p className="mt-1.5 text-[10px] text-muted-foreground">
              Clear a field to use the suggested value. Editing calories does not automatically recalculate macros.
            </p>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-primary/20 bg-primary/[0.06] px-3 py-2 text-[11px]">
            <span className="text-muted-foreground">New target</span>
            <span className="font-semibold text-primary">{plan.calories} kcal · {plan.protein_g}p / {plan.carbs_g}c / {plan.fat_g}f</span>
          </div>
          <Button type="submit" className="w-full" disabled={busy}>{busy ? "Saving…" : "Save targets"}</Button>
        </form>
      )}
    </Section>
  );
}

type WaterUnit = "ml" | "l" | "cups";

function waterDisplay(ml: number, unit: WaterUnit, cupMl: number) {
  if (unit === "l") return String(Math.round((ml / 1000) * 100) / 100);
  if (unit === "cups") return String(Math.round((ml / Math.max(1, cupMl)) * 10) / 10);
  return String(Math.round(ml));
}

function waterMl(value: number, unit: WaterUnit, cupMl: number) {
  if (!Number.isFinite(value)) return 0;
  if (unit === "l") return value * 1000;
  if (unit === "cups") return value * cupMl;
  return value;
}

function WaterSettings({
  profile,
  onSave
}: {
  profile: Profile;
  onSave: (patch: { water_goal_ml: number; water_cup_ml: number }) => Promise<void> | void;
}) {
  const { toast } = useToast();
  const [unit, setUnit] = useState<WaterUnit>("ml");
  const [goalText, setGoalText] = useState(() => waterDisplay(profile.water_goal_ml, "ml", profile.water_cup_ml));
  const [cupMl, setCupMl] = useState(profile.water_cup_ml);
  const [busy, setBusy] = useState(false);
  const [attempted, setAttempted] = useState(false);

  useEffect(() => {
    setUnit("ml");
    setGoalText(waterDisplay(profile.water_goal_ml, "ml", profile.water_cup_ml));
    setCupMl(profile.water_cup_ml);
  }, [profile.water_goal_ml, profile.water_cup_ml]);

  const currentMl = waterMl(Number(goalText), unit, cupMl);
  const goalInvalid = attempted && (!Number.isFinite(currentMl) || currentMl < 250 || currentMl > 10000);
  const cupInvalid = attempted && (!Number.isFinite(cupMl) || cupMl < 50 || cupMl > 1000);

  function changeUnit(next: WaterUnit) {
    const ml = waterMl(Number(goalText), unit, cupMl);
    setUnit(next);
    setGoalText(waterDisplay(ml, next, cupMl));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setAttempted(true);
    const safeCup = Math.round(cupMl);
    const safeMl = Math.round(currentMl);
    if (!Number.isFinite(safeMl) || safeMl < 250 || safeMl > 10000) {
      toast("Set a daily water goal between 250 ml and 10 L.", "error");
      return;
    }
    if (!Number.isFinite(safeCup) || safeCup < 50 || safeCup > 1000) {
      toast("Cup size should be between 50 ml and 1000 ml.", "error");
      return;
    }
    setBusy(true);
    try {
      await onSave({ water_goal_ml: safeMl, water_cup_ml: safeCup });
      setCupMl(safeCup);
      setGoalText(waterDisplay(safeMl, unit, safeCup));
    } finally {
      setBusy(false);
    }
  }

  const cups = currentMl / Math.max(1, cupMl);

  return (
    <Section icon={Droplets} title="Water tracking" description="Set the goal once, then log by cup or litre.">
      <form className="space-y-4" onSubmit={save}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label-base" htmlFor="water-goal">Daily goal</label>
            <div className="flex gap-2">
              <Input
                id="water-goal"
                type="text"
                inputMode="decimal"
                value={goalText}
                aria-invalid={goalInvalid}
                className={goalInvalid ? "border-destructive focus-visible:ring-destructive" : ""}
                onChange={(event) => setGoalText(event.target.value)}
              />
              <Select
                aria-label="Water goal unit"
                value={unit}
                onChange={(event) => changeUnit(event.target.value as WaterUnit)}
                className="w-[104px] shrink-0"
              >
                <option value="ml">ml</option>
                <option value="l">litres</option>
                <option value="cups">cups</option>
              </Select>
            </div>
          </div>
          <div>
            <label className="label-base" htmlFor="cup-size">Cup size</label>
            <div className="flex items-center gap-2">
              <NumberField
                id="cup-size"
                min={50}
                max={1000}
                step={10}
                invalid={cupInvalid}
                value={cupMl}
                onChange={setCupMl}
              />
              <span className="text-[12px] text-muted-foreground">ml</span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface/40 px-3 py-2.5">
          <p className="text-[11px] text-muted-foreground">
            <span className="font-semibold text-foreground numeric">{Math.round(currentMl)} ml</span>
            <span className="mx-1.5">·</span>
            <span className="font-semibold text-foreground numeric">{(currentMl / 1000).toFixed(2)} L</span>
            <span className="mx-1.5">·</span>
            <span className="font-semibold text-foreground numeric">{Math.round(cups * 10) / 10} cups</span>
          </p>
          <Button type="submit" size="sm" disabled={busy}>{busy ? "Saving…" : "Save water goal"}</Button>
        </div>
      </form>
    </Section>
  );
}

function Section({
  icon: Icon,
  title,
  description,
  children
}: {
  icon: typeof UserRound;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="mb-4 flex items-start gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted-foreground">
          <Icon className="size-4" />
        </span>
        <div>
          <h2 className="text-[13px] font-semibold">{title}</h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{description}</p>
        </div>
      </div>
      {children}
    </Card>
  );
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  return Uint8Array.from([...rawData].map((char) => char.charCodeAt(0)));
}

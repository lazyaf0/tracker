import { Globe2, Lock, Pencil, Search, Shield, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/auth";
import {
  getAllFoods,
  getAdminLogs,
  getAdminUsers,
  getAppSettings,
  publishEntry,
  publishFood,
  updateAppSettings,
  updateFood
} from "@/lib/api";
import { formatDateKey, timeLabel } from "@/lib/date";
import { normalizeNutrients } from "@/lib/nutrients";
import { formatNumber, normalizeText } from "@/lib/utils";
import type { Food } from "@/lib/types";

type Tab = "users" | "logs" | "foods";

export function AdminPage() {
  const { profile } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("users");
  const [selectedUser, setSelectedUser] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [editingFood, setEditingFood] = useState<Food | null>(null);

  const usersQuery = useQuery({ queryKey: ["admin-users"], queryFn: getAdminUsers, enabled: profile?.role === "admin" });
  const logsQuery = useQuery({
    queryKey: ["admin-logs", selectedUser],
    queryFn: () => getAdminLogs(selectedUser!),
    enabled: profile?.role === "admin" && Boolean(selectedUser)
  });
  const foodsQuery = useQuery({ queryKey: ["admin-foods"], queryFn: getAllFoods, enabled: profile?.role === "admin" });
  const settingsQuery = useQuery({ queryKey: ["app-settings"], queryFn: getAppSettings, enabled: profile?.role === "admin" });

  const selectedName = usersQuery.data?.find((user) => user.id === selectedUser)?.display_name;
  const filteredFoods = useMemo(() => {
    const seen = new Set<string>();
    return [...(foodsQuery.data ?? [])]
      .filter((food) => `${food.name} ${food.brand ?? ""}`.toLowerCase().includes(search.toLowerCase()))
      .sort((a, b) => Number(b.is_public) - Number(a.is_public) || Number(b.is_verified) - Number(a.is_verified))
      .filter((food) => {
        const key = food.barcode?.trim() || normalizeText(food.name);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }, [foodsQuery.data, search]);

  if (profile?.role !== "admin") {
    return (
      <Card className="p-8 text-center">
        <Shield className="mx-auto size-6 text-muted-foreground" />
        <p className="mt-2 text-[14px] font-semibold">Admins only</p>
        <p className="mt-1 text-[12px] text-muted-foreground">This area is available to the first account only.</p>
        <Button className="mt-4" variant="outline" onClick={() => window.history.back()}>Go back</Button>
      </Card>
    );
  }

  async function shareFood(foodId: string, name: string) {
    if (!window.confirm(`Publish "${name}" to every user's food cache?`)) return;
    setBusy(foodId);
    try {
      await publishFood(foodId);
      void queryClient.invalidateQueries({ queryKey: ["admin-foods"] });
      toast("Food published.", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not publish food.", "error");
    } finally {
      setBusy(null);
    }
  }

  async function shareEntry(entryId: string, name: string) {
    if (!window.confirm(`Publish "${name || "this entry"}" as a shared saved meal? Its foods become public.`)) return;
    setBusy(entryId);
    try {
      await publishEntry(entryId, name || "Shared meal");
      void queryClient.invalidateQueries({ queryKey: ["admin-logs", selectedUser] });
      toast("Entry published as a saved meal.", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not publish the entry.", "error");
    } finally {
      setBusy(null);
    }
  }

  async function toggleSetting(key: "signups_enabled" | "leaderboard_enabled", value: boolean) {
    try {
      await updateAppSettings({ [key]: value });
      void queryClient.invalidateQueries({ queryKey: ["app-settings"] });
      toast("App setting updated.", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not update the setting.", "error");
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Owner tools</p>
          <h1 className="mt-1.5 text-[30px] font-semibold tracking-[-0.04em]">Admin</h1>
          <p className="mt-1 text-[13px] text-muted-foreground">Users, logs and the shared food cache.</p>
        </div>
        <Link to="/settings" className="text-[11px] text-muted-foreground hover:text-foreground">Back to settings</Link>
      </header>

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ["Users", usersQuery.data?.length ?? 0, "registered"],
          ["Foods", foodsQuery.data?.length ?? 0, "in cache"],
          ["Signups", settingsQuery.data?.signups_enabled ? "Open" : "Closed", "public registration"]
        ].map(([label, value, hint]) => (
          <Card key={label} className="p-4">
            <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{label}</p>
            <p className="mt-2 text-[24px] font-semibold leading-none">{value}</p>
            <p className="mt-1 text-[10px] text-muted-foreground">{hint}</p>
          </Card>
        ))}
      </div>

      <Card className="p-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[12px] font-medium">Allow new signups</p>
              <p className="text-[10px] text-muted-foreground">Turn off after your friends have joined.</p>
            </div>
            <Switch checked={Boolean(settingsQuery.data?.signups_enabled)} onCheckedChange={(value) => void toggleSetting("signups_enabled", value)} label="Allow signups" />
          </div>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[12px] font-medium">Leaderboard enabled</p>
              <p className="text-[10px] text-muted-foreground">Hide the board without deleting data.</p>
            </div>
            <Switch checked={Boolean(settingsQuery.data?.leaderboard_enabled)} onCheckedChange={(value) => void toggleSetting("leaderboard_enabled", value)} label="Leaderboard enabled" />
          </div>
        </div>
      </Card>

      <div className="flex gap-1 rounded-lg border border-border bg-surface/40 p-1">
        {([
          ["users", "Users", Users],
          ["logs", "Logs", Search],
          ["foods", "Foods", Globe2]
        ] as const).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-[12px] font-medium transition-colors ${tab === id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"}`}
          >
            <Icon className="size-3.5" /> {label}
          </button>
        ))}
      </div>

      {tab === "users" && (
        <Card className="overflow-hidden">
          {usersQuery.isLoading ? (
            <div className="space-y-2 p-4">{Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-14" />)}</div>
          ) : (
            <div className="divide-y divide-border">
              {usersQuery.data?.map((user) => (
                <button
                  key={user.id}
                  type="button"
                  onClick={() => {
                    setSelectedUser(user.id);
                    setTab("logs");
                  }}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface/50"
                >
                  <span className="flex size-8 items-center justify-center rounded-full bg-surface-2 text-[11px] font-semibold">
                    {(user.display_name || user.email).slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-semibold">{user.display_name || "Unnamed"} {user.role === "admin" && <Badge className="ml-1 border-primary/30 text-primary">admin</Badge>}</p>
                    <p className="truncate text-[10px] text-muted-foreground">{user.email} · {user.entry_count} entries · {user.ai_requests_7d} AI/7d</p>
                  </div>
                  <span className="text-[10px] text-muted-foreground">View logs</span>
                </button>
              ))}
            </div>
          )}
        </Card>
      )}

      {tab === "logs" && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
            <div>
              <p className="text-[12px] font-semibold">{selectedName ? `${selectedName}'s recent logs` : "Recent logs"}</p>
              <p className="text-[10px] text-muted-foreground">Select a user first, then publish an entry to share it.</p>
            </div>
            {selectedUser && <Button variant="ghost" size="sm" onClick={() => setSelectedUser(null)}>Clear</Button>}
          </div>
          {!selectedUser ? (
            <div className="p-8 text-center text-[11px] text-muted-foreground">Open Users and choose someone to inspect their logs.</div>
          ) : logsQuery.isLoading ? (
            <div className="space-y-2 p-4">{Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-16" />)}</div>
          ) : logsQuery.data?.length ? (
            <div className="divide-y divide-border">
              {logsQuery.data.map((entry) => {
                const calories = entry.items.reduce((sum, item) => sum + Number(item.calories || 0), 0);
                return (
                  <div key={entry.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-medium">{entry.raw_input || "Entry"}</p>
                      <p className="mt-0.5 text-[10px] text-muted-foreground">
                        {formatDateKey(entry.local_date, "d MMM")} · {timeLabel(entry.logged_at)} · {formatNumber(calories)} kcal
                      </p>
                    </div>
                    <Badge className="border-border/70 text-[9px] text-muted-foreground">Unpublished</Badge>
                    <Button size="sm" variant="outline" onClick={() => shareEntry(entry.id, entry.raw_input || "Shared meal")} disabled={busy !== null}>
                      {busy === entry.id ? "Sharing…" : "Publish"}
                    </Button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-8 text-center text-[11px] text-muted-foreground">No logs for this user yet.</div>
          )}
        </Card>
      )}

      {tab === "foods" && (
        <Card className="overflow-hidden">
          <div className="border-b border-border p-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search foods…" className="pl-9" />
            </div>
          </div>
          <div className="divide-y divide-border">
            {filteredFoods.map((food) => (
              <div key={food.id} className="flex items-center gap-3 px-4 py-3">
                <div className="flex size-8 items-center justify-center rounded-full bg-surface-2 text-muted-foreground">
                  {food.is_public ? <Globe2 className="size-3.5" /> : <Lock className="size-3.5" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-medium">{food.name}</p>
                  <p className="truncate text-[10px] text-muted-foreground">
                    {food.brand || food.source} · {formatNumber(food.per100g.calories)} kcal/100g
                  </p>
                </div>
                {food.is_public ? (
                  <Badge className="border-primary/30 text-primary">Public</Badge>
                ) : (
                  <Badge className="border-border/70 text-[9px] text-muted-foreground">{food.is_verified ? "Unpublished" : "Needs review"}</Badge>
                )}
                <Button size="icon-sm" variant="ghost" aria-label={`Edit ${food.name}`} onClick={() => setEditingFood(food)}>
                  <Pencil className="size-3.5" />
                </Button>
                {!food.is_public && (
                  <Button size="sm" variant="outline" onClick={() => shareFood(food.id, food.name)} disabled={busy !== null}>
                    {busy === food.id ? "Sharing…" : "Publish"}
                  </Button>
                )}
              </div>
            ))}
            {!filteredFoods.length && <div className="p-8 text-center text-[11px] text-muted-foreground">No foods match that search.</div>}
          </div>
        </Card>
      )}

      <FoodEditSheet food={editingFood} onClose={() => setEditingFood(null)} />
    </div>
  );
}

function FoodEditSheet({ food, onClose }: { food: Food | null; onClose: () => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    name: "",
    brand: "",
    barcode: "",
    servingName: "",
    servingGrams: "",
    defaultUnit: "g",
    calories: "",
    carbs: "",
    protein: "",
    fat: "",
    fiber: "",
    sugar: "",
    sodium: "",
    isPublic: false,
    isVerified: false
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!food) return;
    setForm({
      name: food.name,
      brand: food.brand ?? "",
      barcode: food.barcode ?? "",
      servingName: food.serving_name ?? "",
      servingGrams: food.serving_grams == null ? "" : String(food.serving_grams),
      defaultUnit: food.default_unit || "g",
      calories: String(food.per100g.calories ?? 0),
      carbs: String(food.per100g.carbs ?? 0),
      protein: String(food.per100g.protein ?? 0),
      fat: String(food.per100g.fat ?? 0),
      fiber: String(food.per100g.fiber ?? 0),
      sugar: String(food.per100g.sugar ?? 0),
      sodium: String(food.per100g.sodium_mg ?? 0),
      isPublic: food.is_public,
      isVerified: food.is_verified
    });
  }, [food]);

  function set(key: keyof typeof form, value: string | boolean) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function save() {
    if (!food) return;
    if (!form.name.trim()) {
      toast("Give the food a name.", "error");
      return;
    }
    setSaving(true);
    try {
      const per100g = normalizeNutrients({
        ...food.per100g,
        calories: Number(form.calories) || 0,
        carbs: Number(form.carbs) || 0,
        protein: Number(form.protein) || 0,
        fat: Number(form.fat) || 0,
        fiber: Number(form.fiber) || 0,
        sugar: Number(form.sugar) || 0,
        sodium_mg: Number(form.sodium) || 0
      });
      await updateFood(food.id, {
        name: form.name.trim(),
        brand: form.brand.trim() || null,
        barcode: form.barcode.trim() || null,
        serving_name: form.servingName.trim() || null,
        serving_grams: form.servingGrams ? Number(form.servingGrams) : null,
        default_unit: form.defaultUnit.trim() || "g",
        per100g,
        is_public: form.isPublic,
        is_verified: form.isVerified
      });
      void queryClient.invalidateQueries({ queryKey: ["admin-foods"] });
      void queryClient.invalidateQueries({ queryKey: ["foods"] });
      toast("Food updated.", "success");
      onClose();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not update the food.", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open={Boolean(food)}
      onClose={onClose}
      title="Edit food"
      description="Changes apply to this food everywhere it is used. Ingredient logs keep their saved snapshot."
      footer={
        <div className="flex justify-end gap-2 pb-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={() => void save()} disabled={saving}>{saving ? "Saving…" : "Save food"}</Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1.5 sm:col-span-2">
            <span className="label-base">Name</span>
            <Input value={form.name} onChange={(event) => set("name", event.target.value)} />
          </label>
          <label className="space-y-1.5">
            <span className="label-base">Brand</span>
            <Input value={form.brand} onChange={(event) => set("brand", event.target.value)} />
          </label>
          <label className="space-y-1.5">
            <span className="label-base">Barcode</span>
            <Input value={form.barcode} onChange={(event) => set("barcode", event.target.value)} />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {([
            ["calories", "Calories /100g"],
            ["carbs", "Carbs /100g"],
            ["protein", "Protein /100g"],
            ["fat", "Fat /100g"],
            ["fiber", "Fibre /100g"],
            ["sugar", "Sugar /100g"],
            ["sodium", "Sodium mg"]
          ] as const).map(([key, label]) => (
            <label key={key} className="space-y-1.5">
              <span className="label-base">{label}</span>
              <Input type="number" min={0} step={key === "sodium" ? 1 : 0.1} value={form[key]} onChange={(event) => set(key, event.target.value)} />
            </label>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1.5">
            <span className="label-base">Serving name</span>
            <Input value={form.servingName} onChange={(event) => set("servingName", event.target.value)} />
          </label>
          <label className="space-y-1.5">
            <span className="label-base">Serving grams</span>
            <Input type="number" min={0} value={form.servingGrams} onChange={(event) => set("servingGrams", event.target.value)} />
          </label>
          <label className="space-y-1.5">
            <span className="label-base">Default unit</span>
            <Input value={form.defaultUnit} onChange={(event) => set("defaultUnit", event.target.value)} />
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex items-center justify-between rounded-xl border border-border p-3">
            <div>
              <p className="text-[12px] font-medium">Public food</p>
              <p className="text-[10px] text-muted-foreground">Available to every user.</p>
            </div>
            <Switch checked={form.isPublic} onCheckedChange={(value) => { set("isPublic", value); if (value) set("isVerified", true); }} label="Public food" />
          </div>
          <div className="flex items-center justify-between rounded-xl border border-border p-3">
            <div>
              <p className="text-[12px] font-medium">Verified</p>
              <p className="text-[10px] text-muted-foreground">Reviewed by an admin.</p>
            </div>
            <Switch checked={form.isVerified} onCheckedChange={(value) => set("isVerified", value)} label="Verified" />
          </div>
        </div>
      </div>
    </Sheet>
  );
}

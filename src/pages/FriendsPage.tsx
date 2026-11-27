import { Crown, Flame, Medal, Trophy, Users } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/auth";
import { getLeaderboard, todayFor } from "@/lib/api";
import { startOfWeekKey } from "@/lib/date";
import { formatNumber } from "@/lib/utils";

export function FriendsPage() {
  const { profile, patchProfile } = useAuth();
  const queryClient = useQueryClient();
  const today = profile ? todayFor(profile) : new Date().toISOString().slice(0, 10);
  const leaderboardQuery = useQuery({
    queryKey: ["leaderboard", startOfWeekKey(today)],
    queryFn: () => getLeaderboard(startOfWeekKey(today)),
    enabled: Boolean(profile)
  });

  async function toggleOptIn(next: boolean) {
    await patchProfile({ leaderboard_opt_in: next });
    void queryClient.invalidateQueries({ queryKey: ["leaderboard"] });
  }

  return (
    <div className="space-y-5">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">This week</p>
        <h1 className="mt-1.5 text-[30px] font-semibold tracking-[-0.04em]">Friends</h1>
        <p className="mt-1 text-[13px] text-muted-foreground">A gentle leaderboard for calorie and protein consistency.</p>
      </header>

      <Card className="flex flex-wrap items-center justify-between gap-4 p-4">
        <div className="flex items-start gap-3">
          <div className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Users className="size-4" />
          </div>
          <div>
            <p className="text-[13px] font-semibold">Join the weekly board</p>
            <p className="mt-0.5 max-w-md text-[11px] leading-relaxed text-muted-foreground">
              Only your name, goal-hit days and streak show. Your food logs stay private.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-muted-foreground">{profile?.leaderboard_opt_in ? "Visible" : "Hidden"}</span>
          <Switch checked={Boolean(profile?.leaderboard_opt_in)} onCheckedChange={(next) => void toggleOptIn(next)} label="Join leaderboard" />
        </div>
      </Card>

      {!profile?.leaderboard_opt_in && (
        <Card className="border-dashed p-5 text-center">
          <Trophy className="mx-auto size-6 text-muted-foreground" />
          <p className="mt-2 text-[13px] font-medium">You are not on the board yet</p>
          <p className="mx-auto mt-1 max-w-sm text-[11px] leading-relaxed text-muted-foreground">
            Turn on visibility above to see where you stand. There is no pressure — the board rewards consistency, not restriction.
          </p>
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <p className="text-[12px] font-semibold">Weekly standings</p>
            <p className="text-[10px] text-muted-foreground">Calorie goal within ±10% · protein target hit · minimum 3 logged days</p>
          </div>
          <Badge>Mon–Sun</Badge>
        </div>

        {leaderboardQuery.isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-16" />)}
          </div>
        ) : leaderboardQuery.data?.length ? (
          <div className="divide-y divide-border">
            {leaderboardQuery.data.map((row) => (
              <div key={row.user_id} className={`flex items-center gap-3 px-4 py-3.5 ${row.is_me ? "bg-primary/[0.05]" : ""}`}>
                <div className="flex size-8 shrink-0 items-center justify-center">
                  {row.rank === 1 ? (
                    <Crown className="size-5 text-[hsl(40_90%_62%)]" />
                  ) : row.rank === 2 ? (
                    <Medal className="size-4 text-[hsl(210_20%_75%)]" />
                  ) : row.rank === 3 ? (
                    <Medal className="size-4 text-[hsl(28_50%_58%)]" />
                  ) : (
                    <span className="text-[12px] font-semibold text-muted-foreground numeric">{row.rank}</span>
                  )}
                </div>
                <div className="flex size-9 items-center justify-center rounded-full bg-surface-2 text-[12px] font-semibold text-foreground">
                  {row.display_name.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-[12px] font-semibold">{row.display_name}{row.is_me ? " (you)" : ""}</p>
                    {row.is_me && <Badge className="border-primary/30 text-primary">You</Badge>}
                  </div>
                  <p className="mt-0.5 text-[10px] text-muted-foreground">
                    {row.days_logged} days logged · {row.calorie_days} on calories · {row.protein_days} on protein
                  </p>
                </div>
                <div className="w-24 shrink-0">
                  <div className="mb-1 flex justify-end">
                    <span className="text-[11px] font-semibold numeric">{formatNumber(row.score)} pts</span>
                  </div>
                  <Progress value={Math.min(100, (row.score / 35) * 100)} className="h-1.5" indicatorClassName="bg-primary" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-8 text-center">
            <Flame className="mx-auto size-5 text-muted-foreground" />
            <p className="mt-2 text-[12px] font-medium">No one qualifies yet</p>
            <p className="mt-1 text-[11px] text-muted-foreground">Log at least three days this week to appear on the board.</p>
          </div>
        )}
      </Card>

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ["Calorie day", "Within 10% of your calorie goal", "1 point"],
          ["Protein day", "Reach your daily protein target", "1 point"],
          ["Consistency", "Every logged day after the third", "1 point"]
        ].map(([title, copy, points]) => (
          <Card key={title} className="p-3.5">
            <p className="text-[11px] font-semibold">{title}</p>
            <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">{copy}</p>
            <p className="mt-2 text-[10px] font-semibold text-primary">{points}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}

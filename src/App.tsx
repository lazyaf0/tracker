import { Loader2, Leaf } from "lucide-react";
import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/auth";
import { AdminPage } from "@/pages/AdminPage";
import { CalendarPage } from "@/pages/CalendarPage";
import { DashboardPage } from "@/pages/DashboardPage";
import { FoodsPage } from "@/pages/FoodsPage";
import { FriendsPage } from "@/pages/FriendsPage";
import { LoginPage } from "@/pages/LoginPage";
import { OnboardingPage } from "@/pages/OnboardingPage";
import { ProgressPage } from "@/pages/ProgressPage";
import { SavedPage } from "@/pages/SavedPage";
import { SettingsPage } from "@/pages/SettingsPage";

function FullScreenLoader() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background">
      <span className="flex size-11 items-center justify-center rounded-[14px] bg-primary text-primary-foreground">
        <Leaf className="size-5" />
      </span>
      <Loader2 className="size-4 animate-spin text-muted-foreground" />
      <p className="text-[11px] text-muted-foreground">Opening your day…</p>
    </div>
  );
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { loading, session, profile, isDemo, signOut, refreshProfile } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!isDemo && !session) return <Navigate to="/login" replace />;
  if (!profile) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-background px-6 text-center">
        <p className="text-[15px] font-semibold">Your profile is not ready</p>
        <p className="max-w-sm text-[12px] leading-relaxed text-muted-foreground">
          The sign-in worked, but the profile row could not be loaded. Run migrations 0001–0003 in Supabase, then retry or sign in again.
        </p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void refreshProfile()}>Retry</Button>
          <Button variant="ghost" onClick={() => void signOut()}>Sign out</Button>
        </div>
      </div>
    );
  }
  if (!profile.onboarding_complete) return <Navigate to="/onboarding" replace />;
  return <>{children}</>;
}

function OnboardingRoute() {
  const { loading, session, profile, isDemo } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!isDemo && !session) return <Navigate to="/login" replace />;
  if (!profile) return <FullScreenLoader />;
  return <OnboardingPage />;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/onboarding" element={<OnboardingRoute />} />
      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route path="/" element={<DashboardPage />} />
        <Route path="/day/:date" element={<DashboardPage />} />
        <Route path="/calendar" element={<CalendarPage />} />
        <Route path="/progress" element={<ProgressPage />} />
        <Route path="/saved" element={<SavedPage />} />
        <Route path="/foods" element={<FoodsPage />} />
        <Route path="/friends" element={<FriendsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/admin" element={<AdminPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

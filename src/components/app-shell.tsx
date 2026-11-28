import {
  BarChart3,
  Bookmark,
  CalendarDays,
  Carrot,
  ChevronRight,
  LayoutDashboard,
  Menu,
  Settings,
  Shield,
  Users,
  WifiOff
} from "lucide-react";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { Brand } from "@/components/brand";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/auth";
import { flushQueue } from "@/lib/api";
import { cn } from "@/lib/utils";

const nav = [
  { to: "/", label: "Today", icon: LayoutDashboard, end: true },
  { to: "/calendar", label: "Calendar", icon: CalendarDays },
  { to: "/progress", label: "Progress", icon: BarChart3 },
  { to: "/saved", label: "Saved meals", icon: Bookmark },
  { to: "/foods", label: "Food items", icon: Carrot },
  { to: "/friends", label: "Friends", icon: Users }
];

const pageTitles: Record<string, string> = {
  "/calendar": "Calendar",
  "/progress": "Progress",
  "/saved": "Saved meals",
  "/foods": "Food items",
  "/friends": "Friends",
  "/settings": "Settings",
  "/admin": "Admin"
};

export function AppShell() {
  const { profile, isDemo, signOut } = useAuth();
  const { toast } = useToast();
  const [navOpen, setNavOpen] = useState(false);
  const queryClient = useQueryClient();
  const location = useLocation();
  const title = pageTitles[location.pathname] ?? "Today";
  const isToday = location.pathname === "/" || location.pathname.startsWith("/day/");

  useEffect(() => {
    let active = true;
    async function syncQueue() {
      if (!navigator.onLine) return;
      try {
        const result = await flushQueue();
        if (active && result.flushed > 0) {
          toast(`${result.flushed} offline ${result.flushed === 1 ? "entry" : "entries"} synced.`, "success");
          void queryClient.invalidateQueries();
        }
      } catch {
        // A retry happens on the next online event.
      }
    }
    void syncQueue();
    window.addEventListener("online", syncQueue);
    return () => {
      active = false;
      window.removeEventListener("online", syncQueue);
    };
  }, [queryClient, toast]);

  return (
    <div className="min-h-dvh bg-background">
      <div className="mx-auto flex min-h-dvh max-w-[1320px]">
        <aside className="sticky top-0 hidden h-dvh w-[238px] shrink-0 flex-col border-r border-border px-4 py-5 lg:flex">
          <div className="px-2">
            <Brand />
          </div>
          <nav className="mt-8 space-y-1" aria-label="Main navigation">
            {nav.map((item) => (
              <SidebarLink key={item.to} {...item} />
            ))}
          </nav>
          <div className="my-5 h-px bg-border" />
          <nav className="space-y-1" aria-label="Account navigation">
            <SidebarLink to="/settings" label="Settings" icon={Settings} />
            {profile?.role === "admin" && <SidebarLink to="/admin" label="Admin" icon={Shield} />}
          </nav>
          <div className="mt-auto">
            {isDemo && (
              <div className="mb-3 flex items-start gap-2 rounded-xl border border-primary/20 bg-primary/[0.06] p-3 text-[11px] leading-relaxed text-muted-foreground">
                <WifiOff className="mt-0.5 size-3.5 shrink-0 text-primary" />
                <span>Demo mode. Data stays in this browser.</span>
              </div>
            )}
            <NavLink
              to="/settings"
              className="flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-surface"
            >
              <span className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-[12px] font-bold text-primary">
                {(profile?.display_name || profile?.email || "T").slice(0, 1).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-semibold">{profile?.display_name || "You"}</span>
                <span className="block truncate text-[10px] text-muted-foreground">{profile?.email}</span>
              </span>
              <ChevronRight className="size-3.5 text-muted-foreground" />
            </NavLink>
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          <header className="safe-top sticky top-0 z-30 border-b border-border/80 bg-background/90 px-4 pb-3 backdrop-blur-md lg:hidden">
            <div className="flex items-center justify-between">
              <Brand compact />
              <p className="text-[13px] font-semibold">{title}</p>
              <div className="flex items-center gap-0.5">
                <MobileLink to="/calendar" label="Calendar" icon={CalendarDays} />
                <button
                  type="button"
                  aria-label="Open menu"
                  onClick={() => setNavOpen(true)}
                  className="flex size-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground"
                >
                  <Menu className="size-[18px]" />
                </button>
              </div>
            </div>
          </header>

          <Sheet
            open={navOpen}
            onClose={() => setNavOpen(false)}
            title="Menu"
            description={profile?.email}
            side="right"
            className="max-w-[310px]"
          >
            <nav className="space-y-1" aria-label="Mobile navigation">
              {nav.map((item) => (
                <DrawerLink key={item.to} {...item} onNavigate={() => setNavOpen(false)} />
              ))}
              <div className="my-3 h-px bg-border" />
              <DrawerLink to="/settings" label="Settings" icon={Settings} onNavigate={() => setNavOpen(false)} />
              {profile?.role === "admin" && (
                <DrawerLink to="/admin" label="Admin" icon={Shield} onNavigate={() => setNavOpen(false)} />
              )}
            </nav>
            {isDemo && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-primary/20 bg-primary/[0.06] p-3 text-[11px] leading-relaxed text-muted-foreground">
                <WifiOff className="mt-0.5 size-3.5 shrink-0 text-primary" />
                Demo mode. Data stays in this browser.
              </div>
            )}
            {!isDemo && (
              <button
                type="button"
                onClick={() => {
                  setNavOpen(false);
                  void signOut();
                }}
                className="mt-5 w-full rounded-lg px-3 py-2 text-left text-[12px] text-muted-foreground hover:bg-surface hover:text-foreground"
              >
                Sign out
              </button>
            )}
          </Sheet>

          <div className={cn("mx-auto w-full px-4 pb-16 pt-4 sm:px-6 lg:px-8 lg:pb-10 lg:pt-7", isToday ? "max-w-5xl" : "max-w-4xl")}>
            <Outlet />
          </div>
        </div>
      </div>
    </div>
  );
}

function SidebarLink({
  to,
  label,
  icon: Icon,
  end
}: {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
}) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn(
          "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors",
          isActive ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-surface hover:text-foreground"
        )
      }
    >
      <Icon className="size-4" />
      {label}
    </NavLink>
  );
}

function DrawerLink({
  to,
  label,
  icon: Icon,
  end,
  onNavigate
}: {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
  onNavigate: () => void;
}) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          "flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium transition-colors",
          isActive ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-surface hover:text-foreground"
        )
      }
    >
      <Icon className="size-4" />
      {label}
    </NavLink>
  );
}

function MobileLink({ to, label, icon: Icon }: { to: string; label: string; icon: typeof CalendarDays }) {
  return (
    <NavLink
      to={to}
      aria-label={label}
      className={({ isActive }) =>
        cn(
          "flex size-9 items-center justify-center rounded-lg transition-colors",
          isActive ? "text-primary" : "text-muted-foreground hover:text-foreground"
        )
      }
    >
      <Icon className="size-[18px]" />
    </NavLink>
  );
}

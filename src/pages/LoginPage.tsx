import { ArrowLeft, ArrowRight, Mail, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/auth";

export function LoginPage() {
  const { session, isDemo, signInWithOtp, verifyOtp } = useAuth();
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);

  if (isDemo) return <Navigate to="/" replace />;
  if (session) return <Navigate to="/" replace />;

  async function sendCode(event: FormEvent) {
    event.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    try {
      await signInWithOtp(email.trim().toLowerCase());
      setStep("code");
      toast("Email sent. First time? Open the confirmation link in your inbox.", "success");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Could not send the code.", "error");
    } finally {
      setBusy(false);
    }
  }

  async function confirmCode(event: FormEvent) {
    event.preventDefault();
    if (!token.trim()) return;
    setBusy(true);
    try {
      await verifyOtp(email.trim().toLowerCase(), token.trim());
    } catch (error) {
      toast(error instanceof Error ? error.message : "That code did not work.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.1fr_0.9fr]">
      <section className="relative hidden overflow-hidden bg-[#0b100c] p-12 text-[#eff5e9] lg:flex lg:flex-col lg:justify-between">
        <div
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{
            backgroundImage:
              "radial-gradient(circle at 20% 18%, rgba(178,240,119,0.16), transparent 34%), radial-gradient(circle at 85% 78%, rgba(105,160,255,0.12), transparent 38%)"
          }}
        />
        <div className="relative">
          <Brand />
        </div>
        <div className="relative max-w-lg">
          <p className="mb-5 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#a8c58f]">Nutrition, without the noise</p>
          <h1 className="text-balance text-[44px] font-medium leading-[1.04] tracking-[-0.045em]">
            Just say what you ate.
            <br />
            We&apos;ll do the numbers.
          </h1>
          <p className="mt-6 max-w-md text-[15px] leading-relaxed text-[#a8b3a5]">
            A private calorie and macro tracker that remembers your food, so logging lunch takes seconds — not minutes.
          </p>
          <div className="mt-10 grid max-w-md grid-cols-3 gap-3">
            {[
              ["Natural language", "No food database maze"],
              ["Your own memory", "Repeats get faster"],
              ["Private by default", "Only you see your logs"]
            ].map(([title, copy]) => (
              <div key={title} className="rounded-xl border border-white/10 bg-white/[0.035] p-3.5">
                <p className="text-[12px] font-semibold text-[#e9f1e3]">{title}</p>
                <p className="mt-1 text-[11px] leading-relaxed text-[#8f9c8c]">{copy}</p>
              </div>
            ))}
          </div>
        </div>
        <p className="relative text-[11px] text-[#6f7d6d]">A small, calm tracker for you and a few friends.</p>
      </section>

      <section className="flex min-h-dvh items-center justify-center px-5 py-10 sm:px-10">
        <div className="w-full max-w-sm">
          <div className="mb-9 lg:hidden">
            <Brand />
          </div>
          <div className="mb-8 flex size-11 items-center justify-center rounded-xl border border-border bg-card">
            {step === "email" ? <Mail className="size-5 text-primary" /> : <ShieldCheck className="size-5 text-primary" />}
          </div>
          <h2 className="text-[30px] font-semibold tracking-[-0.035em]">
            {step === "email" ? "Welcome back" : "Check your email"}
          </h2>
          <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
            {step === "email"
              ? "Sign in with your email. New accounts get a confirmation link; later sign-ins get a six-digit code."
              : `We sent an email to ${email}. First time here? Open the confirmation link in that email. Already signed in before? Enter the six-digit code from the email.`}
          </p>

          {isDemo ? (
            <div className="mt-8 rounded-xl border border-primary/25 bg-primary/10 p-4 text-[13px] leading-relaxed">
              <p className="font-semibold text-primary">Preview mode</p>
              <p className="mt-1 text-muted-foreground">
                Supabase is not configured, so the app is running on local demo data. Sign-in is skipped.
              </p>
            </div>
          ) : step === "email" ? (
            <form className="mt-8 space-y-4" onSubmit={sendCode}>
              <div>
                <label className="label-base" htmlFor="email">
                  Email address
                </label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </div>
              <Button type="submit" size="lg" className="w-full" disabled={busy}>
                {busy ? "Sending…" : "Send email"}
                {!busy && <ArrowRight className="size-4" />}
              </Button>
              <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
                Access is invite-only. Use the email your admin added, or one that has signed in before.
              </p>
            </form>
          ) : (
            <form className="mt-8 space-y-4" onSubmit={confirmCode}>
              <div>
                <label className="label-base" htmlFor="code">
                  Six-digit code
                </label>
                <Input
                  id="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="000000"
                  maxLength={6}
                  value={token}
                  onChange={(event) => setToken(event.target.value.replace(/\D/g, ""))}
                  className="text-center text-xl tracking-[0.4em]"
                  required
                />
              </div>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                New account? Clicking the link in the email signs you in automatically. You do not need to paste the link here.
              </p>
              <Button type="submit" size="lg" className="w-full" disabled={busy}>
                {busy ? "Checking…" : "Sign in"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="w-full gap-1.5 text-muted-foreground"
                onClick={() => {
                  setStep("email");
                  setToken("");
                }}
              >
                <ArrowLeft className="size-3.5" /> Use a different email
              </Button>
            </form>
          )}
        </div>
      </section>
    </main>
  );
}

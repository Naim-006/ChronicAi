"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { useAuthScene } from "@/components/auth/AuthSceneContext";
import {
  AuthGlassCard,
  AuthRoleSwitch,
  AuthSubmitButton,
  AuthTermsLine,
  GoogleAuthButton,
} from "@/components/auth/AuthCardPrimitives";

type Role = "patient" | "doctor";

export default function SignupPage() {
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  const { setRoleMode, triggerOrbitPulse } = useAuthScene();

  const [role, setRole] = useState<Role>("patient");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsEmailConfirmation, setNeedsEmailConfirmation] = useState(false);
  const [registrationPaused, setRegistrationPaused] = useState(false);
  const [doctorRegistrationPaused, setDoctorRegistrationPaused] = useState(false);

  const configured = isSupabaseConfigured();
  const isDoctor = role === "doctor";
  const activeRolePaused = isDoctor ? doctorRegistrationPaused : registrationPaused;

  // Deep link: /signup?role=doctor preselects the doctor account type.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const requested = new URLSearchParams(window.location.search).get("role");
    if (requested === "doctor") setRole("doctor");
    fetch("/api/auth/registration-status")
      .then((r) => r.json())
      .then((d) => {
        setRegistrationPaused(Boolean(d?.patientRegistrationPaused));
        setDoctorRegistrationPaused(Boolean(d?.doctorRegistrationPaused));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setRoleMode(role);
  }, [role, setRoleMode]);

  function switchRole(next: Role) {
    if (next === role) return;
    setRole(next);
    setError(null);
    triggerOrbitPulse();
  }

  async function handleGoogleSignIn() {
    setError(null);
    if (activeRolePaused) {
      setError(
        `New ${isDoctor ? "doctor" : "patient"} registrations are currently paused by the administrator.`
      );
      return;
    }
    if (!configured) {
      setError("Authentication is not configured yet. Please check your Supabase credentials.");
      return;
    }
    setGoogleLoading(true);
    try {
      const supabase = createClient();
      const portal = isDoctor ? "doctor" : "patient";
      const targetRedirect = isDoctor ? "/doctor/register" : "/dashboard";
      const { error: authError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?portal=${portal}&signup=1&redirectTo=${encodeURIComponent(
            targetRedirect
          )}`,
          queryParams: {
            access_type: "offline",
            prompt: "consent",
          },
        },
      });
      if (authError) {
        setError(authError.message);
        setGoogleLoading(false);
      }
    } catch {
      setError("Unable to connect to Google. Please try again.");
      setGoogleLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (activeRolePaused) {
      setError(
        `New ${isDoctor ? "doctor" : "patient"} registrations are currently paused by the administrator.`
      );
      return;
    }

    if (!configured) {
      setError(
        "Authentication isn't configured yet. Add your Supabase credentials to .env.local."
      );
      return;
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const redirectPath = isDoctor ? "/doctor/register" : "/dashboard";
      const { data, error: authError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName, account_type: role },
          emailRedirectTo: `${window.location.origin}/auth/callback?redirectTo=${encodeURIComponent(
            redirectPath
          )}`,
        },
      });

      if (authError) {
        setError(authError.message);
        return;
      }

      if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setError(
          "An account with this email already exists. Sign in instead — an email can only belong to one account type."
        );
        return;
      }

      if (data.session) {
        router.push(isDoctor ? "/doctor/register" : "/dashboard");
        router.refresh();
      } else {
        setNeedsEmailConfirmation(true);
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (needsEmailConfirmation) {
    return (
      <AuthGlassCard isDoctor={isDoctor}>
        <div className="flex flex-col items-center py-6 text-center">
          <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300">
            <CheckCircle2 className="h-6 w-6" />
          </span>
          <h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
            Check your email
          </h2>
          <p className="mt-2 max-w-xs text-xs leading-relaxed text-slate-700 dark:text-white/75">
            We sent a confirmation link to{" "}
            <span className="font-semibold text-slate-900 dark:text-white">{email}</span>. Click it to
            activate your {isDoctor ? "doctor" : "patient"} account, then sign in.
          </p>
          {isDoctor && (
            <p className="mt-3 max-w-xs rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3 py-2 text-[11px] font-medium text-emerald-300">
              Next, you&apos;ll complete your BMDC registration. An admin verifies it before
              your portal unlocks.
            </p>
          )}
          <Button
            variant="outline"
            className="mt-5 rounded-xl border-slate-200 dark:border-white/15 bg-slate-50/70 dark:bg-white/[0.06] text-xs text-slate-900 dark:text-white hover:bg-white/[0.12]"
            asChild
          >
            <Link href="/login">Back to sign in</Link>
          </Button>
        </div>
      </AuthGlassCard>
    );
  }

  return (
    <AuthGlassCard isDoctor={isDoctor}>
      <AuthRoleSwitch
        isDoctor={isDoctor}
        onChange={switchRole}
        ariaLabel="Choose account type"
      />

      <div className="mt-5">
        {activeRolePaused && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-xl border border-amber-400/50 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              New {isDoctor ? "doctor" : "patient"} registrations are currently paused by the administrator.
            </span>
          </div>
        )}

        <GoogleAuthButton
          onClick={handleGoogleSignIn}
          loading={googleLoading}
          disabled={googleLoading || loading || activeRolePaused}
        />

        <div className="my-4 flex items-center gap-3">
          <div className="h-px flex-1 bg-slate-200 dark:bg-white/15" />
          <span className="text-[11px] font-medium text-slate-500 dark:text-white/60">
            or use email
          </span>
          <div className="h-px flex-1 bg-slate-200 dark:bg-white/15" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-[14px]">
          <div className="space-y-1">
            <label htmlFor="fullName" className="text-xs font-semibold text-slate-700 dark:text-white/75">
              {isDoctor ? "Full name (as on BMDC)" : "Full name"}
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-white/45" />
              <Input
                id="fullName"
                type="text"
                autoComplete="name"
                placeholder={isDoctor ? "Dr. Alex Rivera" : "Alex Rivera"}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="h-9 rounded-xl border-slate-200 dark:border-white/15 bg-slate-50/70 dark:bg-white/[0.06] pl-10 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:text-white/35 focus-visible:border-emerald-400/60"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="email" className="text-xs font-semibold text-slate-700 dark:text-white/75">
              Email
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-white/45" />
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder={isDoctor ? "doctor@clinic.com" : "you@example.com"}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="h-9 rounded-xl border-slate-200 dark:border-white/15 bg-slate-50/70 dark:bg-white/[0.06] pl-10 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:text-white/35 focus-visible:border-emerald-400/60"
              />
            </div>
          </div>

          <div className="grid gap-[14px] sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor="password" className="text-xs font-semibold text-slate-700 dark:text-white/75">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-white/45" />
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                  className="h-9 rounded-xl border-slate-200 dark:border-white/15 bg-slate-50/70 dark:bg-white/[0.06] pl-9 pr-9 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:text-white/35 focus-visible:border-emerald-400/60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-slate-400 dark:text-white/45 transition-colors hover:text-slate-900 dark:text-white"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="confirmPassword" className="text-xs font-semibold text-slate-700 dark:text-white/75">
                Confirm
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-white/45" />
                <Input
                  id="confirmPassword"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="••••••••"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={8}
                  className="h-9 rounded-xl border-slate-200 dark:border-white/15 bg-slate-50/70 dark:bg-white/[0.06] pl-9 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:text-white/35 focus-visible:border-emerald-400/60"
                />
              </div>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-950/50 px-3.5 py-2 text-xs text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          <div className="pt-0.5">
            <AuthSubmitButton
              isDoctor={isDoctor}
              loading={loading}
              disabled={loading || googleLoading}
              label={isDoctor ? "Create doctor account" : "Create account"}
              loadingLabel="Creating account…"
            />
          </div>
        </form>

        <div className="mt-5 space-y-3 text-center">
          <p className="text-xs text-slate-700 dark:text-white/75">
            Already have an account?{" "}
            <Link
              href={isDoctor ? "/login?redirectTo=%2Fdoctor%2Fdashboard" : "/login"}
              className={cn(
                "font-semibold hover:underline",
                isDoctor ? "text-emerald-300" : "text-cyan-300"
              )}
            >
              Sign in
            </Link>
          </p>

          <AuthTermsLine actionLabel="creating an account" />
        </div>
      </div>
    </AuthGlassCard>
  );
}

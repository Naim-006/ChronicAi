"use client";

import { useState, Suspense, useEffect } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
} from "lucide-react";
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

const JUDGE_EMAIL = "mrnaim.cse@gmail.com";
const JUDGE_PASSWORD = "w3w423dd3";
const DOCTOR_JUDGE_EMAIL = "mrnaimh78@gmail.com";
const DOCTOR_JUDGE_PASSWORD = "sPtyPZwytj2VTiA";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const reducedMotion = useReducedMotion();
  const { setRoleMode, triggerOrbitPulse } = useAuthScene();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [judgeMode, setJudgeMode] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  const configured = isSupabaseConfigured();

  // Only allow same-origin, absolute-path redirects (e.g. /doctor/dashboard)
  const requestedRedirect = searchParams.get("redirectTo");
  const safeRedirect =
    requestedRedirect && requestedRedirect.startsWith("/") && !requestedRedirect.startsWith("//")
      ? requestedRedirect
      : null;
  const isDoctorLogin = safeRedirect?.startsWith("/doctor") ?? false;

  useEffect(() => {
    setRoleMode(isDoctorLogin ? "doctor" : "patient");
  }, [isDoctorLogin, setRoleMode]);

  useEffect(() => {
    const err = searchParams.get("error");
    if (err === "oauth_failed") {
      setError(
        "Google sign-in could not be completed. Please try again, or use email and password."
      );
    } else if (err === "account_exists") {
      setError(
        "An account with this email already exists. Sign in with the original method for that account. If you need a doctor account, use a different email."
      );
    }
  }, [searchParams]);

  function switchMode(mode: "patient" | "doctor") {
    if ((mode === "doctor") === isDoctorLogin) return;
    setError(null);
    triggerOrbitPulse();
    if (judgeMode) {
      setEmail(mode === "doctor" ? DOCTOR_JUDGE_EMAIL : JUDGE_EMAIL);
      setPassword(mode === "doctor" ? DOCTOR_JUDGE_PASSWORD : JUDGE_PASSWORD);
    }
    router.replace(
      mode === "doctor" ? `/login?redirectTo=${encodeURIComponent("/doctor/dashboard")}` : "/login",
      { scroll: false }
    );
  }

  function handleJudgeToggle(checked: boolean) {
    setJudgeMode(checked);
    if (checked) {
      setEmail(isDoctorLogin ? DOCTOR_JUDGE_EMAIL : JUDGE_EMAIL);
      setPassword(isDoctorLogin ? DOCTOR_JUDGE_PASSWORD : JUDGE_PASSWORD);
      setError(null);
    } else {
      setEmail("");
      setPassword("");
    }
  }

  async function handleGoogleSignIn() {
    setError(null);
    if (!configured) {
      setError("Authentication is not configured yet. Please check your Supabase credentials.");
      return;
    }
    setGoogleLoading(true);
    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?redirectTo=${encodeURIComponent(
            safeRedirect || "/dashboard"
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

    if (!configured) {
      setError(
        "Authentication isn't configured yet. Add your Supabase credentials to .env.local."
      );
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (authError) {
        setError(
          authError.message === "Invalid login credentials"
            ? "Incorrect email or password."
            : authError.message
        );
        return;
      }

      const userId = authData?.user?.id;

      let resolvedAccountType: "patient" | "doctor" | "admin" | null = null;
      let doctor: {
        verification_status: "pending" | "verified" | "rejected" | "suspended";
        is_active: boolean;
      } | null = null;

      if (userId) {
        try {
          const { data: acct } = await supabase
            .from("accounts")
            .select("account_type")
            .eq("user_id", userId)
            .maybeSingle();
          if (acct?.account_type) resolvedAccountType = acct.account_type;
        } catch {
          // accounts table may not exist yet — fall back below
        }

        try {
          const { data: dp } = await supabase
            .from("doctor_profiles")
            .select("verification_status, is_active")
            .eq("user_id", userId)
            .maybeSingle();
          doctor = dp ?? null;
        } catch {
          // Doctor portal tables may not be provisioned yet
        }
      }

      if (!resolvedAccountType) {
        resolvedAccountType = doctor ? "doctor" : "patient";
      }

      if (isDoctorLogin && resolvedAccountType !== "doctor") {
        await supabase.auth.signOut();
        setError("Incorrect email or password.");
        setLoading(false);
        return;
      }

      if (!isDoctorLogin && resolvedAccountType !== "patient") {
        await supabase.auth.signOut();
        setError("Incorrect email or password.");
        setLoading(false);
        return;
      }

      let target: string;
      if (resolvedAccountType === "doctor") {
        if (doctor?.verification_status === "verified" && doctor.is_active) {
          target = "/doctor/dashboard";
        } else if (!doctor) {
          target = "/doctor/register";
        } else {
          target = "/doctor/pending";
        }
      } else {
        target = "/dashboard";
      }

      if (safeRedirect) {
        const wantsDoctorPath = safeRedirect.startsWith("/doctor");
        const wantsAdminPath = safeRedirect.startsWith("/admin");
        if (wantsAdminPath) {
          target = safeRedirect;
        } else if (resolvedAccountType === "doctor" && wantsDoctorPath) {
          target = safeRedirect;
        } else if (resolvedAccountType === "patient" && !wantsDoctorPath) {
          target = safeRedirect;
        }
      }

      router.push(target);
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthGlassCard isDoctor={isDoctorLogin}>
      <AuthRoleSwitch
        isDoctor={isDoctorLogin}
        onChange={switchMode}
        ariaLabel="Choose sign-in type"
      />

      <AnimatePresence mode="wait">
        <motion.div
          key={isDoctorLogin ? "doctor-head" : "patient-head"}
          initial={reducedMotion ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reducedMotion ? undefined : { opacity: 0, y: -4 }}
          transition={{ duration: 0.18 }}
          className="mt-6 space-y-[6px] text-center"
        >
          <div className="flex flex-wrap items-center justify-center gap-2">
            <h2 className="font-display text-xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              {isDoctorLogin ? "Doctor sign in" : "Patient sign in"}
            </h2>
            {isDoctorLogin && (
              <span className="">
                
              
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 dark:text-white/75">
            {isDoctorLogin
              ? "Sign in with your BMDC-verified account."
              : "Sign in to see your health records."}
          </p>
        </motion.div>
      </AnimatePresence>

      <div className="mt-6">
        {!isDoctorLogin && (
          <>
            <GoogleAuthButton
              onClick={handleGoogleSignIn}
              loading={googleLoading}
              disabled={googleLoading || loading}
            />

            <div className="my-4 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200 dark:bg-white/15" />
              <span className="text-[11px] font-medium text-slate-500 dark:text-white/60">
                or use email
              </span>
              <div className="h-px flex-1 bg-slate-200 dark:bg-white/15" />
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} className="space-y-[14px]">
          <div className="space-y-1">
            <label htmlFor="email" className="text-xs font-semibold text-slate-600 dark:text-white/75">
              Email
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-white/45" />
              <Input
                id="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder={isDoctorLogin ? "doctor@clinic.com" : "you@example.com"}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="h-10 rounded-xl border-slate-200 dark:border-white/15 bg-slate-50/80 dark:bg-white/[0.06] pl-10 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:text-white/35 focus-visible:border-emerald-400/60"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="password" className="text-xs font-semibold text-slate-600 dark:text-white/75">
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-white/45" />
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => setCapsLock(e.getModifierState?.("CapsLock") ?? false)}
                onKeyUp={(e) => setCapsLock(e.getModifierState?.("CapsLock") ?? false)}
                onBlur={() => setCapsLock(false)}
                required
                className="h-10 rounded-xl border-slate-200 dark:border-white/15 bg-slate-50/80 dark:bg-white/[0.06] pl-10 pr-10 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:text-white/35 focus-visible:border-emerald-400/60"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-slate-400 dark:text-white/45 transition-colors hover:text-slate-900 dark:text-white"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {capsLock && (
              <p className="flex items-center gap-1.5 text-[11px] font-medium text-amber-300">
                <AlertCircle className="h-3 w-3" />
                Caps Lock is on
              </p>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          <label
            htmlFor="judge-toggle"
            className={cn(
              "flex cursor-pointer select-none items-center gap-2.5 rounded-xl border border-dashed px-3 py-2 transition-colors",
              judgeMode
                ? "border-emerald-400/60 bg-emerald-500/15"
                : "border-slate-200 dark:border-white/15 bg-slate-50/80 dark:bg-white/[0.04] hover:border-white/25"
            )}
          >
            <input
              id="judge-toggle"
              type="checkbox"
              checked={judgeMode}
              onChange={(e) => handleJudgeToggle(e.target.checked)}
              className="h-4 w-4 shrink-0 cursor-pointer rounded border-white/30 accent-emerald-400"
            />
            <span className="text-xs font-semibold text-emerald-200">
              Credentials for judge
            </span>
            <span className="ml-auto font-mono text-[10px] text-slate-600 dark:text-white/70">
              auto-fill
            </span>
          </label>

          <AuthSubmitButton
            isDoctor={isDoctorLogin}
            loading={loading}
            disabled={loading || googleLoading}
            label="Sign in"
            loadingLabel="Signing in…"
          />
        </form>

        <div className="mt-5 space-y-3 text-center">
          <p className="text-xs text-slate-600 dark:text-white/75">
            Don&apos;t have an account?{" "}
            <Link
              href={isDoctorLogin ? "/signup?role=doctor" : "/signup"}
              className={cn(
                "font-semibold hover:underline",
                isDoctorLogin ? "text-emerald-300" : "text-cyan-300"
              )}
            >
              {isDoctorLogin ? "Create a doctor account" : "Create one free"}
            </Link>
          </p>

          <AuthTermsLine actionLabel="signing in" />
        </div>
      </div>
    </AuthGlassCard>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-[24px] border border-white/12 bg-[#0b1817]/82 p-12 text-center text-slate-900 dark:text-white backdrop-blur-xl">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
          </div>
          <p className="mt-3 text-xs font-medium text-slate-500 dark:text-white/60">
            Loading secure sign-in…
          </p>
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}

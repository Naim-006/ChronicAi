"use client";

import { useState, Suspense, useEffect } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Stethoscope,
  UserRound,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { useAuthScene } from "@/components/auth/AuthSceneContext";
import { AuthCustomCursor } from "@/components/auth/AuthCustomCursor";

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width="18" height="18">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
      />
    </svg>
  );
}

const JUDGE_EMAIL = "mrnaim.cse@gmail.com";
const JUDGE_PASSWORD = "w3w423dd3";
const DOCTOR_JUDGE_EMAIL = "mrnaimh78@gmail.com";
const DOCTOR_JUDGE_PASSWORD = "sPtyPZwytj2VTiA";

function RoleSwitch({
  isDoctor,
  onChange,
}: {
  isDoctor: boolean;
  onChange: (mode: "patient" | "doctor") => void;
}) {
  const reducedMotion = useReducedMotion();
  const [ripple, setRipple] = useState<{ key: number; x: number; y: number } | null>(null);

  const options = [
    { id: "patient" as const, label: "Patient", icon: UserRound },
    { id: "doctor" as const, label: "Doctor", icon: Stethoscope },
  ];

  return (
    <div
      role="tablist"
      aria-label="Choose sign-in type"
      className="relative grid grid-cols-2 gap-1 rounded-2xl border border-slate-200/80 bg-slate-100/80 p-1 dark:border-white/10 dark:bg-black/30"
    >
      {options.map(({ id, label, icon: Icon }) => {
        const active = id === "doctor" ? isDoctor : !isDoctor;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              setRipple({
                key: Date.now(),
                x: e.clientX - rect.left,
                y: e.clientY - rect.top,
              });
              onChange(id);
            }}
            className={cn(
              "relative z-10 flex h-9 cursor-pointer items-center justify-center gap-1.5 overflow-hidden rounded-xl text-xs font-bold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70",
              active
                ? "text-slate-900 dark:text-white"
                : "text-slate-500 hover:text-slate-900 dark:text-white/55 dark:hover:text-white"
            )}
          >
            {active && (
              <motion.span
                layoutId="login-role-thumb"
                transition={{
                  type: "spring",
                  stiffness: 420,
                  damping: 32,
                  duration: reducedMotion ? 0 : undefined,
                }}
                className={cn(
                  "absolute inset-0 -z-10 rounded-xl border bg-white shadow-xs dark:bg-transparent",
                  isDoctor
                    ? "border-emerald-300 dark:border-emerald-400/40 dark:bg-emerald-500/20 dark:shadow-[0_0_16px_rgba(16,185,129,0.22)]"
                    : "border-cyan-300 dark:border-cyan-400/40 dark:bg-cyan-500/20 dark:shadow-[0_0_16px_rgba(34,211,238,0.22)]"
                )}
              />
            )}

            {ripple && active && !reducedMotion && (
              <motion.span
                key={ripple.key}
                initial={{ scale: 0, opacity: 0.45 }}
                animate={{ scale: 3.2, opacity: 0 }}
                transition={{ duration: 0.45, ease: "easeOut" }}
                style={{ left: ripple.x, top: ripple.y }}
                className="pointer-events-none absolute h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/30"
              />
            )}

            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
            {active && (
              <span
                className={cn(
                  "ml-0.5 rounded-full px-1.5 py-0.5 text-[8px] font-extrabold uppercase tracking-wider",
                  isDoctor
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300"
                    : "bg-cyan-100 text-cyan-700 dark:bg-cyan-400/20 dark:text-cyan-300"
                )}
              >
                Active
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const reducedMotion = useReducedMotion();
  const {
    isCardEngaged,
    setCardHovered,
    setCardFocused,
    setRoleMode,
    triggerOrbitPulse,
  } = useAuthScene();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [judgeMode, setJudgeMode] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [legalDocs, setLegalDocs] = useState<{ termsUrl: string | null; privacyUrl: string | null }>({
    termsUrl: null,
    privacyUrl: null,
  });

  useEffect(() => {
    fetch("/api/legal")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) {
          setLegalDocs({
            termsUrl: data.termsUrl ?? null,
            privacyUrl: data.privacyUrl ?? null,
          });
        }
      })
      .catch(() => {});
  }, []);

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
    <>
      <AuthCustomCursor roleMode={isDoctorLogin ? "doctor" : "patient"} />

      <div
        onMouseEnter={() => setCardHovered(true)}
        onMouseLeave={() => setCardHovered(false)}
        onFocusCapture={() => setCardFocused(true)}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
            setCardFocused(false);
          }
        }}
        className={cn(
          "relative overflow-hidden rounded-[24px] border bg-white/95 p-6 text-slate-900 shadow-2xl shadow-slate-200/70 [backdrop-filter:blur(24px)_saturate(140%)] transition-all duration-300 dark:bg-[#0b1817]/82 dark:text-white dark:shadow-[0_24px_64px_-16px_rgba(0,0,0,0.75)] sm:p-7",
          isCardEngaged
            ? isDoctorLogin
              ? "-translate-y-1 border-emerald-400/70 shadow-emerald-500/15 dark:border-emerald-400/50 dark:shadow-[0_28px_72px_-16px_rgba(16,185,129,0.28)]"
              : "-translate-y-1 border-cyan-400/70 shadow-cyan-500/15 dark:border-cyan-400/50 dark:shadow-[0_28px_72px_-16px_rgba(34,211,238,0.28)]"
            : "border-slate-200/90 dark:border-white/12"
        )}
      >
        {/* Subtle border light sweep when card is hovered/focused */}
        {isCardEngaged && !reducedMotion && (
          <motion.div
            aria-hidden="true"
            initial={{ x: "-100%", opacity: 0 }}
            animate={{ x: "200%", opacity: [0, 0.5, 0] }}
            transition={{ duration: 1.4, ease: "easeInOut" }}
            className="pointer-events-none absolute inset-y-0 left-0 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/10 to-transparent"
          />
        )}

        {/* Top Accent Bar */}
        <div
          className={cn(
            "mb-5 h-1 w-full rounded-full transition-colors duration-300",
            isDoctorLogin
              ? "bg-gradient-to-r from-emerald-400 via-teal-300 to-emerald-500"
              : "bg-gradient-to-r from-teal-400 via-cyan-300 to-sky-400"
          )}
        />

        {/* Role Switch */}
        <RoleSwitch isDoctor={isDoctorLogin} onChange={switchMode} />

        {/* Cross-fading Header & Badge */}
        <AnimatePresence mode="wait">
          <motion.div
            key={isDoctorLogin ? "doctor-head" : "patient-head"}
            initial={reducedMotion ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
            className="mt-5 space-y-1.5 text-center"
          >
            <div className="flex flex-wrap items-center justify-center gap-2">
              <h2 className="font-display text-xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
                {isDoctorLogin ? "Doctor portal sign-in" : "Welcome back"}
              </h2>
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold",
                  isDoctorLogin
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-400/35 dark:bg-emerald-400/15 dark:text-emerald-300"
                    : "border-cyan-200 bg-cyan-50 text-cyan-700 dark:border-cyan-400/35 dark:bg-cyan-400/15 dark:text-cyan-300"
                )}
              >
                <ShieldCheck className="h-3 w-3" />
                {isDoctorLogin ? "BMDC Verified Workspace" : "Personal Health Vault"}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-white/55">
              {isDoctorLogin
                ? "Use the account linked to your BMDC verification."
                : "Sign in to your personal health vault."}
            </p>
          </motion.div>
        </AnimatePresence>

        <div className="mt-5">
          {!isDoctorLogin && (
            <>
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={googleLoading || loading}
                className="flex h-10 w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-800 shadow-xs transition-all hover:border-slate-300 hover:bg-slate-50 active:scale-[0.98] disabled:opacity-50 dark:border-white/15 dark:bg-white/[0.06] dark:text-white dark:hover:border-white/25 dark:hover:bg-white/[0.1]"
              >
                {googleLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin text-cyan-600 dark:text-cyan-300" />
                ) : (
                  <GoogleIcon className="h-4 w-4 shrink-0" />
                )}
                <span>{googleLoading ? "Connecting to Google…" : "Continue with Google"}</span>
              </button>

              <div className="my-4 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-white/40">
                  Or continue with email
                </span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
              </div>
            </>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <label htmlFor="email" className="text-xs font-semibold text-slate-700 dark:text-white/70">
                Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-white/40" />
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  placeholder={isDoctorLogin ? "doctor@clinic.com" : "you@example.com"}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="h-10 rounded-xl border-slate-200 bg-slate-50/70 pl-10 text-xs text-slate-900 placeholder:text-slate-400 focus-visible:border-emerald-500 dark:border-white/15 dark:bg-white/[0.06] dark:text-white dark:placeholder:text-white/35 dark:focus-visible:border-emerald-400/60"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="password" className="text-xs font-semibold text-slate-700 dark:text-white/70">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-white/40" />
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
                  className="h-10 rounded-xl border-slate-200 bg-slate-50/70 pl-10 pr-10 text-xs text-slate-900 placeholder:text-slate-400 focus-visible:border-emerald-500 dark:border-white/15 dark:bg-white/[0.06] dark:text-white dark:placeholder:text-white/35 dark:focus-visible:border-emerald-400/60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-slate-400 transition-colors hover:text-slate-700 dark:text-white/45 dark:hover:text-white"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {capsLock && (
                <p className="flex items-center gap-1.5 text-[11px] font-medium text-amber-600 dark:text-amber-300">
                  <AlertCircle className="h-3 w-3" />
                  Caps Lock is on
                </p>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500 dark:text-rose-400" />
                <span>{error}</span>
              </div>
            )}

            {/* Judge credentials toggle */}
            <label
              htmlFor="judge-toggle"
              className={cn(
                "flex cursor-pointer select-none items-center gap-2.5 rounded-xl border border-dashed px-3 py-2 transition-colors",
                judgeMode
                  ? "border-emerald-400 bg-emerald-50 dark:border-emerald-400/60 dark:bg-emerald-500/15"
                  : "border-slate-300 bg-slate-50/70 hover:border-slate-400 dark:border-white/15 dark:bg-white/[0.04] dark:hover:border-white/25"
              )}
            >
              <input
                id="judge-toggle"
                type="checkbox"
                checked={judgeMode}
                onChange={(e) => handleJudgeToggle(e.target.checked)}
                className="h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 accent-emerald-600 dark:border-white/30 dark:accent-emerald-400"
              />
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-200">
                Credentials for judge
              </span>
              <span className="ml-auto font-mono text-[10px] text-slate-400 dark:text-white/45">
                auto-fill
              </span>
            </label>

            {/* Sign In Button with shine on hover & press scale */}
            <button
              type="submit"
              disabled={loading || googleLoading}
              className={cn(
                "group relative flex h-11 w-full cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-xl text-xs font-extrabold text-slate-950 shadow-lg transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60",
                isDoctorLogin
                  ? "bg-gradient-to-r from-emerald-400 to-teal-300 shadow-emerald-500/25 hover:from-emerald-300 hover:to-teal-200"
                  : "bg-gradient-to-r from-teal-400 to-cyan-300 shadow-cyan-500/25 hover:from-teal-300 hover:to-cyan-200"
              )}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-1/3 -translate-x-full -skew-x-12 bg-white/40 transition-transform duration-500 group-hover:translate-x-[400%]"
              />
              <AnimatePresence mode="wait">
                {loading ? (
                  <motion.span
                    key="loading"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="inline-flex items-center gap-2"
                  >
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Signing in…
                  </motion.span>
                ) : (
                  <motion.span
                    key={isDoctorLogin ? "btn-doc" : "btn-pat"}
                    initial={reducedMotion ? false : { opacity: 0, y: 3 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reducedMotion ? undefined : { opacity: 0, y: -3 }}
                    transition={{ duration: 0.15 }}
                    className="inline-flex items-center gap-1.5"
                  >
                    {isDoctorLogin ? "Sign in to Doctor Portal" : "Sign in"}
                    <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                  </motion.span>
                )}
              </AnimatePresence>
            </button>
          </form>

          <div className="mt-5 space-y-2 text-center">
            <p className="text-xs text-slate-500 dark:text-white/60">
              Don&apos;t have an account?{" "}
              <Link
                href={isDoctorLogin ? "/signup?role=doctor" : "/signup"}
                className={cn(
                  "font-semibold hover:underline",
                  isDoctorLogin
                    ? "text-emerald-600 dark:text-emerald-300"
                    : "text-cyan-600 dark:text-cyan-300"
                )}
              >
                {isDoctorLogin ? "Create a doctor account" : "Create one free"}
              </Link>
            </p>

            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-white/45">
              By signing in, you agree to our{" "}
              {legalDocs.termsUrl ? (
                <a
                  href={legalDocs.termsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-emerald-600 hover:underline dark:text-emerald-300"
                >
                  Terms &amp; Conditions
                </a>
              ) : (
                <span className="font-semibold text-slate-700 dark:text-white/70">Terms &amp; Conditions</span>
              )}{" "}
              and{" "}
              {legalDocs.privacyUrl ? (
                <a
                  href={legalDocs.privacyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-emerald-600 hover:underline dark:text-emerald-300"
                >
                  Privacy Policy
                </a>
              ) : (
                <span className="font-semibold text-slate-700 dark:text-white/70">Privacy Policy</span>
              )}
              .
            </p>

            <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-white/45">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Secured · encrypted
            </p>
          </div>
        </div>
      </div>
    </>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="rounded-[24px] border border-slate-200/80 bg-white/95 p-12 text-center text-slate-900 backdrop-blur-xl dark:border-white/12 dark:bg-[#0b1817]/82 dark:text-white">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-600 dark:text-emerald-400" />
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

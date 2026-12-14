"use client";

import { useState, Suspense, useEffect } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Stethoscope,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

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
  const options = [
    { id: "patient" as const, label: "Patient", icon: UserRound },
    { id: "doctor" as const, label: "Doctor", icon: Stethoscope },
  ];

  return (
    <div
      role="tablist"
      aria-label="Choose sign-in type"
      className="grid grid-cols-2 gap-1 rounded-2xl border border-slate-200/80 bg-slate-100/80 p-1 dark:border-white/10 dark:bg-slate-950/60"
    >
      {options.map(({ id, label, icon: Icon }) => {
        const active = id === "doctor" ? isDoctor : !isDoctor;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(id)}
            className={cn(
              "flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition-all duration-200",
              active
                ? "bg-white text-emerald-700 shadow-sm ring-1 ring-black/5 dark:bg-slate-800 dark:text-emerald-300 dark:ring-white/10"
                : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        );
      })}
    </div>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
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

      // Route verified clinicians straight to the Doctor Portal
      const userId = authData?.user?.id;

      // 1. Resolve the authoritative account type (patient, doctor, or admin).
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

      // 2. Strict portal isolation: each portal only accepts its own account type.
      //    Use a generic error message so we never leak account existence or role.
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

      // 3. Route by account type and doctor review status.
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

      // 4. Honour an explicit redirect only when it is consistent with the role.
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
    <Card className="overflow-hidden rounded-[1.75rem] border-slate-200/80 bg-white/95 shadow-[var(--shadow-lift)] backdrop-blur-xl transition-colors dark:border-white/10 dark:bg-slate-900/90">
      <div className="h-1.5 w-full bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400" />

      <CardHeader className="space-y-3.5 px-6 pb-2 pt-6 sm:px-7">
        <RoleSwitch isDoctor={isDoctorLogin} onChange={switchMode} />
        <div className="space-y-1.5 text-center">
          <CardTitle className="font-display text-2xl font-bold">
            {isDoctorLogin ? "Doctor portal sign-in" : "Welcome back"}
          </CardTitle>
          <CardDescription className="text-[13px]">
            {isDoctorLogin
              ? "Use the account linked to your BMDC verification."
              : "Sign in to your personal health vault."}
          </CardDescription>
        </div>
      </CardHeader>

      <CardContent className="px-6 pb-6 sm:px-7">
        {!isDoctorLogin ? (
          <>
            {/* Continue with Google (patient accounts only) */}
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={googleLoading || loading}
              className="flex h-11 w-full cursor-pointer items-center justify-center gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 text-xs font-bold text-slate-800 shadow-sm transition-all hover:border-slate-300 hover:bg-slate-50 hover:shadow active:scale-[0.99] disabled:opacity-50 dark:border-white/10 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:border-white/20 dark:hover:bg-slate-800"
            >
              {googleLoading ? (
                <Loader2 className="h-4 w-4 animate-spin text-emerald-600 dark:text-emerald-400" />
              ) : (
                <GoogleIcon className="h-4 w-4 shrink-0" />
              )}
              <span>{googleLoading ? "Connecting to Google…" : "Continue with Google"}</span>
            </button>

            {/* Divider */}
            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Or continue with email
              </span>
              <div className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
            </div>
          </>
        ) : (
          <div className="">
            
           
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="email" className="text-xs font-semibold text-[var(--muted-foreground)]">
              Email
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
              <Input
                id="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder={isDoctorLogin ? "doctor@clinic.com" : "you@example.com"}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="pl-10"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="password" className="text-xs font-semibold text-[var(--muted-foreground)]">
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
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
                className="pl-10 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-[var(--muted-foreground)] transition-colors hover:text-[var(--foreground)]"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {capsLock && (
              <p className="flex items-center gap-1.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                <AlertCircle className="h-3 w-3" />
                Caps Lock is on
              </p>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Judge credentials toggle */}
          <label
            htmlFor="judge-toggle"
            className={cn(
              "flex cursor-pointer select-none items-center gap-2.5 rounded-2xl border border-dashed px-3 py-2.5 transition-colors",
              judgeMode
                ? "border-emerald-400 bg-emerald-50/80 dark:border-emerald-700 dark:bg-emerald-950/40"
                : "border-emerald-300 bg-emerald-50/50 dark:border-emerald-800/60 dark:bg-emerald-950/20"
            )}
          >
            <input
              id="judge-toggle"
              type="checkbox"
              checked={judgeMode}
              onChange={(e) => handleJudgeToggle(e.target.checked)}
              className="h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 accent-emerald-600 text-emerald-600 focus:ring-emerald-500"
            />
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              Credentials for judge
            </span>
            <span className="ml-auto text-[10px] font-medium text-emerald-700/60 dark:text-emerald-300/60">
              auto-fill
            </span>
          </label>

          <Button
            type="submit"
            size="lg"
            className="w-full cursor-pointer"
            disabled={loading || googleLoading}
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Signing in…
              </>
            ) : isDoctorLogin ? (
              "Sign in to Doctor Portal"
            ) : (
              "Sign in"
            )}
          </Button>
        </form>

        <div className="mt-5 space-y-2.5 text-center">
          <p className="text-sm text-[var(--muted-foreground)]">
            Don&apos;t have an account?{" "}
            <Link
              href={isDoctorLogin ? "/signup?role=doctor" : "/signup"}
              className="font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
            >
              {isDoctorLogin ? "Create a doctor account" : "Create one free"}
            </Link>
          </p>
         
          <p className="text-[11px] leading-relaxed text-[var(--muted-foreground)]">
            By signing in, you agree to our{" "}
            {legalDocs.termsUrl ? (
              <a
                href={legalDocs.termsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
              >
                Terms &amp; Conditions
              </a>
            ) : (
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                Terms &amp; Conditions
              </span>
            )}{" "}
            and{" "}
            {legalDocs.privacyUrl ? (
              <a
                href={legalDocs.privacyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
              >
                Privacy Policy
              </a>
            ) : (
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                Privacy Policy
              </span>
            )}
            .
          </p>
           <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted-foreground)]">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            Secured · encrypted 
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <Card className="overflow-hidden rounded-[1.75rem] p-12 text-center shadow-[var(--shadow-lift)]">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/10">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
          </div>
          <p className="mt-3 text-xs font-medium text-[var(--muted-foreground)]">
            Loading secure sign-in…
          </p>
        </Card>
      }
    >
      <LoginForm />
    </Suspense>
  );
}

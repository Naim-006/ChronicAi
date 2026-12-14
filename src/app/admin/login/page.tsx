"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

const ADMIN_JUDGE_EMAIL = "admin@chronic.com";
const ADMIN_JUDGE_PASSWORD = "SHhs7Ge@3";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [judgeMode, setJudgeMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleJudgeToggle(checked: boolean) {
    setJudgeMode(checked);
    if (checked) {
      setEmail(ADMIN_JUDGE_EMAIL);
      setPassword(ADMIN_JUDGE_PASSWORD);
      setError(null);
    } else {
      setEmail("");
      setPassword("");
    }
  }

  const configured = isSupabaseConfigured();

  // If an admin session already exists, skip the form.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled && json?.admin) router.replace("/admin");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!configured) {
      setError("Authentication is not configured yet. Please check your Supabase credentials.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
      if (authError) {
        setError(
          authError.message === "Invalid login credentials"
            ? "Incorrect email or password."
            : authError.message
        );
        return;
      }

      const res = await fetch("/api/admin/me");
      if (!res.ok) {
        await supabase.auth.signOut();
        setError(
          "This account does not have administrator access. Use an allowlisted admin email."
        );
        return;
      }

      router.push("/admin");
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[#04120f] px-4 py-10">
      {/* Ambient background */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-24 -top-24 h-96 w-96 rounded-full bg-emerald-500/20 blur-[110px]" />
        <div className="absolute -right-20 bottom-0 h-96 w-96 rounded-full bg-teal-400/15 blur-[120px]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_60%_at_50%_0%,rgba(16,185,129,0.18),transparent_60%)]" />
      </div>

      <div className="relative z-10 w-full max-w-md">
        <Link
          href="/"
          className="mb-5 inline-flex items-center gap-1.5 text-xs font-semibold text-white/60 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to ChronicAI
        </Link>

        <div className="overflow-hidden rounded-[1.75rem] border border-white/10 bg-white/[0.97] shadow-2xl shadow-black/40 backdrop-blur-xl dark:bg-[#0b1420]">
          <div className="h-1.5 w-full bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400" />
          <div className="p-7 sm:p-8">
            <div className="mb-6 flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <div>
                <h1 className="font-display text-xl font-black tracking-tight text-slate-900 dark:text-white">
                  Admin Console
                </h1>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Restricted to ChronicAI administrators
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="admin-email" className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Admin email
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="admin-email"
                    type="email"
                    autoComplete="email"
                    placeholder="admin@chronicai.local"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="pl-10"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="admin-password" className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="admin-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="pl-10 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-slate-400 transition-colors hover:text-slate-700 dark:hover:text-white"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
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
                htmlFor="admin-judge-toggle"
                className={`flex cursor-pointer select-none items-center gap-2.5 rounded-2xl border border-dashed px-3 py-2.5 transition-colors ${
                  judgeMode
                    ? "border-emerald-400 bg-emerald-50/80 dark:border-emerald-700 dark:bg-emerald-950/40"
                    : "border-emerald-300 bg-emerald-50/50 dark:border-emerald-800/60 dark:bg-emerald-950/20"
                }`}
              >
                <input
                  id="admin-judge-toggle"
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

              <Button type="submit" size="lg" className="w-full cursor-pointer" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Verifying access…
                  </>
                ) : (
                  "Enter admin console"
                )}
              </Button>
            </form>

            <p className="mt-5 text-center text-[11px] leading-relaxed text-slate-400">
              Admin access is granted by email allowlist. Ask the project owner to add your email.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

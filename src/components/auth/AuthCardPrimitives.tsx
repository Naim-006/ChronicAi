"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Loader2, Stethoscope, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuthScene } from "./AuthSceneContext";

export function GoogleIcon({ className }: { className?: string }) {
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

export function AuthGlassCard({
  isDoctor,
  children,
  className,
}: {
  isDoctor: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const reducedMotion = useReducedMotion();
  const { isCardEngaged, setCardHovered, setCardFocused } = useAuthScene();

  return (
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
        "relative overflow-hidden rounded-[24px] border bg-white/90 dark:bg-[#0b1817]/82 p-5 text-slate-900 dark:text-white shadow-[0_24px_64px_-16px_rgba(0,0,0,0.75)] [backdrop-filter:blur(24px)_saturate(140%)] transition-all duration-300 sm:p-6",
        isCardEngaged
          ? isDoctor
            ? "-translate-y-1 border-emerald-400/50 shadow-[0_28px_72px_-16px_rgba(16,185,129,0.28)]"
            : "-translate-y-1 border-cyan-400/50 shadow-[0_28px_72px_-16px_rgba(34,211,238,0.28)]"
          : "border-slate-200/80 dark:border-white/12",
        className
      )}
    >
      {isCardEngaged && !reducedMotion && (
        <motion.div
          aria-hidden="true"
          initial={{ x: "-100%", opacity: 0 }}
          animate={{ x: "200%", opacity: [0, 0.5, 0] }}
          transition={{ duration: 1.4, ease: "easeInOut" }}
          className="pointer-events-none absolute inset-y-0 left-0 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/10 to-transparent"
        />
      )}

      {/* Top Accent Line */}
      <div
        className={cn(
          "mb-3.5 h-1 w-full rounded-full transition-colors duration-300",
          isDoctor
            ? "bg-gradient-to-r from-emerald-400 via-teal-300 to-emerald-500"
            : "bg-gradient-to-r from-teal-400 via-cyan-300 to-sky-400"
        )}
      />

      {children}
    </div>
  );
}

export function AuthRoleSwitch({
  isDoctor,
  onChange,
  ariaLabel = "Choose account type",
}: {
  isDoctor: boolean;
  onChange: (mode: "patient" | "doctor") => void;
  ariaLabel?: string;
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
      aria-label={ariaLabel}
      className="relative grid grid-cols-2 gap-1 rounded-2xl border border-slate-200/80 dark:border-white/10 bg-slate-100/80 dark:bg-black/30 p-1"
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
              active ? "text-slate-900 dark:text-white" : "text-slate-500 dark:text-white/55 hover:text-slate-900 dark:text-white"
            )}
          >
            {active && (
              <motion.span
                layoutId="auth-role-thumb"
                transition={{
                  type: "spring",
                  stiffness: 420,
                  damping: 32,
                  duration: reducedMotion ? 0 : undefined,
                }}
                className={cn(
                  "absolute inset-0 -z-10 rounded-xl border",
                  isDoctor
                    ? "border-emerald-400/40 bg-emerald-500/20 shadow-[0_0_16px_rgba(16,185,129,0.22)]"
                    : "border-cyan-400/40 bg-cyan-500/20 shadow-[0_0_16px_rgba(34,211,238,0.22)]"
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
          </button>
        );
      })}
    </div>
  );
}

export function GoogleAuthButton({
  onClick,
  loading,
  disabled,
}: {
  onClick: () => void;
  loading: boolean;
  disabled: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex h-10 w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-slate-200/80 dark:border-white/15 bg-white dark:bg-white/[0.06] px-4 text-xs font-bold text-slate-900 dark:text-white transition-all hover:border-white/25 hover:bg-white/[0.1] active:scale-[0.98] disabled:opacity-50"
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin text-cyan-300" />
      ) : (
        <GoogleIcon className="h-4 w-4 shrink-0" />
      )}
      <span>{loading ? "Connecting to Google…" : "Continue with Google"}</span>
    </button>
  );
}

export function AuthSubmitButton({
  isDoctor,
  loading,
  disabled,
  label,
  loadingLabel,
}: {
  isDoctor: boolean;
  loading: boolean;
  disabled: boolean;
  label: string;
  loadingLabel: string;
}) {
  const reducedMotion = useReducedMotion();

  return (
    <button
      type="submit"
      disabled={disabled}
      className={cn(
        "group relative flex h-10 w-full cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-xl text-xs font-extrabold text-slate-950 shadow-lg transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60",
        isDoctor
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
            {loadingLabel}
          </motion.span>
        ) : (
          <motion.span
            key={label}
            initial={reducedMotion ? false : { opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: -3 }}
            transition={{ duration: 0.15 }}
            className="inline-flex items-center gap-1.5"
          >
            <span>{label}</span>
            <ArrowRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}

export function AuthTermsLine({ actionLabel }: { actionLabel: "signing in" | "creating an account" }) {
  const [legalDocs, setLegalDocs] = useState<{
    termsUrl: string | null;
    privacyUrl: string | null;
  }>({ termsUrl: null, privacyUrl: null });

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

  return (
    <p className="text-balance text-[12px] leading-relaxed text-slate-500 dark:text-white/60">
      By {actionLabel}, you agree to our{" "}
      {legalDocs.termsUrl ? (
        <a
          href={legalDocs.termsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="whitespace-nowrap font-semibold text-emerald-300 hover:underline"
        >
          Terms &amp; Conditions
        </a>
      ) : (
        <span className="whitespace-nowrap font-semibold text-slate-700 dark:text-white/85">
          Terms &amp; Conditions
        </span>
      )}{" "}
      and{" "}
      {legalDocs.privacyUrl ? (
        <a
          href={legalDocs.privacyUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="whitespace-nowrap font-semibold text-emerald-300 hover:underline"
        >
          Privacy Policy
        </a>
      ) : (
        <span className="whitespace-nowrap font-semibold text-slate-700 dark:text-white/85">
          Privacy Policy
        </span>
      )}
      .
    </p>
  );
}

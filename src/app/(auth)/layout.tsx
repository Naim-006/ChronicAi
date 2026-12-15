"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, Moon, Sun, ShieldCheck } from "lucide-react";
import { MotionConfig } from "framer-motion";
import { useTheme } from "@/context/ThemeContext";
import { ClinicalLamp } from "@/components/auth/ClinicalLamp";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { resolvedTheme, toggleTheme } = useTheme();

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative flex min-h-screen w-full flex-col overflow-hidden bg-gradient-to-br from-slate-50 via-emerald-50/40 to-teal-50/30 text-slate-900 transition-colors duration-300 dark:bg-none dark:bg-[#050d0c] dark:text-white">
        {/* Eye-soothing ambient backdrop */}
        <div className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="animate-blob absolute -left-24 -top-24 h-96 w-96 rounded-full bg-emerald-400/20 blur-[120px] dark:bg-emerald-500/15" />
          <div className="animate-blob-slow absolute -right-24 bottom-0 h-96 w-96 rounded-full bg-teal-400/15 blur-[130px] dark:bg-teal-500/12" />
        </div>

        {/* Minimal Top Bar */}
        <header className="relative z-20 mx-auto flex w-full max-w-6xl items-center justify-between px-5 pt-5 sm:px-8">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="relative flex h-9 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200/80 bg-white p-1 shadow-xs dark:border-white/15">
              <Image
                src="/logo.png"
                alt="ChronicAI Logo"
                width={44}
                height={30}
                className="h-full w-full object-contain"
                priority
              />
            </span>
            <span className="font-display text-lg font-black tracking-tight text-slate-900 dark:text-white">
              Chronic<span className="text-emerald-600 dark:text-emerald-400">AI</span>
            </span>
          </Link>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200/80 bg-white/80 text-slate-600 shadow-xs backdrop-blur-md transition-colors hover:bg-slate-100 dark:border-white/15 dark:bg-white/[0.06] dark:text-white/75 dark:hover:bg-white/10"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 transition-colors hover:text-emerald-600 dark:text-white/65 dark:hover:text-emerald-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Back to home</span>
            </Link>
          </div>
        </header>

        {/* Clean 2-Column Stage */}
        <main className="relative z-10 mx-auto grid w-full max-w-5xl flex-1 items-center gap-10 px-4 py-8 sm:px-8 lg:grid-cols-2 lg:gap-14">
          {/* Left: Interactive Lamp & Calm Welcome */}
          <div className="hidden flex-col items-center text-center lg:flex">
            <ClinicalLamp />

            <div className="mt-8 space-y-3 max-w-sm">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/80 px-3 py-1 text-[11px] font-bold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                Private Clinical Workspace
              </span>
              <h1 className="font-display text-3xl font-black leading-tight tracking-tight text-slate-900 dark:text-white">
                Welcome back to{" "}
                <span className="bg-gradient-to-r from-emerald-600 to-teal-500 bg-clip-text text-transparent dark:from-emerald-300 dark:to-teal-300">
                  ChronicAI
                </span>
              </h1>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Your medical vault, grounded AI copilot, and doctor sharing—all in one calm place.
              </p>
            </div>
          </div>

          {/* Right: Clean Glassmorphic Auth Form */}
          <div className="mx-auto w-full max-w-md">{children}</div>
        </main>

        {/* Minimal Footer */}
        <footer className="relative z-10 px-6 pb-5 text-center text-[11px] text-slate-500 dark:text-white/45">
          Encrypted &amp; private · ChronicAI is not a substitute for professional medical advice.
        </footer>
      </div>
    </MotionConfig>
  );
}

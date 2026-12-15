"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, Moon, Sun, ShieldCheck } from "lucide-react";
import { MotionConfig, motion } from "framer-motion";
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
      <div className="relative flex min-h-screen w-full flex-col overflow-x-hidden bg-gradient-to-br from-slate-100 via-emerald-50/60 to-teal-50/50 text-slate-900 transition-colors duration-300 dark:from-[#030b09] dark:via-[#061613] dark:to-[#04100d] dark:text-white">
        {/* Ambient blurred orbs */}
        <div className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="animate-blob absolute -left-24 -top-24 h-96 w-96 rounded-full bg-emerald-400/20 blur-[120px] dark:bg-emerald-500/15" />
          <div className="animate-blob-slow absolute -right-24 bottom-0 h-96 w-96 rounded-full bg-teal-400/15 blur-[130px] dark:bg-teal-500/12" />
        </div>

        {/* MOBILE (< lg): Curved Hero Header + Floating Sheet */}
        <div className="relative z-10 flex min-h-screen flex-col lg:hidden">
          <div className="relative overflow-hidden bg-gradient-to-br from-emerald-600 via-teal-600 to-emerald-800 px-5 pb-12 pt-5 text-white dark:from-[#06241d] dark:via-[#083027] dark:to-[#041512]">
            <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/10 blur-2xl" />
            <div className="flex items-center justify-between">
              <Link href="/" className="flex items-center gap-2.5">
                <span className="flex h-9 w-11 items-center justify-center overflow-hidden rounded-xl bg-white p-1 shadow-sm">
                  <Image
                    src="/logo.png"
                    alt="ChronicAI"
                    width={40}
                    height={28}
                    className="h-full w-full object-contain"
                    priority
                  />
                </span>
                <span className="font-display text-lg font-black tracking-tight text-white">
                  Chronic<span className="text-emerald-200">AI</span>
                </span>
              </Link>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label="Toggle theme"
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white backdrop-blur-md"
                >
                  {resolvedTheme === "dark" ? (
                    <Sun className="h-4 w-4 text-amber-300" />
                  ) : (
                    <Moon className="h-4 w-4" />
                  )}
                </button>
                <Link
                  href="/"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white backdrop-blur-md"
                  aria-label="Back to home"
                >
                  <ArrowLeft className="h-4 w-4" />
                </Link>
              </div>
            </div>

            <div className="mt-6 space-y-1">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-100">
                <ShieldCheck className="h-3 w-3" />
                Private Health Vault
              </span>
              <h1 className="font-display text-2xl font-black tracking-tight text-white">
                Welcome to ChronicAI
              </h1>
            </div>
          </div>

          <div className="-mt-6 flex-1 rounded-t-[2rem] border-t border-slate-200/70 bg-white px-5 pb-10 pt-7 shadow-2xl dark:border-white/10 dark:bg-[#081513]">
            {children}
          </div>
        </div>

        {/* DESKTOP (lg+): Top Bar + Unified Split-Screen Glass Card */}
        <div className="relative z-10 hidden min-h-screen flex-col lg:flex">
          <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-8 pt-6">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="flex h-9 w-11 items-center justify-center overflow-hidden rounded-xl border border-slate-200/80 bg-white p-1 shadow-xs dark:border-white/15">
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
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200/80 bg-white/80 text-slate-600 shadow-xs backdrop-blur-md transition-colors hover:bg-slate-100 dark:border-white/15 dark:bg-white/[0.06] dark:text-white/80 dark:hover:bg-white/10"
              >
                {resolvedTheme === "dark" ? (
                  <Sun className="h-4 w-4 text-amber-400" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>

              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 transition-colors hover:text-emerald-600 dark:text-white/70 dark:hover:text-emerald-300"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to home
              </Link>
            </div>
          </header>

          <main className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-8 py-8">
            <div className="grid w-full max-w-4xl grid-cols-2 overflow-hidden rounded-[2rem] border border-slate-200/90 bg-white/90 shadow-2xl shadow-slate-300/40 backdrop-blur-2xl dark:border-white/10 dark:bg-[#081513]/90 dark:shadow-black/60">
              {/* Left Panel: Animated Showcase & Interactive Pull-Cord Lamp */}
              <div className="relative flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-emerald-600 via-teal-600 to-emerald-800 p-10 text-center text-white dark:from-[#06241d] dark:via-[#083027] dark:to-[#041512]">
                {/* Animated 3D-style rings */}
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ duration: 36, repeat: Infinity, ease: "linear" }}
                  className="pointer-events-none absolute h-80 w-80 rounded-full border border-white/15"
                />
                <motion.div
                  animate={{ rotate: -360 }}
                  transition={{ duration: 50, repeat: Infinity, ease: "linear" }}
                  className="pointer-events-none absolute h-64 w-64 rounded-full border border-dashed border-white/20"
                />

                <div className="relative z-10 flex flex-col items-center">
                  <ClinicalLamp />

                  <div className="mt-7 space-y-2.5 max-w-xs">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-100">
                      <ShieldCheck className="h-3 w-3" />
                      Clinical Intelligence
                    </span>
                    <h1 className="font-display text-2xl font-black leading-tight tracking-tight text-white">
                      Welcome to ChronicAI
                    </h1>
                    <p className="text-xs leading-relaxed text-emerald-50/80">
                      Your lifelong medical vault, grounded AI copilot, and verified doctor portal.
                    </p>
                  </div>
                </div>
              </div>

              {/* Right Panel: Clean Form */}
              <div className="flex flex-col justify-center p-8">{children}</div>
            </div>
          </main>

          <footer className="px-6 pb-5 text-center text-[11px] text-slate-500 dark:text-white/45">
            Encrypted &amp; private · ChronicAI is not a substitute for professional medical advice.
          </footer>
        </div>
      </div>
    </MotionConfig>
  );
}

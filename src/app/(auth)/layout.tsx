"use client";

import React, { Suspense, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowLeft, Moon, Sun } from "lucide-react";
import { MotionConfig } from "framer-motion";
import { useTheme } from "@/context/ThemeContext";
import { BacteriaWatcher } from "@/components/auth/BacteriaWatcher";
import { AuthCustomCursor } from "@/components/auth/AuthCustomCursor";
import { AuthSceneProvider, useAuthScene } from "@/components/auth/AuthSceneContext";

function AuthLayoutInner({ children }: { children: React.ReactNode }) {
  const { resolvedTheme, toggleTheme } = useTheme();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { roleMode, setRoleMode } = useAuthScene();

  const isSignup = pathname?.startsWith("/signup");
  const paramIsDoctor =
    searchParams?.get("role") === "doctor" ||
    searchParams?.get("redirectTo")?.startsWith("/doctor") ||
    false;

  useEffect(() => {
    setRoleMode(paramIsDoctor ? "doctor" : "patient");
  }, [paramIsDoctor, setRoleMode]);

  const isDoctor = roleMode === "doctor";

  const leftHeading = isSignup
    ? isDoctor
      ? "Join as a Doctor"
      : "Join as a Patient"
    : isDoctor
    ? "Welcome back, Doctor"
    : "Welcome back, Patient";

  const leftSubtext = isSignup
    ? isDoctor
      ? "Create your practitioner account to manage patient briefs."
      : "Create your account to keep your health records in one calm place."
    : isDoctor
    ? "Sign in to access your BMDC-verified workspace."
    : "Sign in to access your personal health vault.";

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative flex min-h-screen w-full flex-col overflow-x-hidden bg-gradient-to-br from-slate-100 via-sky-50/70 to-emerald-50/60 text-slate-900 transition-colors duration-300 dark:from-[#030b09] dark:via-[#061613] dark:to-[#04100d] dark:text-white">
        <AuthCustomCursor roleMode={isDoctor ? "doctor" : "patient"} />

        {/* Soft ambient backdrop */}
        <div className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="animate-blob absolute -left-24 -top-24 h-96 w-96 rounded-full bg-emerald-300/25 blur-[120px] dark:bg-emerald-500/15" />
          <div className="animate-blob-slow absolute -right-24 bottom-0 h-96 w-96 rounded-full bg-sky-300/25 blur-[130px] dark:bg-teal-500/12" />
        </div>

        {/* MOBILE (< lg): Seamless Fade Artwork + Bacteria + Spaced Form */}
        <div className="relative z-10 flex min-h-screen flex-col bg-white dark:bg-[#0b1715] lg:hidden">
          {/* Top Scenic Emerald Banner with Seamless Bottom Fade */}
          <div className="relative overflow-hidden bg-gradient-to-br from-emerald-600 via-teal-600 to-emerald-800 px-4 pb-8 pt-4 text-white dark:from-[#06241d] dark:via-[#083027] dark:to-[#041512]">
            {/* Minimal floating corner controls */}
            <div className="relative z-20 flex items-center justify-between">
              <Link
                href="/"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-black/15 text-white backdrop-blur-md"
                aria-label="Back to home"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle theme"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/25 bg-black/15 text-white backdrop-blur-md"
              >
                {resolvedTheme === "dark" ? (
                  <Sun className="h-3.5 w-3.5 text-amber-300" />
                ) : (
                  <Moon className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            {/* Compact Interactive Bacteria Mascot */}
            <div className="relative z-10 -mt-2 flex flex-col items-center">
              <BacteriaWatcher compact />
            </div>

            {/* Smooth Gradient Fade into Form Background */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-b from-transparent to-white dark:to-[#0b1715]" />
          </div>

          {/* Centered Title + Comfortable Top Spacing Before Tabs/Form */}
          <div className="relative z-10 -mt-4 flex-1 px-5 pb-10">
            <h1 className="mb-5 text-center font-display text-2xl font-black tracking-tight text-slate-900 dark:text-white">
              {leftHeading}
            </h1>
            {children}
          </div>
        </div>

        {/* DESKTOP (lg+): Clean Wider Split-Screen Card */}
        <div className="relative z-10 hidden min-h-screen flex-col lg:flex">
          <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-8 pt-4">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-xl border border-slate-200/80 bg-white p-1 shadow-xs dark:border-white/15">
                <Image
                  src="/brand-logo.png"
                  alt="ChronicAI Logo"
                  width={32}
                  height={32}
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
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-slate-200/80 bg-white/85 text-slate-600 shadow-xs backdrop-blur-md transition-colors hover:bg-slate-100 dark:border-white/15 dark:bg-white/[0.06] dark:text-white/80 dark:hover:bg-white/10"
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

          <main className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-8 py-3">
            <div className="grid w-full max-w-[960px] grid-cols-12 overflow-hidden rounded-[2rem] border border-slate-200/90 bg-white p-3 shadow-2xl shadow-slate-300/45 dark:border-white/10 dark:bg-[#0b1715] dark:shadow-black/60">
              {/* Left Visual Panel: Role-Aware Welcome + Cursor-Tracking Bacteria Mascot */}
              <div className="col-span-5 relative flex flex-col items-center justify-between overflow-hidden rounded-[1.5rem] bg-gradient-to-br from-emerald-600 via-teal-600 to-emerald-800 p-7 text-center text-white dark:from-[#06241d] dark:via-[#083027] dark:to-[#041512]">
                <svg
                  viewBox="0 0 200 400"
                  className="pointer-events-none absolute -right-12 top-0 h-full w-48 opacity-15"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path
                    d="M120 0 C40 90, 170 200, 60 320 C20 360, 80 400, 80 400 L200 400 L200 0 Z"
                    fill="white"
                  />
                </svg>

                <div className="relative z-10 space-y-1.5 pt-1">
                  <h1 className="font-display text-2xl font-black tracking-tight text-white xl:text-3xl">
                    {leftHeading}
                  </h1>
                  <p className="mx-auto max-w-[230px] text-xs leading-relaxed text-emerald-50/85">
                    {leftSubtext}
                  </p>
                </div>

                <div className="relative z-10 my-2">
                  <BacteriaWatcher />
                </div>

                <p className="relative z-10 text-[11px] font-medium text-emerald-100/75">
                  ChronicAI · Lifelong Health Intelligence
                </p>
              </div>

              {/* Right Panel: Just the Clean Form (no separator line) */}
              <div className="col-span-7 flex flex-col justify-center px-7 py-5 xl:px-9">
                {children}
              </div>
            </div>
          </main>
        </div>
      </div>
    </MotionConfig>
  );
}

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthSceneProvider>
      <Suspense fallback={<div className="min-h-screen bg-slate-100 dark:bg-[#030b09]" />}>
        <AuthLayoutInner>{children}</AuthLayoutInner>
      </Suspense>
    </AuthSceneProvider>
  );
}

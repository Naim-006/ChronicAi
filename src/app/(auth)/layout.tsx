"use client";

import Link from "next/link";
import Image from "next/image";
import { motion, MotionConfig, useReducedMotion } from "framer-motion";
import {
  Activity,
  ArrowLeft,
  BadgeCheck,
  Bot,
  FileLock2,
  HeartPulse,
  Lock,
  Moon,
  Pill,
  ShieldCheck,
  Sparkles,
  Sun,
} from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import { AuthSceneProvider, useAuthScene } from "@/components/auth/AuthSceneContext";
import { DnaOrbScene } from "@/components/auth/DnaOrbScene";

const highlights = [
  {
    icon: FileLock2,
    title: "Every record, one safe vault",
    text: "Prescriptions, lab panels and scans — encrypted, indexed and searchable.",
  },
  {
    icon: Bot,
    title: "A copilot grounded in your data",
    text: "Every answer cites the exact document it came from. No guesswork.",
  },
  {
    icon: Activity,
    title: "Trends that speak early",
    text: "Longitudinal vitals with calm, non-alarmist, guideline-aligned guidance.",
  },
];

function Sparkline() {
  return (
    <svg viewBox="0 0 88 26" className="mt-2 h-6 w-full" fill="none" aria-hidden="true">
      <path
        d="M1 19 L14 16 L26 18 L38 11 L50 13 L62 7 L74 9 L87 3"
        stroke="url(#spark)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <defs>
        <linearGradient id="spark" x1="0" y1="0" x2="88" y2="0" gradientUnits="userSpaceOnUse">
          <stop stopColor="#34d399" />
          <stop offset="1" stopColor="#5eead4" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function AuthShell({ children }: { children: React.ReactNode }) {
  const { resolvedTheme, toggleTheme } = useTheme();
  const { isCardEngaged, roleMode, pulseKey } = useAuthScene();
  const reducedMotion = useReducedMotion();

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative flex min-h-screen w-full flex-col overflow-hidden bg-gradient-to-br from-slate-50 via-emerald-50/40 to-teal-50/30 text-slate-900 transition-colors duration-300 dark:bg-none dark:bg-[#04100d] dark:text-white">
        {/* Ambient cosmic clinical background */}
        <div className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="animate-blob absolute -left-24 -top-24 h-96 w-96 rounded-full bg-emerald-400/20 blur-[120px] dark:bg-emerald-500/20" />
          <div className="animate-blob-slow absolute right-1/4 top-1/3 h-96 w-96 rounded-full bg-teal-400/15 blur-[130px] dark:bg-teal-400/12" />
          <div className="animate-blob absolute -right-24 bottom-0 h-96 w-96 rounded-full bg-cyan-400/15 blur-[120px] dark:bg-cyan-500/12" />
          <div className="dot-grid-light absolute inset-0 opacity-20 dark:opacity-30 [mask-image:radial-gradient(ellipse_75%_75%_at_40%_40%,black,transparent)]" />
        </div>

        {/* Top Bar */}
        <header className="relative z-20 flex items-center justify-between px-5 pt-5 sm:px-8 lg:px-10">
          <Link href="/" className="flex w-fit items-center gap-3">
            <span className="relative flex h-10 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200/80 bg-white p-1 shadow-md shadow-emerald-500/10 dark:border-white/15 dark:shadow-emerald-500/20">
              <Image
                src="/logo.png"
                alt="ChronicAI Logo"
                width={52}
                height={34}
                className="h-full w-full scale-110 object-contain"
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
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200/80 bg-white/80 text-slate-600 shadow-xs transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-white/15 dark:bg-white/[0.06] dark:text-white/70 dark:hover:bg-white/10 dark:hover:text-white"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            <Link
              href="/"
              className="hidden items-center gap-1.5 text-xs font-semibold text-slate-600 transition-colors hover:text-emerald-600 dark:text-white/60 dark:hover:text-emerald-300 sm:inline-flex"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to home
            </Link>
          </div>
        </header>

        {/* Main 3-Column Stage (Login card first on mobile) */}
        <main className="relative z-10 mx-auto flex w-full max-w-[1440px] flex-1 flex-col justify-center px-4 py-6 sm:px-8 lg:grid lg:grid-cols-[1.02fr_0.82fr_1.06fr] lg:items-center lg:gap-6 lg:px-10 lg:py-8">
          {/* LEFT: Brand story, features, HbA1c & doses cards, trust badges */}
          <aside
            className={`order-2 mt-8 transition-opacity duration-300 lg:order-1 lg:mt-0 ${
              isCardEngaged ? "lg:opacity-75" : "opacity-100"
            }`}
          >
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300">
              <Sparkles className="h-3 w-3" />
              Lifelong health intelligence
            </span>

            <h1 className="mt-4 max-w-md font-display text-3xl font-black leading-[1.12] tracking-tight text-slate-900 dark:text-white xl:text-[2.5rem]">
              Your entire medical life,{" "}
              <span className="bg-gradient-to-r from-emerald-600 via-teal-500 to-emerald-500 bg-clip-text text-transparent dark:from-emerald-300 dark:via-teal-200 dark:to-emerald-400">
                in one calm place.
              </span>
            </h1>
            <p className="mt-3 max-w-md text-xs leading-relaxed text-slate-600 dark:text-white/60 sm:text-sm">
              Synthesized, grounded and patient-first. ChronicAI turns scattered
              reports into a living, searchable health story you actually own.
            </p>

            <ul className="mt-6 space-y-3.5">
              {highlights.map(({ icon: Icon, title, text }) => (
                <li key={title} className="group flex gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-white/80 text-emerald-600 shadow-xs transition-colors group-hover:border-emerald-400/60 group-hover:bg-emerald-50 dark:border-white/10 dark:bg-white/[0.06] dark:text-emerald-300 dark:group-hover:border-emerald-400/40 dark:group-hover:bg-emerald-400/10">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span>
                    <span className="block text-[13px] font-bold text-slate-900 dark:text-white/90">
                      {title}
                    </span>
                    <span className="mt-0.5 block max-w-xs text-[11px] leading-relaxed text-slate-500 dark:text-white/50">
                      {text}
                    </span>
                  </span>
                </li>
              ))}
            </ul>

            {/* Demo Preview Cards (HbA1c + Today's doses) */}
            <div className="mt-6 grid max-w-md grid-cols-2 gap-3">
              <div className="animate-float rounded-2xl border border-slate-200/80 bg-white/85 p-3.5 shadow-lg shadow-slate-200/60 backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.05] dark:shadow-black/25">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-white/60">HbA1c</span>
                  <BadgeCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="font-display text-2xl font-black text-slate-900 dark:text-white">6.8</span>
                  <span className="text-xs text-slate-500 dark:text-white/50">%</span>
                </div>
                <p className="mt-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                  Within ADA target
                </p>
                <Sparkline />
              </div>

              <div
                className="animate-float-soft rounded-2xl border border-slate-200/80 bg-white/85 p-3.5 shadow-lg shadow-slate-200/60 backdrop-blur-xl dark:border-white/10 dark:bg-white/[0.05] dark:shadow-black/25"
                style={{ animationDelay: "1.2s" }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-white/60">
                    Today&apos;s doses
                  </span>
                  <Pill className="h-3.5 w-3.5 text-teal-600 dark:text-teal-300" />
                </div>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="font-display text-2xl font-black text-slate-900 dark:text-white">3/3</span>
                  <span className="text-xs text-slate-500 dark:text-white/50">taken</span>
                </div>
                <div className="mt-2 flex gap-1.5">
                  {[0, 1, 2].map((i) => (
                    <span
                      key={i}
                      className="h-1.5 flex-1 rounded-full bg-emerald-500/80 dark:bg-emerald-400/80"
                    />
                  ))}
                </div>
                <p className="mt-2 text-[10px] font-medium text-slate-500 dark:text-white/45">
                  Adherence 100% this week
                </p>
              </div>
            </div>

            {/* Trust Badges */}
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-200/80 pt-4 text-[11px] font-medium text-slate-500 dark:border-white/10 dark:text-white/45">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Row-level isolated
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                AES-256 at rest
              </span>
              <span className="inline-flex items-center gap-1.5">
                <HeartPulse className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Built for chronic care
              </span>
            </div>
          </aside>

          {/* CENTER: Glowing Glass DNA Orb Scene */}
          <div className="order-3 mt-6 flex items-center justify-center lg:order-2 lg:mt-0">
            <div className="hidden lg:block">
              <DnaOrbScene />
            </div>
            <div className="lg:hidden">
              <DnaOrbScene compact />
            </div>
          </div>

          {/* RIGHT: Glass Login Card surrounded by Orbit Rings (first on mobile) */}
          <div className="order-1 relative flex items-center justify-center lg:order-3">
            {/* Orbit Rings surrounding the login card */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 hidden items-center justify-center sm:flex"
            >
              {pulseKey > 0 && !reducedMotion && (
                <motion.div
                  key={`card-pulse-${pulseKey}`}
                  initial={{ scale: 0.88, opacity: 0.55 }}
                  animate={{ scale: 1.18, opacity: 0 }}
                  transition={{ duration: 0.65, ease: "easeOut" }}
                  className={`absolute h-[500px] w-[500px] rounded-full border-2 ${
                    roleMode === "doctor" ? "border-emerald-400/50" : "border-cyan-400/50"
                  }`}
                />
              )}

              <motion.div
                animate={reducedMotion ? undefined : { rotate: 360 }}
                transition={{
                  duration: isCardEngaged ? 16 : 32,
                  repeat: Infinity,
                  ease: "linear",
                }}
                className={`absolute h-[490px] w-[490px] rounded-full border transition-colors duration-300 ${
                  isCardEngaged
                    ? roleMode === "doctor"
                      ? "border-emerald-400/40 shadow-[0_0_32px_rgba(52,211,153,0.16)]"
                      : "border-cyan-400/40 shadow-[0_0_32px_rgba(34,211,238,0.16)]"
                    : "border-emerald-400/15"
                }`}
              >
                <span
                  className={`absolute -top-1 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full ${
                    roleMode === "doctor"
                      ? "bg-emerald-400 shadow-[0_0_12px_#34d399]"
                      : "bg-cyan-400 shadow-[0_0_12px_#22d3ee]"
                  }`}
                />
              </motion.div>

              <motion.div
                animate={reducedMotion ? undefined : { rotate: -360 }}
                transition={{
                  duration: isCardEngaged ? 22 : 42,
                  repeat: Infinity,
                  ease: "linear",
                }}
                className={`absolute h-[430px] w-[430px] rounded-full border border-dashed transition-colors duration-300 ${
                  isCardEngaged ? "border-teal-300/35" : "border-teal-400/15"
                }`}
              />
            </div>

            <div className="relative z-10 w-full max-w-md">{children}</div>
          </div>
        </main>

        {/* Footer Disclaimer */}
        <footer className="relative z-10 px-6 pb-5 text-center text-[11px] leading-relaxed text-slate-500 dark:text-white/45">
          Your data is encrypted and never sold. ChronicAI is not a substitute for
          professional medical advice.
        </footer>
      </div>
    </MotionConfig>
  );
}

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthSceneProvider>
      <AuthShell>{children}</AuthShell>
    </AuthSceneProvider>
  );
}

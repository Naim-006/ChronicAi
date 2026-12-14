"use client";

import React, { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  Bell,
  CheckCircle2,
  FileText,
  Pill,
  ScanLine,
  Sparkles,
  UserRound,
} from "lucide-react";

function AnimatedCounter({ target, suffix = "" }: { target: number; suffix?: string }) {
  const reducedMotion = useReducedMotion();
  const [val, setVal] = useState(reducedMotion ? target : 0);

  useEffect(() => {
    if (reducedMotion) {
      setVal(target);
      return;
    }
    let start: number | null = null;
    let raf = 0;
    const duration = 1100;
    const step = (ts: number) => {
      if (start === null) start = ts;
      const p = Math.min(1, (ts - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(Math.round(eased * target));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, reducedMotion]);

  return (
    <span>
      {val}
      {suffix}
    </span>
  );
}

function VitalWave({ colorClass }: { colorClass: string }) {
  const reducedMotion = useReducedMotion();
  return (
    <svg viewBox="0 0 64 20" className={`h-5 w-14 shrink-0 ${colorClass}`} fill="none" aria-hidden="true">
      <motion.path
        d="M1 12 H12 L17 5 L22 16 L27 8 L32 12 H44 L49 6 L54 14 L58 10 H63"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="18 6"
        animate={reducedMotion ? undefined : { strokeDashoffset: [0, -24] }}
        transition={{ duration: 2.2, repeat: Infinity, ease: "linear" }}
      />
    </svg>
  );
}

export function HeroHealthCard({
  engaged,
  onHoverChange,
}: {
  engaged: boolean;
  onHoverChange: (v: boolean) => void;
}) {
  const reducedMotion = useReducedMotion();
  const radius = 25;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference * (1 - 0.88);

  return (
    <div
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
      className="relative mx-auto w-full max-w-[460px]"
    >
      {/* Orbit Rings behind the health card */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-10 hidden items-center justify-center sm:flex"
      >
        <motion.div
          animate={reducedMotion ? undefined : { rotate: 360 }}
          transition={{
            duration: engaged ? 14 : 28,
            repeat: Infinity,
            ease: "linear",
          }}
          className={`h-[430px] w-[430px] rounded-full border transition-colors duration-300 ${
            engaged
              ? "border-emerald-400/45 shadow-[0_0_32px_rgba(52,211,153,0.2)]"
              : "border-emerald-400/18"
          }`}
          style={{ transform: "rotateX(58deg) rotateZ(-14deg)" }}
        >
          <span className="absolute -top-1 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-emerald-300 shadow-[0_0_10px_#6ee7b7]" />
        </motion.div>

        <motion.div
          animate={reducedMotion ? undefined : { rotate: -360 }}
          transition={{
            duration: engaged ? 18 : 36,
            repeat: Infinity,
            ease: "linear",
          }}
          className={`absolute h-[360px] w-[360px] rounded-full border border-dashed transition-colors duration-300 ${
            engaged ? "border-teal-300/40" : "border-teal-400/15"
          }`}
        />
      </div>

      {/* Floating Toast 1: Dose logged (top-right) */}
      <motion.div
        initial={reducedMotion ? false : { opacity: 0, scale: 0.85, y: 10 }}
        animate={
          reducedMotion
            ? { opacity: 1 }
            : { opacity: 1, scale: 1, y: [0, -5, 0] }
        }
        transition={{
          opacity: { duration: 0.35, delay: 0.5 },
          scale: { duration: 0.35, delay: 0.5 },
          y: { duration: 4.2, repeat: Infinity, ease: "easeInOut", delay: 0.9 },
        }}
        className="absolute -right-2 -top-4 z-20 flex items-center gap-2.5 rounded-2xl border border-emerald-400/35 bg-[#0a1c19]/90 px-3.5 py-2 shadow-xl [backdrop-filter:blur(16px)] sm:-right-5"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
          <CheckCircle2 className="h-4 w-4" />
        </span>
        <div>
          <p className="text-[11px] font-bold text-white leading-tight">Dose logged</p>
          <p className="text-[10px] text-white/55">Metformin • 8:00 AM</p>
        </div>
      </motion.div>

      {/* Main Glass Health Card */}
      <div
        className={`relative z-10 overflow-hidden rounded-[24px] border bg-[#0b1b19]/85 p-5 text-white shadow-[0_24px_64px_-16px_rgba(0,0,0,0.75)] [backdrop-filter:blur(22px)_saturate(140%)] transition-all duration-300 ${
          engaged
            ? "-translate-y-1 border-emerald-400/50 shadow-[0_28px_72px_-16px_rgba(16,185,129,0.28)]"
            : "border-white/12"
        }`}
      >
        {/* Top Row: Greeting + Sample Data badge */}
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-medium text-white/55">Good morning, Naim</p>
            <h2 className="font-display text-base font-extrabold text-white sm:text-lg">
              Here is your health today
            </h2>
          </div>
          <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
            Sample data
          </span>
        </div>

        {/* Metrics Row: Progress Ring + Glucose + BP */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-[auto_1fr_1fr]">
          {/* Progress Ring */}
          <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2.5">
            <div className="relative flex h-14 w-14 shrink-0 items-center justify-center">
              <svg viewBox="0 0 60 60" className="h-14 w-14 -rotate-90" aria-hidden="true">
                <circle
                  cx="30"
                  cy="30"
                  r={radius}
                  fill="none"
                  stroke="rgba(255,255,255,0.1)"
                  strokeWidth="5"
                />
                <motion.circle
                  cx="30"
                  cy="30"
                  r={radius}
                  fill="none"
                  stroke="#34d399"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  initial={reducedMotion ? { strokeDashoffset: targetOffset } : { strokeDashoffset: circumference }}
                  animate={{ strokeDashoffset: targetOffset }}
                  transition={{ duration: 1.1, ease: "easeOut", delay: 0.2 }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-display text-xs font-black text-white">
                  <AnimatedCounter target={88} suffix="%" />
                </span>
                <span className="text-[7px] font-bold uppercase tracking-wider text-emerald-300">
                  On Track
                </span>
              </div>
            </div>
          </div>

          {/* Fasting Glucose */}
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2.5">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-wider text-white/50">
                Fasting Glucose
              </p>
              <p className="mt-1 font-display text-base font-extrabold text-white">
                <AnimatedCounter target={108} />{" "}
                <span className="text-[10px] font-normal text-white/55">mg/dL</span>
              </p>
            </div>
            <VitalWave colorClass="text-emerald-400" />
          </div>

          {/* Blood Pressure */}
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2.5">
            <div>
              <p className="text-[9px] font-bold uppercase tracking-wider text-white/50">
                Blood Pressure
              </p>
              <p className="mt-1 font-display text-base font-extrabold text-white">
                <AnimatedCounter target={120} />/78{" "}
                <span className="text-[10px] font-normal text-white/55">mmHg</span>
              </p>
            </div>
            <VitalWave colorClass="text-cyan-400" />
          </div>
        </div>

        {/* Sliding Rows */}
        <div className="mt-3 space-y-2">
          {[
            {
              icon: Pill,
              iconClass: "bg-emerald-500/15 text-emerald-300",
              title: "Metformin 500mg",
              sub: "Taken • 8:00 AM",
              right: CheckCircle2,
              rightClass: "text-emerald-400",
            },
            {
              icon: FileText,
              iconClass: "bg-teal-500/15 text-teal-300",
              title: "Serum Creatinine Lab",
              sub: "0.84 mg/dL • Verified normal",
              right: CheckCircle2,
              rightClass: "text-emerald-400",
            },
            {
              icon: UserRound,
              iconClass: "bg-amber-500/15 text-amber-300",
              title: "Prof. Dr. Quazi Salim",
              sub: "Follow-up visit • CMH Dhaka",
              right: Bell,
              rightClass: "text-amber-300",
            },
          ].map((row, idx) => (
            <motion.div
              key={row.title}
              initial={reducedMotion ? false : { opacity: 0, x: 14 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.35, delay: 0.25 + idx * 0.1 }}
              className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${row.iconClass}`}
                >
                  <row.icon className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-white">{row.title}</p>
                  <p className="truncate text-[10px] text-white/55">{row.sub}</p>
                </div>
              </div>
              <row.right className={`h-4 w-4 shrink-0 ${row.rightClass}`} />
            </motion.div>
          ))}
        </div>

        {/* Grounded AI Analysis Box */}
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.55 }}
          className="mt-3 rounded-2xl border border-emerald-400/35 bg-emerald-500/10 p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" />
              Grounded AI Analysis
            </span>
            <span className="rounded-md bg-emerald-400/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-200">
              Popular Lab • p.1
            </span>
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-white/75">
            &ldquo;Serum creatinine is 0.84 mg/dL, well within the normal adult reference range (0.70–1.20).&rdquo;
          </p>
        </motion.div>
      </div>

      {/* Floating Toast 2: Record parsed (bottom-left) */}
      <motion.div
        initial={reducedMotion ? false : { opacity: 0, scale: 0.85, y: -10 }}
        animate={
          reducedMotion
            ? { opacity: 1 }
            : { opacity: 1, scale: 1, y: [0, 5, 0] }
        }
        transition={{
          opacity: { duration: 0.35, delay: 0.65 },
          scale: { duration: 0.35, delay: 0.65 },
          y: { duration: 4.8, repeat: Infinity, ease: "easeInOut", delay: 1.1 },
        }}
        className="absolute -bottom-4 -left-2 z-20 flex items-center gap-2.5 rounded-2xl border border-teal-400/35 bg-[#0a1c19]/90 px-3.5 py-2 shadow-xl [backdrop-filter:blur(16px)] sm:-left-5"
      >
        <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-teal-500/20 text-teal-300">
          <ScanLine className="h-4 w-4" />
        </span>
        <div>
          <p className="text-[11px] font-bold text-white leading-tight">Record parsed</p>
          <p className="text-[10px] text-white/55">12 biomarkers verified</p>
        </div>
      </motion.div>
    </div>
  );
}

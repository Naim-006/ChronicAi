"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { motion, MotionConfig, useReducedMotion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  Bell,
  Bot,
  CheckCircle2,
  ClipboardList,
  Cpu,
  FolderLock,
  HeartPulse,
  History,
  KeyRound,
  Lock,
  Moon,
  Pill,
  ScanLine,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Stethoscope,
  Sun,
  Vault,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/context/ThemeContext";
import { cn } from "@/lib/utils";
import { AuthCustomCursor } from "@/components/auth/AuthCustomCursor";
import { HeroHealthCard } from "@/components/landing/HeroHealthCard";

const fadeUp = {
  initial: { opacity: 0, y: 24 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-40px" },
  transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] as const },
};

const stagger = {
  initial: {},
  whileInView: { transition: { staggerChildren: 0.08 } },
  viewport: { once: true, margin: "-40px" },
};

const fadeUpChild = {
  initial: { opacity: 0, y: 20 },
  whileInView: { opacity: 1, y: 0 },
  transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] as const },
};

const features = [
  {
    icon: FolderLock,
    title: "Medical Vault & OCR",
    description:
      "Upload prescriptions, lab PDFs, and discharge summaries. Multimodal AI extracts structured values and indexes them for search.",
  },
  {
    icon: Bot,
    title: "RAG & MCP AI Copilot",
    description:
      "Ask about your labs or meds. Answers are grounded via pgvector RAG and MCP Server clinical tools with exact source citations.",
  },
  {
    icon: Stethoscope,
    title: "Find Specialist & Book",
    description:
      "Browse verified doctors across Bangladesh by city, specialty, or hospital, inspect chamber details, and book appointments.",
  },
  {
    icon: Share2,
    title: "2-Mode QR & Doctor Portal",
    description:
      "Share Approval-Required or Instant-Access QR codes with BMDC-verified doctors. Rotate your QR anytime to revoke all access.",
  },
  {
    icon: HeartPulse,
    title: "Chronic Care & Meds",
    description:
      "Track daily medications, glucose, blood pressure, and HbA1c trends in one calm daily workflow.",
  },
  {
    icon: History,
    title: "Timeline & Care Team",
    description:
      "Keep every visit, diagnosis, and your personal healthcare providers organized in chronological order.",
  },
];

const steps = [
  {
    step: "1",
    title: "Add your records",
    description:
      "Take a photo or upload a PDF. The app reads it and you check the result before it is saved.",
  },
  {
    step: "2",
    title: "See your whole health picture",
    description:
      "Tests, medicines, visits, and vitals line up on one timeline you can search anytime.",
  },
  {
    step: "3",
    title: "Ask the AI anything",
    description:
      "It answers only from your own records and shows you the verified source for every answer.",
  },
];

const futureHighlights = [
  {
    icon: KeyRound,
    tag: "MCP & RAG Engine",
    badge: "Live Architecture",
    badgeColor: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    title: "MCP Server & Grounded RAG Pipeline",
    description:
      "Powered by Model Context Protocol (MCP) server tooling and Supabase pgvector RAG. Clinical queries retrieve exact patient chunks, structured vitals, and verified guidelines before generating any response.",
  },
  {
    icon: ScanLine,
    tag: "Multimodal OCR",
    badge: "Bilingual Vision",
    badgeColor: "bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30",
    title: "Instant Prescription & Lab Parsing",
    description:
      "Snap a photo of handwritten Bengali/English prescriptions or upload lab PDFs. Multimodal AI extracts dosages, biomarkers, and dates directly into your longitudinal health timeline.",
  },
  {
    icon: Cpu,
    tag: "Three-Portal System",
    badge: "Role-Isolated",
    badgeColor: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30",
    title: "Patient, Doctor & Admin Portals",
    description:
      "Dedicated, strictly isolated workspaces: patients manage their health vault and QR consent; BMDC-verified doctors view pre-visit briefs; admins oversee verification, legal docs, and the specialist directory.",
  },
  {
    icon: Smartphone,
    tag: "Mobile-First UX",
    badge: "Responsive PWA",
    badgeColor: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30",
    title: "2-Mode QR & Instant Check-In",
    description:
      "Choose between Approval-Required QR codes or Instant-Access QR codes for rapid clinic check-ins. Rotating your QR code immediately revokes all prior doctor access grants.",
  },
  {
    icon: Lock,
    tag: "Zero-Trust Security",
    badge: "RLS + Encryption",
    badgeColor: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
    title: "Row-Level Isolated Health Vault",
    description:
      "All medical documents, extracted metrics, and vector embeddings are protected by Supabase Row-Level Security and strict role isolation across every API and route.",
  },
  {
    icon: Sparkles,
    tag: "Specialist Network",
    badge: "Live Directory",
    badgeColor: "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30",
    title: "Searchable Specialist Directory",
    description:
      "Discover verified doctors across Bangladesh by city, specialty, or hospital, inspect chamber fees and locations, and schedule appointments in one seamless flow.",
  },
];

const marqueeItems = [
  "Lab results & OCR",
  "Vector RAG Copilot",
  "MCP Clinical Tools",
  "Specialist Directory",
  "2-Mode QR Consent",
  "BMDC Doctor Portal",
  "Vitals & trends",
  "Medication reminders",
];

function HeroOrbitArt({
  engaged,
  parallax,
}: {
  engaged: boolean;
  parallax: { x: number; y: number };
}) {
  const reducedMotion = useReducedMotion();

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -left-24 top-1/2 hidden -translate-y-1/2 lg:block"
      style={{
        transform: reducedMotion
          ? undefined
          : `translate3d(${parallax.x}px, calc(-50% + ${parallax.y}px), 0)`,
        transition: "transform 180ms ease-out",
      }}
    >
      <div className="relative h-[380px] w-[380px]">
        <motion.div
          animate={reducedMotion ? undefined : { rotate: 360 }}
          transition={{
            duration: engaged ? 18 : 34,
            repeat: Infinity,
            ease: "linear",
          }}
          className={`absolute inset-4 rounded-full border transition-colors duration-300 ${
            engaged ? "border-emerald-400/40" : "border-emerald-400/15"
          }`}
        >
          <span className="absolute -top-1 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399]" />
        </motion.div>

        {/* DNA Orb */}
        <div className="absolute left-6 top-14 flex h-20 w-20 items-center justify-center rounded-full border border-emerald-500/30 bg-white/90 shadow-lg shadow-emerald-500/15 backdrop-blur-xl dark:border-emerald-400/30 dark:bg-[#0b1f1c]/80 dark:shadow-[0_0_28px_rgba(16,185,129,0.2)]">
          <svg viewBox="0 0 48 56" className="h-12 w-10 text-emerald-600 dark:text-emerald-300" fill="none">
            <path
              d="M14 6 C34 16, 34 26, 14 34 C-6 42, 34 48, 34 52"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M34 6 C14 16, 14 26, 34 34 C54 42, 14 48, 14 52"
              stroke="#14b8a6"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* Vault, Clipboard, Pills */}
        <div className="animate-float absolute left-2 top-52 flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200/90 bg-white/90 text-emerald-600 shadow-lg shadow-slate-300/40 backdrop-blur-md dark:border-white/15 dark:bg-[#0a1a17]/85 dark:text-emerald-300 dark:shadow-black/40">
          <Vault className="h-5 w-5" />
        </div>
        <div
          className="animate-float-soft absolute bottom-6 left-16 flex h-12 w-12 items-center justify-center rounded-2xl border border-slate-200/90 bg-white/90 text-teal-600 shadow-lg shadow-slate-300/40 backdrop-blur-md dark:border-white/15 dark:bg-[#0a1a17]/85 dark:text-teal-300 dark:shadow-black/40"
          style={{ animationDelay: "0.9s" }}
        >
          <ClipboardList className="h-5 w-5" />
        </div>
        <div
          className="animate-float absolute left-24 top-2 flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200/90 bg-white/90 text-cyan-600 shadow-lg shadow-slate-300/40 backdrop-blur-md dark:border-white/15 dark:bg-[#0a1a17]/85 dark:text-cyan-300 dark:shadow-black/40"
          style={{ animationDelay: "1.4s" }}
        >
          <Pill className="h-4 w-4" />
        </div>
      </div>
    </div>
  );
}

export default function LandingPage() {
  const { resolvedTheme, toggleTheme } = useTheme();
  const reducedMotion = useReducedMotion();
  const [scrolled, setScrolled] = useState(false);
  const [cardHovered, setCardHovered] = useState(false);
  const [ctaHovered, setCtaHovered] = useState(false);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const [btnRipple, setBtnRipple] = useState<{ key: number; x: number; y: number } | null>(null);

  const heroEngaged = cardHovered || ctaHovered;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const handleHeroMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (reducedMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setParallax({ x: Math.round(nx * 14), y: Math.round(ny * 14) });
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen overflow-x-hidden bg-gradient-to-br from-slate-100 via-sky-50/70 to-emerald-50/60 text-slate-900 transition-colors duration-300 dark:from-[#030b09] dark:via-[#061613] dark:to-[#04100d] dark:text-white">
        <AuthCustomCursor roleMode="doctor" />

        {/* 1. Sticky Glass Navbar */}
        <header
          className={cn(
            "sticky top-0 z-40 border-b transition-all duration-300 [backdrop-filter:blur(18px)_saturate(140%)]",
            scrolled
              ? "border-slate-200/80 bg-white/90 shadow-sm dark:border-white/12 dark:bg-[#04100d]/92 dark:shadow-lg dark:shadow-black/30"
              : "border-slate-200/50 bg-white/75 dark:border-white/[0.06] dark:bg-[#04100d]/60"
          )}
        >
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
            <Link href="/" className="flex shrink-0 items-center gap-2.5">
              <div className="relative flex h-9 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200/80 bg-white p-0.5 shadow-xs dark:border-white/15">
                <Image
                  src="/brand-logo.png"
                  alt="ChronicAI Logo"
                  width={48}
                  height={30}
                  className="h-full w-full scale-110 object-contain"
                  priority
                />
              </div>
              <span className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                Chronic<span className="text-emerald-600 dark:text-emerald-400">AI</span>
              </span>
            </Link>

            <nav className="hidden items-center gap-6 text-xs font-semibold text-slate-600 dark:text-white/70 md:flex">
              <a href="#features" className="transition-colors hover:text-emerald-600 dark:hover:text-emerald-300">
                Features
              </a>
              <a href="#how-it-works" className="transition-colors hover:text-emerald-600 dark:hover:text-emerald-300">
                How it works
              </a>
              <a
                href="#vision"
                className="flex items-center gap-1.5 transition-colors hover:text-emerald-600 dark:hover:text-emerald-300"
              >
                Platform
              </a>
              <a href="#safety" className="transition-colors hover:text-emerald-600 dark:hover:text-emerald-300">
                Safety
              </a>
              <Link href="/docs" className="transition-colors hover:text-emerald-600 dark:hover:text-emerald-300">
                API Docs
              </Link>
            </nav>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-600 shadow-xs transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-white/15 dark:bg-white/[0.06] dark:text-white/75 dark:hover:bg-white/10 dark:hover:text-white"
              >
                {resolvedTheme === "dark" ? (
                  <Sun className="h-4 w-4 text-amber-400" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
              </button>

              <Link
                href="/login"
                onMouseEnter={() => setCtaHovered(true)}
                onMouseLeave={() => setCtaHovered(false)}
                className="rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:text-slate-900 dark:text-white/80 dark:hover:text-white"
              >
                Sign In
              </Link>

              <Link
                href="/signup"
                onMouseEnter={() => setCtaHovered(true)}
                onMouseLeave={() => setCtaHovered(false)}
                className="group relative inline-flex h-9 items-center justify-center overflow-hidden rounded-full bg-gradient-to-r from-emerald-400 to-teal-300 px-4 text-xs font-extrabold text-slate-950 shadow-[0_0_20px_rgba(16,185,129,0.3)] transition-all hover:brightness-110 active:scale-[0.97]"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 w-1/3 -translate-x-full -skew-x-12 bg-white/40 transition-transform duration-500 group-hover:translate-x-[350%]"
                />
                Get started
              </Link>
            </div>
          </div>
        </header>

        {/* 2. Hero Section */}
        <section
          onMouseMove={handleHeroMouseMove}
          onMouseLeave={() => setParallax({ x: 0, y: 0 })}
          className="relative overflow-hidden pb-12 pt-10 sm:pt-16 lg:pt-20"
        >
          {/* Ambient radial meshes */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className="animate-blob absolute -left-24 -top-24 h-96 w-96 rounded-full bg-emerald-500/20 blur-[120px]" />
            <div className="animate-blob-slow absolute right-1/4 top-1/4 h-96 w-96 rounded-full bg-teal-400/12 blur-[130px]" />
            <div className="dot-grid-light absolute inset-0 opacity-25 [mask-image:radial-gradient(ellipse_75%_75%_at_50%_40%,black,transparent)]" />
          </div>

          <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10">
            {/* Hero Left */}
            <div className="relative">
              <HeroOrbitArt engaged={heroEngaged} parallax={parallax} />

              <div className="relative z-10">
                <h1 className="font-display text-4xl font-black leading-[1.08] tracking-tight text-slate-900 dark:text-white sm:text-5xl lg:text-[3.4rem]">
                  <motion.span
                    initial={reducedMotion ? false : { opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45, ease: "easeOut" }}
                    className="block"
                  >
                    All your medical needs
                  </motion.span>
                  <motion.span
                    initial={reducedMotion ? false : { opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45, delay: 0.14, ease: "easeOut" }}
                    className="mt-1 inline-block"
                  >
                    in{" "}
                    <span className="relative inline-block text-emerald-600 dark:text-emerald-400">
                      one place.
                      {/* Animated underline */}
                      <svg
                        viewBox="0 0 220 14"
                        className="absolute -bottom-2 left-0 h-3 w-full"
                        fill="none"
                        aria-hidden="true"
                      >
                        <motion.path
                          d="M3 9 Q 110 2 217 8"
                          stroke="#34d399"
                          strokeWidth="4"
                          strokeLinecap="round"
                          initial={reducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
                          animate={{ pathLength: 1 }}
                          transition={{ duration: 0.6, delay: 0.45, ease: "easeOut" }}
                        />
                      </svg>
                    </span>
                  </motion.span>
                </h1>

                <motion.p
                  initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 0.28 }}
                  className="mt-6 max-w-lg text-sm leading-relaxed text-slate-600 dark:text-white/65 sm:text-base"
                >
                  ChronicAI keeps your test results, prescriptions, visits, and daily
                  vitals together. Ask questions and get answers that cite the exact
                  verified record they came from.
                </motion.p>

                {/* Two CTA Buttons */}
                <motion.div
                  initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 0.36 }}
                  className="mt-7 flex flex-wrap items-center gap-3"
                >
                  <Link
                    href="/signup"
                    onMouseEnter={() => setCtaHovered(true)}
                    onMouseLeave={() => setCtaHovered(false)}
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      setBtnRipple({
                        key: Date.now(),
                        x: e.clientX - rect.left,
                        y: e.clientY - rect.top,
                      });
                    }}
                    className="group relative inline-flex h-12 items-center justify-center gap-2 overflow-hidden rounded-full bg-gradient-to-r from-emerald-400 to-teal-300 px-6 text-sm font-extrabold text-slate-950 shadow-[0_0_28px_rgba(16,185,129,0.35)] transition-all hover:brightness-110 active:scale-[0.97]"
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-0 w-1/3 -translate-x-full -skew-x-12 bg-white/45 transition-transform duration-500 group-hover:translate-x-[350%]"
                    />
                    {btnRipple && !reducedMotion && (
                      <motion.span
                        key={btnRipple.key}
                        initial={{ scale: 0, opacity: 0.5 }}
                        animate={{ scale: 4, opacity: 0 }}
                        transition={{ duration: 0.45 }}
                        style={{ left: btnRipple.x, top: btnRipple.y }}
                        className="pointer-events-none absolute h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/50"
                      />
                    )}
                    <span>Create free account</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </Link>

                  <a
                    href="#how-it-works"
                    className="inline-flex h-12 items-center justify-center rounded-full border border-slate-200 bg-white px-6 text-sm font-semibold text-slate-800 shadow-xs backdrop-blur-md transition-all hover:border-emerald-400/60 hover:bg-slate-50 active:scale-[0.97] dark:border-white/15 dark:bg-white/[0.06] dark:text-white dark:hover:border-emerald-400/40 dark:hover:bg-white/[0.1]"
                  >
                    See how it works
                  </a>
                </motion.div>

                {/* Three Trust Chips */}
                <motion.div
                  initial={reducedMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.45, delay: 0.46 }}
                  className="mt-7 flex flex-wrap items-center gap-2.5"
                >
                  {[
                    { icon: Lock, label: "Encrypted vault" },
                    { icon: Sparkles, label: "Grounded citations" },
                    { icon: ShieldCheck, label: "100% Patient privacy" },
                  ].map(({ icon: Icon, label }) => (
                    <span
                      key={label}
                      className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 dark:border-white/12 bg-white/85 dark:bg-white/[0.04] px-3 py-1.5 text-[11px] font-semibold text-slate-600 dark:text-white/75"
                    >
                      <Icon className="h-3.5 w-3.5 text-emerald-400" />
                      {label}
                    </span>
                  ))}
                </motion.div>
              </div>
            </div>

            {/* Hero Right: 3D-Perspective Demo Health Card */}
            <motion.div
              initial={reducedMotion ? false : { opacity: 0, y: 18, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.55, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
              style={{
                transform: reducedMotion
                  ? undefined
                  : `perspective(1200px) rotateX(${(-parallax.y * 0.25).toFixed(2)}deg) rotateY(${(parallax.x * 0.25).toFixed(2)}deg)`,
              }}
              className="transition-transform duration-200 ease-out"
            >
              <HeroHealthCard engaged={heroEngaged} onHoverChange={setCardHovered} />
            </motion.div>
          </div>

          {/* 3. Feature Ticker (loops seamlessly and pauses on hover) */}
          <div className="relative mt-16 border-y border-slate-200/80 dark:border-white/[0.08] bg-white/[0.02] py-3.5 overflow-hidden">
            <div className="group flex w-max">
              <div
                className="flex shrink-0 items-center gap-8 pr-8 group-hover:[animation-play-state:paused]"
                style={{
                  animation: reducedMotion ? "none" : "marquee-scroll 26s linear infinite",
                }}
              >
                {[...marqueeItems, ...marqueeItems].map((item, idx) => (
                  <span
                    key={`${item}-${idx}`}
                    className="inline-flex items-center gap-3 text-xs font-semibold text-slate-600 dark:text-white/60"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    {item}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Features Section */}
        <section id="features" className="relative mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
          <motion.div {...fadeUp} className="mx-auto max-w-2xl text-center">
            <span className="inline-flex rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              What you get
            </span>
            <h2 className="mt-3 font-display text-2xl font-black tracking-tight text-slate-900 dark:text-white sm:text-4xl">
              Everything your health produces,{" "}
              <span className="bg-gradient-to-r from-emerald-600 to-teal-500 bg-clip-text text-transparent dark:from-emerald-400 dark:to-teal-300">
                in one app
              </span>
            </h2>
            <p className="mt-3 text-sm font-medium text-slate-600 dark:text-white/60 sm:text-base">
              No more digging through folders of PDFs. No more guessing what your
              last test said.
            </p>
          </motion.div>

          <motion.div
            {...stagger}
            className="mt-10 grid grid-cols-1 gap-4 sm:mt-12 sm:grid-cols-2 lg:grid-cols-3"
          >
            {features.map((feature) => (
              <motion.div
                key={feature.title}
                {...fadeUpChild}
                className="group relative overflow-hidden rounded-3xl border border-slate-200/80 dark:border-white/10 bg-white/75 dark:bg-white/[0.04] p-6 backdrop-blur-2xl shadow-xs transition-all duration-300 hover:-translate-y-1 hover:border-emerald-400/50 hover:shadow-xl hover:shadow-emerald-500/10"
              >
                <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-emerald-400/0 blur-2xl transition-colors duration-300 group-hover:bg-emerald-400/15" />
                <span className="mb-3.5 inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-600 transition-transform duration-300 group-hover:scale-105 dark:bg-emerald-500/15 dark:text-emerald-300">
                  <feature.icon className="h-5 w-5" />
                </span>
                <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  {feature.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-white/60 sm:text-sm">
                  {feature.description}
                </p>
              </motion.div>
            ))}
          </motion.div>
        </section>

        {/* How it works Section */}
        <section
          id="how-it-works"
          className="relative border-y border-slate-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-[#071412]/70 backdrop-blur-2xl"
        >
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
            <motion.div {...fadeUp} className="mx-auto max-w-2xl text-center">
              <span className="inline-flex rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                How it works
              </span>
              <h2 className="mt-3 font-display text-2xl font-black tracking-tight text-slate-900 dark:text-white sm:text-4xl">
                Three steps, then it runs itself
              </h2>
            </motion.div>

            <motion.div
              {...stagger}
              className="relative mt-10 grid gap-6 sm:mt-14 md:grid-cols-3 md:gap-8"
            >
              <div className="absolute left-0 right-0 top-7 hidden border-t-2 border-dashed border-emerald-500/20 md:block" />
              {steps.map((item) => (
                <motion.div
                  key={item.step}
                  {...fadeUpChild}
                  className="relative flex items-start gap-4 rounded-2xl border border-slate-200/80 bg-white/85 p-5 text-left dark:border-white/10 dark:bg-white/[0.03] md:block md:border-none md:bg-transparent md:p-0"
                >
                  <span className="relative z-10 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-50 font-display text-xl font-black text-emerald-700 shadow-sm dark:border-emerald-400/25 dark:bg-[#0a1d19] dark:text-emerald-400 dark:shadow-md sm:h-14 sm:w-14">
                    {item.step}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white sm:text-lg md:mt-5">
                      {item.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-white/60 sm:text-sm">
                      {item.description}
                    </p>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </div>
        </section>

        {/* Platform Architecture Section */}
        <section id="vision" className="relative mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
          <motion.div {...fadeUp} className="mx-auto max-w-3xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              <span>Production Clinical Platform · Multi-Portal Architecture</span>
            </div>

            <h2 className="mt-4 font-display text-2xl font-black tracking-tight text-slate-900 dark:text-white sm:text-4xl lg:text-5xl">
              Built for real-world{" "}
              <span className="bg-gradient-to-r from-emerald-600 via-teal-500 to-emerald-500 bg-clip-text text-transparent dark:from-emerald-400 dark:via-teal-300 dark:to-emerald-400">
                chronic care &amp; clinical trust.
              </span>
            </h2>
            <p className="mt-4 text-xs leading-relaxed text-slate-600 dark:text-white/65 sm:text-base">
              ChronicAI unites a patient-owned medical vault, grounded pgvector RAG &amp; MCP server
              tooling, a verified specialist directory, and a BMDC-verified doctor portal.
            </p>
          </motion.div>

          <motion.div
            {...stagger}
            className="mt-12 grid grid-cols-1 gap-5 sm:mt-16 md:grid-cols-2 lg:grid-cols-3"
          >
            {futureHighlights.map((card) => {
              const Icon = card.icon;
              return (
                <motion.div
                  key={card.title}
                  {...fadeUpChild}
                  className="group flex flex-col justify-between rounded-3xl border border-slate-200/80 dark:border-white/10 bg-white/85 dark:bg-white/[0.04] p-6 backdrop-blur-xl transition-all duration-300 hover:border-emerald-500/35"
                >
                  <div>
                    <div className="mb-4 flex items-center justify-between gap-2">
                      <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300">
                        <Icon className="h-5 w-5" />
                      </span>
                      <span
                        className={cn(
                          "rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider",
                          card.badgeColor
                        )}
                      >
                        {card.badge}
                      </span>
                    </div>
                    <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                      {card.tag}
                    </span>
                    <h3 className="font-display text-lg font-bold leading-snug text-slate-900 dark:text-white">
                      {card.title}
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-white/60 sm:text-sm">
                      {card.description}
                    </p>
                  </div>
                  <div className="mt-5 flex items-center justify-between border-t border-slate-200/80 dark:border-white/10 pt-3.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    <span>Live in ChronicAI</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                  </div>
                </motion.div>
              );
            })}
          </motion.div>

          <motion.div
            {...fadeUp}
            className="mt-10 flex flex-col items-center justify-between gap-4 rounded-[2rem] border border-slate-200/90 bg-white/85 p-6 text-center shadow-lg shadow-slate-300/30 backdrop-blur-2xl dark:border-white/10 dark:bg-[#0b1715]/90 dark:shadow-black/40 sm:flex-row sm:text-left"
          >
            <div>
              <span className="mb-1 inline-block text-[10px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
                Complete Clinical Ecosystem
              </span>
              <p className="text-xs font-semibold text-slate-800 dark:text-white/85 sm:text-sm">
                Store your health records once — let grounded AI, medication tracking, and verified doctors support you for life.
              </p>
            </div>
            <Button
              size="sm"
              className="h-9 shrink-0 rounded-full bg-gradient-to-r from-emerald-600 to-teal-600 px-5 text-xs font-bold text-white shadow-sm hover:brightness-110 dark:from-emerald-500 dark:to-teal-400 dark:text-slate-950"
              asChild
            >
              <Link href="/signup">
                Get Started Now
                <ArrowRight className="ml-1.5 h-3 w-3" />
              </Link>
            </Button>
          </motion.div>
        </section>

        {/* Safety Section */}
        <section id="safety" className="relative mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
          <motion.div
            {...fadeUp}
            className="relative overflow-hidden rounded-[2rem] border border-slate-200/90 bg-white/90 px-6 py-10 shadow-2xl shadow-slate-300/40 backdrop-blur-2xl dark:border-white/10 dark:bg-[#0b1715]/90 dark:shadow-black/50 sm:px-12 sm:py-14"
          >
            <div className="dot-grid-light absolute inset-0 opacity-20 dark:opacity-35" />
            <div className="relative grid items-center gap-8 lg:grid-cols-2 lg:gap-10">
              <div>
                <span className="inline-flex rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                  Security &amp; Privacy First
                </span>
                <h2 className="mt-3 font-display text-2xl font-black tracking-tight text-slate-900 dark:text-white sm:text-4xl">
                  Built so you stay in charge
                </h2>
                <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-white/65 sm:text-sm">
                  Health data is sensitive. ChronicAI is designed around that — you
                  decide what gets stored, what the AI can see, and who gets access.
                </p>
                <ul className="mt-5 space-y-3">
                  {[
                    "AI only answers from your own records, with citations",
                    "Red-flag symptoms get an emergency warning, not a chat reply",
                    "You review every extracted value before it is saved",
                    "Doctor links expire automatically — no permanent access",
                  ].map((point) => (
                    <li key={point} className="flex items-start gap-2.5 text-xs text-slate-800 dark:text-white/80 sm:text-sm">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  { icon: FolderLock, title: "Encrypted vault", text: "Files stored encrypted, readable only by you." },
                  { icon: ShieldCheck, title: "Row-level security", text: "Database rules make sure users only see their own data." },
                  { icon: Bot, title: "Cited answers", text: "Every AI answer links back to the document it used." },
                  { icon: Bell, title: "Emergency alerts", text: "Danger signs are flagged before anything else." },
                ].map((card) => (
                  <div
                    key={card.title}
                    className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white/85 dark:bg-white/[0.04] p-5 backdrop-blur-md"
                  >
                    <card.icon className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                    <p className="mt-2.5 text-xs font-bold text-slate-900 dark:text-white sm:text-sm">{card.title}</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-white/60 sm:text-xs">
                      {card.text}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        </section>

        {/* CTA Section */}
        <section className="relative mx-auto max-w-6xl px-4 pb-16 sm:px-6 sm:pb-24">
          <motion.div
            {...fadeUp}
            className="relative overflow-hidden rounded-[2rem] border border-slate-200/90 bg-white/90 px-6 py-12 text-center shadow-2xl shadow-slate-300/40 backdrop-blur-2xl dark:border-white/10 dark:bg-[#0b1715]/90 dark:shadow-black/50 sm:px-12 sm:py-16"
          >
            <h2 className="font-display text-2xl font-black tracking-tight text-slate-900 dark:text-white sm:text-4xl">
              Stop digging through folders of health papers.
            </h2>
            <p className="mx-auto mt-3 max-w-lg text-xs text-slate-600 dark:text-white/65 sm:text-base">
              Create your account and add your first record in a few minutes.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button
                size="lg"
                className="h-12 w-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-300 px-8 text-sm font-extrabold text-slate-950 shadow-md shadow-emerald-500/25 hover:brightness-110 sm:w-auto"
                asChild
              >
                <Link href="/signup">
                  Get started free
                  <ArrowRight className="ml-1.5 h-4 w-4" />
                </Link>
              </Button>
              <Button
                variant="outline"
                size="lg"
                className="h-12 w-full rounded-full border-slate-200/80 bg-white/85 px-8 text-sm font-semibold text-slate-900 hover:bg-slate-100 dark:border-white/15 dark:bg-white/[0.06] dark:text-white dark:hover:bg-white/[0.12] sm:w-auto"
                asChild
              >
                <Link href="/login">I already have an account</Link>
              </Button>
            </div>
          </motion.div>
        </section>

        {/* Footer */}
        <footer className="relative border-t border-slate-200/80 dark:border-white/[0.08] bg-white/90 dark:bg-[#04100d]/90 py-8 backdrop-blur-xl sm:py-10">
          <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 text-center text-xs text-slate-500 dark:text-white/50 sm:flex-row sm:px-6 sm:text-left">
            <div className="flex items-center gap-2">
              <div className="relative flex h-6 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-200/80 dark:border-white/15 bg-white p-0.5">
                <Image
                  src="/brand-logo.png"
                  alt="ChronicAI"
                  width={32}
                  height={20}
                  className="h-full w-full scale-110 object-contain"
                />
              </div>
              <span className="font-display font-extrabold text-slate-900 dark:text-white">
                Chronic<span className="text-emerald-600 dark:text-emerald-400">AI</span>
              </span>
              <span className="hidden sm:inline">· All your health records, one calm place.</span>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <Link
                href="/docs"
                className="text-[11px] font-medium text-slate-500 dark:text-white/50 transition-colors hover:text-emerald-600 dark:hover:text-emerald-400"
              >
                Developer API &amp; Docs
              </Link>
              <p className="text-[11px] font-medium">
                Not a substitute for professional medical advice.
              </p>
            </div>
          </div>
        </footer>

        <style jsx global>{`
          @keyframes marquee-scroll {
            0% {
              transform: translate3d(0, 0, 0);
            }
            100% {
              transform: translate3d(-50%, 0, 0);
            }
          }
        `}</style>
      </div>
    </MotionConfig>
  );
}

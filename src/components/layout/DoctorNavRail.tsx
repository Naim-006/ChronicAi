"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import {
  AnimatePresence,
  motion,
  MotionConfig,
  useReducedMotion,
} from "framer-motion";
import {
  Home,
  Users,
  FileText,
  Calendar,
  CheckCircle2,
  PanelLeftClose,
  PanelLeftOpen,
  ArrowLeftRight,
  FolderHeart,
  Settings,
  BadgeCheck,
  Lightbulb,
  ChevronUp,
  Stethoscope,
  UserRound,
  LogOut,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/context/LanguageContext";
import { useAuth } from "@/context/AuthContext";

interface DoctorNavItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  disabled?: boolean;
  tooltip?: string;
}

const doctorNavSections: { title: string; items: DoctorNavItem[] }[] = [
  {
    title: "Clinical Core",
    items: [
      { name: "Doctor Dashboard", href: "/doctor/dashboard", icon: Home },
      {
        name: "Live Queue",
        href: "/doctor/queue",
        icon: Users,
        badge: "Live",
      },
    ],
  },
  {
    title: "Care & Records",
    items: [
      { name: "Patients Directory", href: "/doctor/patients", icon: FolderHeart },
      { name: "Consultations & Rx", href: "/doctor/consultations", icon: FileText },
      { name: "Follow-ups Due", href: "/doctor/follow-ups", icon: Calendar },
      {
        name: "Clinical AI Insights",
        href: "#",
        icon: Lightbulb,
        disabled: true,
        tooltip: "Coming soon",
      },
    ],
  },
];

function ActiveEcgLine({ reducedMotion }: { reducedMotion: boolean | null }) {
  return (
    <svg
      viewBox="0 0 28 14"
      className="h-3.5 w-7 shrink-0 text-emerald-500 dark:text-emerald-300"
      fill="none"
      aria-hidden="true"
    >
      <motion.path
        d="M1 8 H6 L9 2 L12 12 L15 5 L18 8 H27"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={reducedMotion ? false : { pathLength: 0, opacity: 0.4 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: reducedMotion ? 0 : 0.45, ease: "easeOut" }}
      />
    </svg>
  );
}

export function DoctorNavRail() {
  const pathname = usePathname();
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [hoverPos, setHoverPos] = useState<{ id: string; x: number; y: number } | null>(
    null
  );
  const profilePopoverRef = useRef<HTMLDivElement>(null);
  const { t } = useLanguage();
  const { user, profile, doctorProfile, isDoctor, signOut } = useAuth();

  const doctorName =
    doctorProfile?.full_name ||
    profile?.full_name ||
    user?.user_metadata?.full_name ||
    "Doctor";
  const doctorSpecialty = doctorProfile?.specialty || "General Physician";

  const initials = doctorName
    .replace(/^Dr\.\s+/i, "")
    .split(" ")
    .map((n: string) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const currentAvatar =
    profile?.avatar_url ||
    (user?.user_metadata?.avatar_url as string) ||
    null;

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        profilePopoverRef.current &&
        !profilePopoverRef.current.contains(e.target as Node)
      ) {
        setIsProfileMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsProfileMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  const getLocalizedName = (href: string, fallback: string) => {
    switch (href) {
      case "/doctor/dashboard":
        return t("doctor.nav.dashboard", fallback);
      case "/doctor/queue":
        return t("doctor.nav.queue", fallback);
      case "/doctor/consultations":
        return t("doctor.nav.consultations", fallback);
      case "/doctor/follow-ups":
        return t("doctor.nav.followups", fallback);
      default:
        return fallback;
    }
  };

  let itemStaggerIndex = 0;

  return (
    <MotionConfig reducedMotion="user">
      {/* Floating Wrapper: 12px margin from top, left, and bottom */}
      <div className="relative hidden lg:block shrink-0 sticky top-3 ml-3 my-3 h-[calc(100vh-24px)] z-20">
        {/* Slow-moving ambient teal/indigo glow behind the glass panel */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-2 -z-10 overflow-hidden rounded-[26px]"
        >
          <motion.div
            animate={
              reducedMotion
                ? undefined
                : { x: [0, 14, -8, 0], y: [0, 18, -10, 0] }
            }
            transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
            className="absolute -left-6 -top-6 h-44 w-44 rounded-full bg-teal-500/20 blur-3xl dark:bg-teal-400/20"
          />
          <motion.div
            animate={
              reducedMotion
                ? undefined
                : { x: [0, -12, 10, 0], y: [0, -16, 12, 0] }
            }
            transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
            className="absolute -bottom-6 -right-6 h-48 w-48 rounded-full bg-indigo-500/18 blur-3xl dark:bg-indigo-500/22"
          />
        </div>

        <motion.aside
          initial={false}
          animate={{ width: isCollapsed ? 72 : 264 }}
          transition={{
            duration: reducedMotion ? 0 : 0.22,
            ease: [0.22, 1, 0.36, 1],
          }}
          className={cn(
            "flex h-full flex-col overflow-visible rounded-[20px] select-none",
            "border border-slate-200/80 dark:border-white/[0.08]",
            "bg-white/95 supports-[backdrop-filter]:bg-white/80 dark:bg-[#09121e] dark:supports-[backdrop-filter]:bg-[#09121e]/72",
            "[backdrop-filter:blur(20px)_saturate(140%)]",
            "shadow-[0_14px_40px_-12px_rgba(15,23,42,0.18)] dark:shadow-[0_18px_48px_-12px_rgba(0,0,0,0.65)]"
          )}
        >
          {/* Brand Header */}
          <div className="flex h-[62px] shrink-0 items-center justify-between border-b border-slate-200/60 dark:border-white/[0.06] px-4">
            <Link
              href="/doctor/dashboard"
              className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70"
              title="ChronicAI Doctor Dashboard"
            >
              <div className="relative flex h-9 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200/80 bg-white p-0.5 shadow-xs">
                <Image
                  src="/logo.png"
                  alt="ChronicAI Logo"
                  width={42}
                  height={28}
                  className="h-full w-full scale-110 object-contain"
                  priority
                />
              </div>
              {!isCollapsed && (
                <motion.div
                  initial={reducedMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.18 }}
                  className="min-w-0"
                >
                  <span className="block text-[15px] font-extrabold leading-none tracking-tight text-slate-900 dark:text-white">
                    Chronic<span className="text-emerald-500 dark:text-emerald-400">AI</span>
                  </span>
                  <div className="mt-1 flex items-center gap-1.5">
                    <span className="rounded-md border border-emerald-300/50 bg-emerald-100/80 px-1.5 py-0.2 text-[9px] font-extrabold uppercase tracking-[0.16em] text-emerald-700 dark:border-emerald-600/40 dark:bg-emerald-950/80 dark:text-emerald-300">
                      CLINICAL
                    </span>
                    <span className="text-[9px] font-semibold text-slate-400">MD</span>
                  </div>
                </motion.div>
              )}
            </Link>

            {!isCollapsed && (
              <button
                type="button"
                onClick={() => setIsCollapsed(true)}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 dark:hover:bg-white/10 dark:hover:text-white"
                title="Collapse sidebar"
                aria-label="Collapse sidebar"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Scrollable Navigation Groups */}
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 space-y-3.5">
            {isCollapsed && (
              <button
                type="button"
                onClick={() => setIsCollapsed(false)}
                className="mx-auto flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 dark:hover:bg-white/10 dark:hover:text-white"
                title="Expand sidebar"
                aria-label="Expand sidebar"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            )}

            {doctorNavSections.map((section) => (
              <div key={section.title}>
                {!isCollapsed && (
                  <div className="mb-1 px-2.5">
                    <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                      {section.title}
                    </span>
                  </div>
                )}

                <div className="space-y-0.5">
                  {section.items.map((item) => {
                    const staggerDelay = reducedMotion ? 0 : itemStaggerIndex * 0.03;
                    itemStaggerIndex += 1;

                    const isActive =
                      !item.disabled &&
                      (pathname === item.href ||
                        (item.href !== "/doctor/dashboard" &&
                          pathname.startsWith(item.href)));
                    const Icon = item.icon;
                    const label = getLocalizedName(item.href, item.name);

                    if (item.disabled) {
                      return (
                        <motion.div
                          key={item.name}
                          initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.2, delay: staggerDelay }}
                          aria-disabled="true"
                          title={item.tooltip || "Coming soon"}
                          className={cn(
                            "flex cursor-not-allowed select-none items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-400/70 dark:text-slate-500",
                            isCollapsed && "justify-center px-2"
                          )}
                        >
                          <Icon className="h-4 w-4 shrink-0 text-slate-400/60 dark:text-slate-600" />
                          {!isCollapsed && (
                            <span className="flex-1 truncate transition-opacity duration-150">
                              {label}
                            </span>
                          )}
                          {!isCollapsed && (
                            <span className="rounded-md border border-slate-200/70 bg-slate-100/80 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-400">
                              Soon
                            </span>
                          )}
                        </motion.div>
                      );
                    }

                    const isHovered = hoverPos?.id === item.name;

                    return (
                      <motion.div
                        key={item.name}
                        initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.2, delay: staggerDelay }}
                      >
                        <Link
                          href={item.href}
                          title={isCollapsed ? label : undefined}
                          onMouseMove={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            setHoverPos({
                              id: item.name,
                              x: e.clientX - rect.left,
                              y: e.clientY - rect.top,
                            });
                          }}
                          onMouseLeave={() => setHoverPos(null)}
                          className={cn(
                            "relative flex items-center gap-2.5 overflow-hidden rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors duration-200 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70",
                            isActive
                              ? "text-emerald-900 dark:text-emerald-100"
                              : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white",
                            isCollapsed && "justify-center px-2"
                          )}
                        >
                          {/* Faint cursor-following hover spotlight */}
                          {isHovered && !isActive && !reducedMotion && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 -z-10 transition-opacity duration-150"
                              style={{
                                background: `radial-gradient(110px circle at ${hoverPos.x}px ${hoverPos.y}px, rgba(16, 185, 129, 0.14), transparent 70%)`,
                              }}
                            />
                          )}

                          {/* Sliding Active Highlight */}
                          {isActive && (
                            <motion.span
                              layoutId="clinical-pulse-active"
                              transition={{
                                type: "spring",
                                stiffness: 420,
                                damping: 34,
                                duration: reducedMotion ? 0 : undefined,
                              }}
                              className="absolute inset-0 -z-10 rounded-xl border border-emerald-300/80 bg-emerald-100/80 shadow-xs dark:border-emerald-400/35 dark:bg-[#0c2924] dark:bg-gradient-to-r dark:from-emerald-500/20 dark:via-emerald-500/10 dark:to-transparent dark:shadow-[0_0_18px_rgba(16,185,129,0.18)]"
                            >
                              {/* 3px Glowing Left Bar */}
                              <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-emerald-500 dark:bg-emerald-400 dark:shadow-[0_0_10px_rgba(52,211,153,0.9)]" />
                            </motion.span>
                          )}

                          <Icon
                            className={cn(
                              "h-4 w-4 shrink-0 transition-transform duration-150 group-hover:translate-x-[2px]",
                              isActive
                                ? "text-emerald-600 dark:text-emerald-300"
                                : "text-slate-400 group-hover:text-slate-700 dark:group-hover:text-white"
                            )}
                          />

                          {!isCollapsed && (
                            <span className="flex-1 truncate transition-opacity duration-150">
                              {label}
                            </span>
                          )}

                          {!isCollapsed && item.badge && (
                            <span className="shrink-0 rounded-full border border-emerald-300/70 bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-950/70 dark:text-emerald-300">
                              {item.badge}
                            </span>
                          )}

                          {!isCollapsed && isActive && (
                            <ActiveEcgLine reducedMotion={reducedMotion} />
                          )}
                        </Link>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Pinned Footer Block: Portal Switch + Doctor Profile Card */}
          <div className="mt-auto shrink-0 border-t border-slate-200/60 dark:border-white/[0.06] p-3 space-y-2">
            {/* Segmented Toggle: Doctor | Patient with sliding thumb */}
            {!isCollapsed ? (
              <div
                role="group"
                aria-label="Portal Switch"
                className="relative grid grid-cols-2 gap-1 rounded-xl border border-slate-200/80 bg-slate-100/80 p-1 dark:border-white/[0.08] dark:bg-white/[0.03]"
              >
                <button
                  type="button"
                  aria-pressed="true"
                  className="relative z-10 flex h-7 items-center justify-center gap-1.5 rounded-lg text-[11px] font-bold text-emerald-700 dark:text-emerald-300"
                >
                  <motion.span
                    layoutId="portal-switch-thumb"
                    transition={{
                      type: "spring",
                      stiffness: 450,
                      damping: 35,
                      duration: reducedMotion ? 0 : undefined,
                    }}
                    className="absolute inset-0 -z-10 rounded-lg bg-emerald-500/15 ring-1 ring-emerald-500/30 dark:bg-[#0c2924]"
                  />
                  <Stethoscope className="h-3 w-3" />
                  Doctor
                </button>
                <button
                  type="button"
                  aria-pressed="false"
                  onClick={() => router.push("/dashboard")}
                  className="relative z-10 flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-lg text-[11px] font-semibold text-slate-600 transition-colors duration-150 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/70 dark:text-slate-400 dark:hover:text-purple-300"
                >
                  <UserRound className="h-3 w-3" />
                  Patient
                </button>
              </div>
            ) : (
              <Link
                href="/dashboard"
                title="Switch to Patient Mode"
                aria-label="Switch to Patient Mode"
                className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-slate-100/70 text-slate-600 transition-colors duration-150 hover:border-purple-400/50 hover:text-purple-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/70 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-400 dark:hover:text-purple-300"
              >
                <ArrowLeftRight className="h-4 w-4" />
              </Link>
            )}

            {/* Doctor Card + Popover */}
            <div ref={profilePopoverRef} className="relative">
              <AnimatePresence>
                {isProfileMenuOpen && (
                  <motion.div
                    role="menu"
                    aria-label="Doctor account options"
                    initial={reducedMotion ? false : { opacity: 0, scale: 0.94, y: 6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={reducedMotion ? undefined : { opacity: 0, scale: 0.96, y: 4 }}
                    transition={{ duration: 0.16, ease: "easeOut" }}
                    className={cn(
                      "absolute bottom-full z-50 mb-2 w-56 origin-bottom rounded-2xl border border-slate-200/90 bg-white/95 p-1.5 shadow-xl [backdrop-filter:blur(16px)] dark:border-white/10 dark:bg-[#0c1626]/95 dark:shadow-black/50",
                      isCollapsed ? "left-0" : "left-0 right-0 w-auto"
                    )}
                  >
                    <Link
                      href="/settings"
                      role="menuitem"
                      onClick={() => setIsProfileMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 dark:text-slate-200 dark:hover:bg-white/[0.07]"
                    >
                      <Settings className="h-3.5 w-3.5 text-slate-400" />
                      Account Settings
                    </Link>
                    <Link
                      href="/doctor/profile"
                      role="menuitem"
                      onClick={() => setIsProfileMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 dark:text-slate-200 dark:hover:bg-white/[0.07]"
                    >
                      <BadgeCheck className="h-3.5 w-3.5 text-emerald-500" />
                      BMDC &amp; Credentials
                    </Link>
                    <div className="my-1 h-px bg-slate-200/70 dark:bg-white/[0.07]" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        signOut();
                      }}
                      className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70 dark:text-rose-400 dark:hover:bg-rose-500/10"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign Out
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              <button
                type="button"
                onClick={() => setIsProfileMenuOpen((v) => !v)}
                aria-expanded={isProfileMenuOpen}
                aria-haspopup="menu"
                title={isCollapsed ? `${doctorName} — Account & BMDC` : undefined}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200/70 bg-slate-50/70 p-2 text-left transition-colors duration-150 hover:border-emerald-400/40 hover:bg-slate-100/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 dark:border-white/[0.06] dark:bg-white/[0.03] dark:hover:bg-white/[0.06]",
                  isCollapsed && "justify-center p-1.5"
                )}
              >
                <div className="relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-xs font-bold text-white ring-2 ring-emerald-400/60">
                  {currentAvatar ? (
                    <img
                      src={currentAvatar}
                      alt={doctorName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    initials || "DR"
                  )}
                  {isDoctor && (
                    <span className="absolute bottom-0 right-0 h-2 w-2 rounded-full bg-emerald-400 ring-1 ring-[#09121e]" />
                  )}
                </div>

                {!isCollapsed && (
                  <>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <span className="truncate text-xs font-bold leading-tight text-slate-900 dark:text-white">
                          {doctorName}
                        </span>
                        {isDoctor && (
                          <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-500" />
                        )}
                      </div>
                      <span className="mt-0.5 block truncate text-[10px] text-slate-500 dark:text-slate-400">
                        {doctorSpecialty}
                      </span>
                    </div>
                    <ChevronUp
                      className={cn(
                        "h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-150",
                        isProfileMenuOpen && "rotate-180"
                      )}
                    />
                  </>
                )}
              </button>
            </div>
          </div>
        </motion.aside>
      </div>
    </MotionConfig>
  );
}

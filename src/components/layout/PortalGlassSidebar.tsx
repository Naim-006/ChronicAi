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
  ArrowLeftRight,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Stethoscope,
  UserRound,
} from "lucide-react";
import { cn } from "@/lib/utils";

export interface PortalNavItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
}

export interface PortalPopoverItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  iconClassName?: string;
}

export interface PortalGlassSidebarProps {
  portalBadge: string;
  homeHref: string;
  activePortal: "doctor" | "patient";
  navGroups: PortalNavItem[][];
  moreGroup?: {
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    items: PortalNavItem[];
  };
  notificationsHref?: string;
  notificationsCount?: number;
  showPortalSwitch: boolean;
  doctorSwitchHref?: string;
  patientSwitchHref?: string;
  userName: string;
  userSubtitle: string;
  userInitials: string;
  avatarUrl: string | null;
  verified?: boolean;
  popoverItems: PortalPopoverItem[];
  onSignOut: () => void;
  layoutIdPrefix: string;
}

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

export function PortalGlassSidebar({
  portalBadge,
  homeHref,
  activePortal,
  navGroups,
  moreGroup,
  notificationsHref,
  notificationsCount = 0,
  showPortalSwitch,
  doctorSwitchHref = "/doctor/dashboard",
  patientSwitchHref = "/dashboard",
  userName,
  userSubtitle,
  userInitials,
  avatarUrl,
  verified = false,
  popoverItems,
  onSignOut,
  layoutIdPrefix,
}: PortalGlassSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const reducedMotion = useReducedMotion();

  const isMoreChildActive = Boolean(
    moreGroup?.items.some(
      (item) => pathname === item.href || pathname.startsWith(item.href + "/")
    )
  );

  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMoreOpen, setIsMoreOpen] = useState(isMoreChildActive);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [hoverPos, setHoverPos] = useState<{ id: string; x: number; y: number } | null>(
    null
  );
  const profilePopoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isMoreChildActive) setIsMoreOpen(true);
  }, [isMoreChildActive]);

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

  // Each item's place in the menu, for the entrance stagger (a counter changed during render breaks React's rules)
  const staggerOrder = new Map(
    [...navGroups.flat(), ...(moreGroup?.items ?? [])].map((navItem, index) => [navItem.href, index] as const)
  );

  const renderNavItem = (item: PortalNavItem) => {
    const staggerDelay = reducedMotion ? 0 : (staggerOrder.get(item.href) ?? 0) * 0.025;

    const isActive =
      pathname === item.href ||
      (item.href !== "/dashboard" &&
        item.href !== "/doctor/dashboard" &&
        pathname.startsWith(item.href));
    const Icon = item.icon;
    const isHovered = hoverPos?.id === item.href;

    return (
      <motion.div
        key={item.href}
        initial={reducedMotion ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, delay: staggerDelay }}
      >
        <Link
          href={item.href}
          title={isCollapsed ? item.name : undefined}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            setHoverPos({
              id: item.href,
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
          {isHovered && !isActive && !reducedMotion && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 -z-10 transition-opacity duration-150"
              style={{
                background: `radial-gradient(110px circle at ${hoverPos.x}px ${hoverPos.y}px, rgba(16, 185, 129, 0.14), transparent 70%)`,
              }}
            />
          )}

          {isActive && (
            <motion.span
              layoutId={`${layoutIdPrefix}-active`}
              transition={{
                type: "spring",
                stiffness: 420,
                damping: 34,
                duration: reducedMotion ? 0 : undefined,
              }}
              className="absolute inset-0 -z-10 rounded-xl border border-emerald-300/80 bg-emerald-100/80 shadow-xs dark:border-emerald-400/35 dark:bg-[#0c2924] dark:bg-gradient-to-r dark:from-emerald-500/20 dark:via-emerald-500/10 dark:to-transparent dark:shadow-[0_0_18px_rgba(16,185,129,0.18)]"
            >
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
              {item.name}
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
  };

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
              href={homeHref}
              className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70"
              title="ChronicAI Home"
            >
              <div className="relative flex h-9 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200/80 bg-white p-0.5 shadow-xs">
                <Image
                  src="/brand-logo.png"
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
                      {portalBadge}
                    </span>
                  </div>
                </motion.div>
              )}
            </Link>

            {!isCollapsed && (
              <div className="flex items-center gap-1">
                {notificationsHref && (
                  <Link
                    href={notificationsHref}
                    title="Notifications"
                    aria-label="Notifications"
                    className={cn(
                      "relative flex h-7 w-7 items-center justify-center rounded-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70",
                      pathname === notificationsHref
                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                        : "text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
                    )}
                  >
                    <Bell className="h-4 w-4" />
                    {notificationsCount > 0 && (
                      <span className="absolute -right-0.5 -top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-emerald-500 px-1 text-[8px] font-extrabold text-slate-950">
                        {notificationsCount}
                      </span>
                    )}
                  </Link>
                )}

                <button
                  type="button"
                  onClick={() => setIsCollapsed(true)}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 dark:hover:bg-white/10 dark:hover:text-white"
                  title="Collapse sidebar"
                  aria-label="Collapse sidebar"
                >
                  <PanelLeftClose className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {/* Scrollable Navigation Groups */}
          <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 space-y-3">
            {isCollapsed && (
              <div className="flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsCollapsed(false)}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors duration-150 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 dark:hover:bg-white/10 dark:hover:text-white"
                  title="Expand sidebar"
                  aria-label="Expand sidebar"
                >
                  <PanelLeftOpen className="h-4 w-4" />
                </button>
                {notificationsHref && (
                  <Link
                    href={notificationsHref}
                    title="Notifications"
                    aria-label="Notifications"
                    className="relative flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
                  >
                    <Bell className="h-4 w-4" />
                    {notificationsCount > 0 && (
                      <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-emerald-400" />
                    )}
                  </Link>
                )}
              </div>
            )}

            {navGroups.map((group, gIdx) => (
              <div key={gIdx} className="space-y-0.5">
                {group.map(renderNavItem)}
              </div>
            ))}

            {/* Collapsible "More" Group (Patient Sidebar) */}
            {moreGroup && (
              <div className="space-y-0.5">
                {!isCollapsed ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setIsMoreOpen((v) => !v)}
                      aria-expanded={isMoreOpen}
                      className={cn(
                        "flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70",
                        isMoreChildActive
                          ? "text-emerald-700 dark:text-emerald-300"
                          : "text-slate-500 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.05] dark:hover:text-white"
                      )}
                    >
                      <moreGroup.icon className="h-4 w-4 shrink-0" />
                      <span className="flex-1 text-left">{moreGroup.label}</span>
                      <ChevronDown
                        className={cn(
                          "h-3.5 w-3.5 text-slate-400 transition-transform duration-150",
                          isMoreOpen && "rotate-180"
                        )}
                      />
                    </button>

                    <AnimatePresence initial={false}>
                      {isMoreOpen && (
                        <motion.div
                          initial={reducedMotion ? false : { opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={reducedMotion ? undefined : { opacity: 0, height: 0 }}
                          transition={{ duration: 0.18, ease: "easeOut" }}
                          className="overflow-hidden pl-2 space-y-0.5"
                        >
                          {moreGroup.items.map(renderNavItem)}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </>
                ) : (
                  <div className="space-y-0.5">
                    {moreGroup.items.map(renderNavItem)}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Pinned Footer Block: Optional Portal Switch + Profile Card */}
          <div className="mt-auto shrink-0 border-t border-slate-200/60 dark:border-white/[0.06] p-3 space-y-2">
            {showPortalSwitch &&
              (!isCollapsed ? (
                <div
                  role="group"
                  aria-label="Portal Switch"
                  className="relative grid grid-cols-2 gap-1 rounded-xl border border-slate-200/80 bg-slate-100/80 p-1 dark:border-white/[0.08] dark:bg-white/[0.03]"
                >
                  <button
                    type="button"
                    aria-pressed={activePortal === "doctor"}
                    onClick={() => {
                      if (activePortal !== "doctor") router.push(doctorSwitchHref);
                    }}
                    className={cn(
                      "relative z-10 flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-lg text-[11px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70",
                      activePortal === "doctor"
                        ? "font-bold text-emerald-700 dark:text-emerald-300"
                        : "font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-emerald-300"
                    )}
                  >
                    {activePortal === "doctor" && (
                      <motion.span
                        layoutId={`${layoutIdPrefix}-portal-thumb`}
                        transition={{
                          type: "spring",
                          stiffness: 450,
                          damping: 35,
                          duration: reducedMotion ? 0 : undefined,
                        }}
                        className="absolute inset-0 -z-10 rounded-lg bg-emerald-500/15 ring-1 ring-emerald-500/30 dark:bg-[#0c2924]"
                      />
                    )}
                    <Stethoscope className="h-3 w-3" />
                    Doctor
                  </button>
                  <button
                    type="button"
                    aria-pressed={activePortal === "patient"}
                    onClick={() => {
                      if (activePortal !== "patient") router.push(patientSwitchHref);
                    }}
                    className={cn(
                      "relative z-10 flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-lg text-[11px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400/70",
                      activePortal === "patient"
                        ? "font-bold text-emerald-700 dark:text-emerald-300"
                        : "font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-purple-300"
                    )}
                  >
                    {activePortal === "patient" && (
                      <motion.span
                        layoutId={`${layoutIdPrefix}-portal-thumb`}
                        transition={{
                          type: "spring",
                          stiffness: 450,
                          damping: 35,
                          duration: reducedMotion ? 0 : undefined,
                        }}
                        className="absolute inset-0 -z-10 rounded-lg bg-emerald-500/15 ring-1 ring-emerald-500/30 dark:bg-[#0c2924]"
                      />
                    )}
                    <UserRound className="h-3 w-3" />
                    Patient
                  </button>
                </div>
              ) : (
                <Link
                  href={activePortal === "doctor" ? patientSwitchHref : doctorSwitchHref}
                  title={
                    activePortal === "doctor"
                      ? "Switch to Patient Mode"
                      : "Switch to Doctor Mode"
                  }
                  aria-label="Switch portal"
                  className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-slate-100/70 text-slate-600 transition-colors duration-150 hover:border-emerald-400/50 hover:text-emerald-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-400 dark:hover:text-emerald-300"
                >
                  <ArrowLeftRight className="h-4 w-4" />
                </Link>
              ))}

            {/* Profile Card + Popover */}
            <div ref={profilePopoverRef} className="relative">
              <AnimatePresence>
                {isProfileMenuOpen && (
                  <motion.div
                    role="menu"
                    aria-label="Account options"
                    initial={reducedMotion ? false : { opacity: 0, scale: 0.94, y: 6 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={reducedMotion ? undefined : { opacity: 0, scale: 0.96, y: 4 }}
                    transition={{ duration: 0.16, ease: "easeOut" }}
                    className={cn(
                      "absolute bottom-full z-50 mb-2 w-56 origin-bottom rounded-2xl border border-slate-200/90 bg-white/95 p-1.5 shadow-xl [backdrop-filter:blur(16px)] dark:border-white/10 dark:bg-[#0c1626]/95 dark:shadow-black/50",
                      isCollapsed ? "left-0" : "left-0 right-0 w-auto"
                    )}
                  >
                    {popoverItems.map((pItem) => (
                      <Link
                        key={pItem.href}
                        href={pItem.href}
                        role="menuitem"
                        onClick={() => setIsProfileMenuOpen(false)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 dark:text-slate-200 dark:hover:bg-white/[0.07]"
                      >
                        <pItem.icon
                          className={cn("h-3.5 w-3.5 text-slate-400", pItem.iconClassName)}
                        />
                        {pItem.name}
                      </Link>
                    ))}
                    <div className="my-1 h-px bg-slate-200/70 dark:bg-white/[0.07]" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        onSignOut();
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
                title={isCollapsed ? `${userName} — Account` : undefined}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200/70 bg-slate-50/70 p-2 text-left transition-colors duration-150 hover:border-emerald-400/40 hover:bg-slate-100/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 dark:border-white/[0.06] dark:bg-white/[0.03] dark:hover:bg-white/[0.06]",
                  isCollapsed && "justify-center p-1.5"
                )}
              >
                <div className="relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-xs font-bold text-white ring-2 ring-emerald-400/60">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={userName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    userInitials || "U"
                  )}
                  {verified && (
                    <span className="absolute bottom-0 right-0 h-2 w-2 rounded-full bg-emerald-400 ring-1 ring-[#09121e]" />
                  )}
                </div>

                {!isCollapsed && (
                  <>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <span className="truncate text-xs font-bold leading-tight text-slate-900 dark:text-white">
                          {userName}
                        </span>
                        {verified && (
                          <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-500" />
                        )}
                      </div>
                      <span className="mt-0.5 block truncate text-[10px] text-slate-500 dark:text-slate-400">
                        {userSubtitle}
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

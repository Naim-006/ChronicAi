"use client";

import React, { useState, useRef, useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  CheckCircle2,
  ChevronDown,
  LogIn,
  LogOut,
  Moon,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { PortalNotificationBell } from "@/components/shared/PortalNotificationBell";

function ThemeIconButton({ className }: { className?: string }) {
  const { resolvedTheme, toggleTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
      className={
        className ||
        "flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-600 transition-colors hover:bg-slate-100 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-300 dark:hover:bg-white/10"
      }
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-amber-400" />
      ) : (
        <Moon className="h-4 w-4" />
      )}
    </button>
  );
}

interface DoctorProfileDropdownProps {
  doctorName: string;
  doctorSpecialty: string;
  bmdcNo: string;
  initials: string;
  currentAvatar: string | null;
  isDoctor: boolean;
  isSignedIn: boolean;
  onSignOut: () => Promise<void>;
  showChevron?: boolean;
}

function DoctorProfileDropdown({
  doctorName,
  doctorSpecialty,
  bmdcNo,
  initials,
  currentAvatar,
  isDoctor,
  isSignedIn,
  onSignOut,
  showChevron = false,
}: DoctorProfileDropdownProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    }
    if (isMenuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isMenuOpen]);

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setIsMenuOpen((prev) => !prev)}
        className="flex items-center gap-1.5 rounded-full p-1 transition-all hover:bg-slate-100/80 dark:hover:bg-white/[0.08] cursor-pointer"
        aria-label="Doctor Menu"
        aria-expanded={isMenuOpen}
      >
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-xs font-bold text-white shadow-md shadow-emerald-500/20 ring-2 ring-emerald-400/20 overflow-hidden">
          {currentAvatar ? (
            <img src={currentAvatar} alt={doctorName} className="h-full w-full object-cover" />
          ) : (
            initials || "DR"
          )}
        </div>
        {showChevron && <ChevronDown className="h-3.5 w-3.5 text-slate-400" />}
      </button>

      {isMenuOpen && (
        <div className="absolute right-0 top-full mt-2 w-64 rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-white/95 dark:bg-[#0b1715]/95 backdrop-blur-xl p-2 shadow-xl z-50">
          <div className="p-3 border-b border-slate-100 dark:border-white/[0.06]">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-xs text-slate-900 dark:text-white truncate">
                {doctorName}
              </span>
              {isDoctor && <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-500" />}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {doctorSpecialty} · {bmdcNo}
            </p>
          </div>

          <div className="py-1">
            <Link
              href="/doctor/profile"
              onClick={() => setIsMenuOpen(false)}
              className="flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] rounded-xl transition-colors"
            >
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
              <span>Profile &amp; BMDC</span>
            </Link>
          </div>

          <div className="pt-1 border-t border-slate-100 dark:border-white/[0.06]">
            {isSignedIn ? (
              <button
                type="button"
                onClick={() => {
                  setIsMenuOpen(false);
                  onSignOut();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl transition-colors cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign Out</span>
              </button>
            ) : (
              <Link
                href="/login?redirectTo=%2Fdoctor%2Fdashboard"
                onClick={() => setIsMenuOpen(false)}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40 rounded-xl transition-colors"
              >
                <LogIn className="h-4 w-4" />
                <span>Sign In</span>
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function getDoctorPageMeta(pathname: string): { title: string; subtitle: string } {
  if (pathname.startsWith("/doctor/patients/")) {
    return {
      title: "Patient Clinical Brief",
      subtitle: "Consent-protected longitudinal patient summary",
    };
  }
  if (pathname === "/doctor/patients") {
    return {
      title: "Patient Access History",
      subtitle: "Authorized patient records & pre-visit briefs",
    };
  }
  if (pathname === "/doctor/profile") {
    return {
      title: "Profile & BMDC",
      subtitle: "Clinical identity, specialty & chamber settings",
    };
  }
  if (pathname === "/doctor/consultations") {
    return {
      title: "Consultations",
      subtitle: "Clinical notes & e-prescription workspace",
    };
  }
  if (pathname === "/doctor/follow-ups") {
    return {
      title: "Follow-ups",
      subtitle: "Scheduled patient review reminders",
    };
  }
  if (pathname === "/doctor/queue") {
    return {
      title: "Clinic Queue",
      subtitle: "Live patient check-in & token flow",
    };
  }
  return {
    title: "Doctor Portal",
    subtitle: "Consent-protected clinical workspace",
  };
}

const emptySubscribe = () => () => {};

function getTimeGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Good Morning";
  if (h < 18) return "Good Afternoon";
  return "Good Evening";
}

export function DoctorMobileTopBar() {
  const pathname = usePathname();
  const { user, profile, doctorProfile, isDoctor, signOut } = useAuth();
  const greeting = useSyncExternalStore(
    emptySubscribe,
    getTimeGreeting,
    () => "Welcome back"
  );

  const doctorName =
    doctorProfile?.full_name ||
    profile?.full_name ||
    user?.user_metadata?.full_name ||
    "Doctor";
  const doctorSpecialty = doctorProfile?.specialty || "Physician";
  const bmdcNo = doctorProfile?.bmdc_number || "Verified BMDC";

  const initials = doctorName
    .replace(/^Dr\.\s+/i, "")
    .split(" ")
    .map((n: string) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const currentAvatar =
    profile?.avatar_url || (user?.user_metadata?.avatar_url as string) || null;

  const isDashboard = pathname === "/doctor/dashboard" || pathname === "/doctor";
  const pageMeta = getDoctorPageMeta(pathname);
  const doctorGreetingName = /^dr\.?\s+/i.test(doctorName)
    ? doctorName
    : `Dr. ${doctorName}`;

  const profileDropdownProps: DoctorProfileDropdownProps = {
    doctorName,
    doctorSpecialty,
    bmdcNo,
    initials,
    currentAvatar,
    isDoctor,
    isSignedIn: Boolean(user),
    onSignOut: signOut,
  };

  return (
    <>
      {/* Mobile / tablet top bar */}
      <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-slate-200/80 dark:border-white/[0.08] bg-white/85 dark:bg-[#0b1715]/90 px-4 backdrop-blur-2xl lg:hidden">
        {/* Brand */}
        <Link href="/doctor/dashboard" className="flex items-center gap-2.5">
          <Image
            src="/brand-logo.png"
            alt="ChronicAI"
            width={32}
            height={32}
            className="h-8 w-8 shrink-0 object-contain mix-blend-multiply dark:mix-blend-normal"
            priority
          />
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">
                Chronic<span className="text-emerald-500">AI</span>
              </span>
              <span className="text-[9px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 bg-emerald-100/80 dark:bg-emerald-950/80 border border-emerald-300/60 dark:border-emerald-600/40 px-1 py-0.2 rounded">
                CLINICAL
              </span>
            </div>
          </div>
        </Link>

        {/* Theme Toggle, Notifications & Profile */}
        <div className="flex items-center gap-2">
          <ThemeIconButton />
          <PortalNotificationBell
            userId={user?.id}
            buttonClassName="h-9 w-9 rounded-xl"
          />
          <DoctorProfileDropdown {...profileDropdownProps} />
        </div>
      </header>

      {/* Desktop top bar */}
      <header className="sticky top-0 z-30 hidden h-[76px] w-full items-center justify-between border-b border-slate-200/80 dark:border-white/[0.06] bg-white/80 dark:bg-[#0b1715]/85 backdrop-blur-2xl px-8 lg:flex">
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white flex items-center gap-2 truncate">
            {isDashboard ? `${greeting}, ${doctorGreetingName}` : pageMeta.title}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            {isDashboard
              ? `${doctorSpecialty} · BMDC: ${bmdcNo}`
              : pageMeta.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-3.5 shrink-0">
          <ThemeIconButton className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-slate-200/80 bg-slate-100/80 text-slate-600 backdrop-blur-md transition-all hover:bg-slate-200/70 hover:text-slate-900 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-300 dark:hover:bg-white/[0.1] dark:hover:text-white" />

          <PortalNotificationBell
            userId={user?.id}
            popoverAlign="right"
            popoverPosition="bottom"
          />

          <DoctorProfileDropdown {...profileDropdownProps} showChevron />
        </div>
      </header>
    </>
  );
}

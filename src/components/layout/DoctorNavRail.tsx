"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  BadgeCheck,
  CheckCircle2,
  FolderHeart,
  Home,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";

interface DoctorNavItem {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const doctorNavSections: { title: string; items: DoctorNavItem[] }[] = [
  {
    title: "Doctor Portal",
    items: [
      { name: "Scan & View", href: "/doctor/dashboard", icon: Home },
      { name: "History", href: "/doctor/patients", icon: FolderHeart },
    ],
  },
  {
    title: "Account",
    items: [
      { name: "Profile & BMDC", href: "/doctor/profile", icon: BadgeCheck },
    ],
  },
];

export function DoctorNavRail() {
  const pathname = usePathname();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const { user, profile, doctorProfile, isDoctor } = useAuth();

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

  return (
    <aside
      className={cn(
        "hidden lg:flex lg:sticky lg:top-0 lg:h-screen lg:self-start shrink-0 flex-col print:hidden border-r border-slate-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-[#0b1715]/85 backdrop-blur-2xl select-none transition-all duration-300 z-20",
        isCollapsed ? "w-[72px]" : "w-[270px]"
      )}
    >
      {/* Brand Header */}
      <div className="flex h-[76px] items-center px-5 border-b border-slate-200/60 dark:border-white/[0.06]">
        <Link
          href="/doctor/dashboard"
          className="flex items-center gap-3 group"
          title="ChronicAI Doctor Dashboard"
        >
          <Image
            src="/brand-logo.png"
            alt="ChronicAI Logo"
            width={40}
            height={40}
            className="h-9 w-9 shrink-0 object-contain transition-transform group-hover:scale-105 mix-blend-multiply dark:mix-blend-normal"
            priority
          />
          {!isCollapsed && (
            <div>
              <span className="block text-[15px] font-extrabold tracking-tight text-slate-900 dark:text-white leading-none">
                Chronic<span className="text-emerald-500 dark:text-emerald-400">AI</span>
              </span>
              <span className="mt-1 block text-[9px] font-bold uppercase tracking-[0.2em] text-emerald-600 dark:text-emerald-400/90">
                CLINICAL
              </span>
            </div>
          )}
        </Link>
      </div>

      {/* Nav List */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-4">
        {doctorNavSections.map((section) => (
          <div key={section.title}>
            <div
              className={cn(
                "flex items-center mb-1.5",
                isCollapsed ? "justify-center" : "justify-between px-3"
              )}
            >
              {!isCollapsed && (
                <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                  {section.title}
                </span>
              )}
              {section.title === "Doctor Portal" && (
                <button
                  type="button"
                  onClick={() => setIsCollapsed(!isCollapsed)}
                  className="flex h-6 w-6 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white transition-colors cursor-pointer"
                  title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                  aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
                >
                  {isCollapsed ? (
                    <PanelLeftOpen className="h-3.5 w-3.5" />
                  ) : (
                    <PanelLeftClose className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
            </div>

            <div className="space-y-1">
              {section.items.map((item) => {
                const isActive =
                  pathname === item.href ||
                  (item.href !== "/doctor/dashboard" && pathname.startsWith(item.href));
                const Icon = item.icon;

                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-semibold transition-all group",
                      isActive
                        ? "bg-emerald-50 text-emerald-800 border border-emerald-200/90 shadow-xs dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30 dark:shadow-[0_0_14px_rgba(16,185,129,0.18)]"
                        : "bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.08] dark:hover:text-white border border-transparent",
                      isCollapsed && "justify-center px-2"
                    )}
                    title={isCollapsed ? item.name : undefined}
                  >
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0 transition-colors",
                        isActive
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-slate-400 group-hover:text-slate-700 dark:group-hover:text-white"
                      )}
                    />
                    {!isCollapsed && <span className="truncate flex-1">{item.name}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Footer Profile */}
      <div className="border-t border-slate-200/60 dark:border-white/[0.06] p-3">
        <Link
          href="/doctor/profile"
          className={cn(
            "flex items-center gap-2.5 rounded-xl p-2 transition-all hover:bg-slate-100 dark:hover:bg-white/[0.06]",
            isCollapsed && "justify-center"
          )}
          title={isCollapsed ? `${doctorName} — Profile & BMDC` : undefined}
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-xs font-bold text-white shadow-sm overflow-hidden">
            {currentAvatar ? (
              <img src={currentAvatar} alt={doctorName} className="h-full w-full object-cover" />
            ) : (
              initials || "DR"
            )}
          </div>
          {!isCollapsed && (
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1">
                <span className="block truncate text-xs font-semibold text-slate-900 dark:text-white leading-tight">
                  {doctorName}
                </span>
                {isDoctor && <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-500" />}
              </div>
              <span className="block truncate text-[10px] text-slate-500 dark:text-slate-400">
                {doctorSpecialty}
              </span>
            </div>
          )}
        </Link>
      </div>
    </aside>
  );
}

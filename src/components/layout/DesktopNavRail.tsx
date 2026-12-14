"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/context/LanguageContext";
import { useAuth } from "@/context/AuthContext";
import {
  PATIENT_NAV_SECTIONS,
  PATIENT_SETTINGS_ITEM,
  isPatientNavItemActive,
} from "@/config/patient-nav";

export function DesktopNavRail() {
  const pathname = usePathname();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const { t } = useLanguage();
  const { user, profile } = useAuth();

  const displayName =
    profile?.full_name ||
    user?.user_metadata?.full_name ||
    user?.email?.split("@")[0] ||
    "Patient";

  const initials = displayName
    .split(" ")
    .map((n: string) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const currentAvatar =
    profile?.avatar_url ||
    (profile?.preferences as Record<string, string> | undefined)?.avatar_url ||
    (user?.user_metadata?.avatar_url as string) ||
    (user?.user_metadata?.picture as string) ||
    null;

  const isSettingsActive = isPatientNavItemActive(pathname, PATIENT_SETTINGS_ITEM);

  return (
    <aside
      aria-label="Patient navigation"
      className={cn(
        "hidden lg:flex shrink-0 flex-col border-r border-slate-200/80 dark:border-white/[0.08] bg-white/95 dark:bg-[#070d18]/90 backdrop-blur-xl select-none transition-all duration-300 z-20",
        isCollapsed ? "w-[72px]" : "w-[264px]"
      )}
    >
      {/* Brand Header */}
      <div className="flex h-[72px] items-center px-5 border-b border-slate-200/70 dark:border-white/[0.06]">
        <Link href="/dashboard" className="flex items-center gap-3 group focus-visible:outline-none">
          <div className="relative flex h-10 w-12 shrink-0 items-center justify-center rounded-xl overflow-hidden shadow-xs bg-white border border-slate-200/80 p-0.5 transition-transform group-hover:scale-105">
            <Image
              src="/logo.png"
              alt="ChronicAI Logo"
              width={46}
              height={30}
              className="object-contain w-full h-full scale-110"
              priority
            />
          </div>
          {!isCollapsed && (
            <div>
              <span className="block text-[15px] font-extrabold tracking-tight text-slate-900 dark:text-white leading-none">
                Chronic<span className="text-emerald-600 dark:text-emerald-400">AI</span>
              </span>
              <span className="mt-1 block text-[9px] font-bold uppercase tracking-[0.2em] text-emerald-600 dark:text-emerald-400/90">
                LIFELONG CARE
              </span>
            </div>
          )}
        </Link>
      </div>

      {/* Nav List */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {PATIENT_NAV_SECTIONS.map((section, idx) => (
          <div key={section.title}>
            <div className="flex items-center justify-between mb-1.5 px-3">
              {!isCollapsed && (
                <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500">
                  {section.title}
                </span>
              )}
              {idx === 0 && (
                <button
                  type="button"
                  onClick={() => setIsCollapsed(!isCollapsed)}
                  className="flex h-6 w-6 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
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
                const isActive = isPatientNavItemActive(pathname, item);
                const Icon = item.icon;
                const label = item.translationKey ? t(item.translationKey, item.name) : item.name;

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-3 py-2 text-xs font-semibold transition-colors group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
                      isActive
                        ? "bg-emerald-50 text-emerald-800 border border-emerald-200/90 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30"
                        : "bg-transparent text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white border border-transparent",
                      isCollapsed && "justify-center px-2"
                    )}
                    title={isCollapsed ? label : undefined}
                  >
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0 transition-colors",
                        isActive
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-slate-400 group-hover:text-slate-700 dark:group-hover:text-white"
                      )}
                    />
                    {!isCollapsed && <span className="truncate flex-1">{label}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer Profile & Settings */}
      <div className="border-t border-slate-200/70 dark:border-white/[0.06] p-3">
        <div
          className={cn(
            "flex items-center gap-1.5",
            isCollapsed && "flex-col gap-2"
          )}
        >
          <Link
            href="/profile"
            className={cn(
              "flex flex-1 min-w-0 items-center gap-2.5 rounded-xl p-2 transition-colors hover:bg-slate-100 dark:hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
              isCollapsed && "justify-center flex-none"
            )}
            title={isCollapsed ? displayName : undefined}
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white shadow-xs overflow-hidden">
              {currentAvatar ? (
                <img src={currentAvatar} alt={displayName} className="h-full w-full object-cover" />
              ) : (
                initials || "P"
              )}
            </div>
            {!isCollapsed && (
              <div className="flex-1 min-w-0">
                <span className="block truncate text-xs font-semibold text-slate-900 dark:text-white leading-tight">
                  {displayName}
                </span>
                <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                  Health ID &amp; Access
                </span>
              </div>
            )}
          </Link>

          <Link
            href={PATIENT_SETTINGS_ITEM.href}
            aria-label={t("nav.settings", "Settings")}
            title={t("nav.settings", "Settings")}
            aria-current={isSettingsActive ? "page" : undefined}
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500",
              isSettingsActive
                ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                : "border-transparent text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
            )}
          >
            <Settings className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </aside>
  );
}

"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { ChevronRight, Settings, Shield, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/context/LanguageContext";
import { useAuth } from "@/context/AuthContext";
import {
  PATIENT_NAV_SECTIONS,
  PATIENT_SETTINGS_ITEM,
  isPatientNavItemActive,
} from "@/config/patient-nav";

interface MobileNavDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export function MobileNavDrawer({ isOpen, onClose }: MobileNavDrawerProps) {
  const pathname = usePathname();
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

  if (!isOpen) return null;

  const isSettingsActive = isPatientNavItemActive(pathname, PATIENT_SETTINGS_ITEM);

  return (
    <div
      className="fixed inset-0 z-50 flex lg:hidden animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-label="Patient navigation menu"
    >
      {/* Dimmed backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      {/* Left Sidebar Drawer */}
      <div className="relative z-10 h-full w-[285px] max-w-[85vw] flex flex-col bg-white/95 dark:bg-[#070d18]/95 backdrop-blur-xl border-r border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden animate-in slide-in-from-left duration-250">
        {/* Header */}
        <div className="h-16 flex items-center justify-between px-4 border-b border-slate-200/70 dark:border-white/10">
          <Link
            href="/dashboard"
            onClick={onClose}
            className="flex items-center gap-2.5"
          >
            <div className="relative flex h-9 w-11 shrink-0 items-center justify-center rounded-xl overflow-hidden shadow-xs bg-white border border-slate-200/80 p-0.5">
              <Image
                src="/logo.png"
                alt="ChronicAI Logo"
                width={42}
                height={28}
                className="object-contain w-full h-full scale-110"
              />
            </div>
            <div>
              <span className="block text-sm font-extrabold tracking-tight text-slate-900 dark:text-white leading-none">
                Chronic<span className="text-emerald-600 dark:text-emerald-400">AI</span>
              </span>
              <span className="mt-0.5 block text-[9px] font-bold uppercase tracking-[0.18em] text-emerald-600 dark:text-emerald-400">
                LIFELONG CARE
              </span>
            </div>
          </Link>

          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Close menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Groups */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {PATIENT_NAV_SECTIONS.map((section) => (
            <div key={section.title}>
              <span className="block px-3 mb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500">
                {section.title}
              </span>
              <div className="space-y-1">
                {section.items.map((item) => {
                  const isActive = isPatientNavItemActive(pathname, item);
                  const Icon = item.icon;
                  const label = item.translationKey ? t(item.translationKey, item.name) : item.name;

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={onClose}
                      aria-current={isActive ? "page" : undefined}
                      className={cn(
                        "flex items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold transition-colors",
                        isActive
                          ? "bg-emerald-50 text-emerald-800 border border-emerald-200/90 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30"
                          : "text-slate-700 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/[0.06] dark:hover:text-white border border-transparent"
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Icon
                          className={cn(
                            "h-4 w-4 shrink-0",
                            isActive
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-slate-400"
                          )}
                        />
                        <span className="truncate">{label}</span>
                      </div>
                      <ChevronRight
                        className={cn(
                          "h-3.5 w-3.5 shrink-0 transition-transform",
                          isActive ? "text-emerald-500" : "text-slate-300 dark:text-slate-600"
                        )}
                      />
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Footer User Profile + Settings */}
        <div className="border-t border-slate-200/70 dark:border-white/10 p-3 space-y-2">
          <div className="flex items-center gap-1.5">
            <Link
              href="/profile"
              onClick={onClose}
              className="flex flex-1 min-w-0 items-center gap-2.5 rounded-xl p-2 transition-colors hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white shadow-xs overflow-hidden">
                {currentAvatar ? (
                  <img src={currentAvatar} alt={displayName} className="h-full w-full object-cover" />
                ) : (
                  initials || "P"
                )}
              </div>
              <div className="flex-1 min-w-0">
                <span className="block truncate text-xs font-bold text-slate-900 dark:text-white leading-tight">
                  {displayName}
                </span>
                <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                  Health ID &amp; Access
                </span>
              </div>
            </Link>

            <Link
              href={PATIENT_SETTINGS_ITEM.href}
              onClick={onClose}
              aria-label={t("nav.settings", "Settings")}
              title={t("nav.settings", "Settings")}
              aria-current={isSettingsActive ? "page" : undefined}
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors",
                isSettingsActive
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                  : "border-slate-200/70 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-white/10 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
              )}
            >
              <Settings className="h-4 w-4" />
            </Link>
          </div>

          <div className="flex items-center justify-center gap-1.5 text-[10px] font-medium text-slate-400 dark:text-slate-500">
            <Shield className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
            <span>End-to-end encrypted health vault</span>
          </div>
        </div>
      </div>
    </div>
  );
}

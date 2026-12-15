"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  HeartPulse,
  Pill,
  ShieldCheck,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ClinicalNotification } from "@/types/medical";
import {
  dismissNotification,
  getClinicalNotifications,
  markAllNotificationsRead,
  setNotificationRead,
} from "@/lib/supabase/services/notifications";
import { useRealtimeTable } from "@/hooks/useRealtime";
import { useToast } from "@/components/shared/Toast";

interface PortalNotificationBellProps {
  userId?: string | null;
  allHref?: string;
  buttonClassName?: string;
  popoverAlign?: "right" | "left";
  popoverPosition?: "bottom" | "top";
  label?: string;
}

export function PortalNotificationBell({
  userId,
  allHref,
  buttonClassName,
  popoverAlign = "right",
  popoverPosition = "bottom",
  label,
}: PortalNotificationBellProps) {
  const { addToast } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [items, setItems] = useState<ClinicalNotification[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);

  const loadNotifications = useCallback(async () => {
    if (!userId) {
      setItems([]);
      return;
    }
    try {
      const data = await getClinicalNotifications(userId);
      setItems(data || []);
    } catch {
      // ignore transient network errors
    }
  }, [userId]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useRealtimeTable({
    table: "clinical_notifications",
    filter: userId ? `user_id=eq.${userId}` : undefined,
    enabled: Boolean(userId),
    onInsert: (newRow) => {
      loadNotifications();
      if (newRow && !newRow.is_dismissed) {
        addToast({
          variant:
            newRow.severity === "critical"
              ? "error"
              : newRow.severity === "warning"
              ? "warning"
              : "info",
          title: newRow.title || "New Notification",
          description: newRow.message || undefined,
        });
      }
    },
    onChange: () => {
      loadNotifications();
    },
  });

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleOutside);
    }
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [isOpen]);

  const unreadCount = items.filter((n) => !n.is_read).length;

  const handleMarkAllRead = async () => {
    if (!userId) return;
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await markAllNotificationsRead(userId);
  };

  const handleToggleRead = async (n: ClinicalNotification) => {
    const nextRead = !n.is_read;
    setItems((prev) =>
      prev.map((item) => (item.id === n.id ? { ...item, is_read: nextRead } : item))
    );
    await setNotificationRead(n.id, nextRead);
  };

  const handleDismiss = async (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    await dismissNotification(id);
  };

  const getSeverityBadge = (severity: ClinicalNotification["severity"]) => {
    if (severity === "critical") {
      return {
        label: "RED ALERT",
        cls: "bg-rose-500/15 text-rose-700 border-rose-500/30 dark:bg-rose-500/20 dark:text-rose-300",
        Icon: AlertTriangle,
      };
    }
    if (severity === "warning") {
      return {
        label: "HIGH ALERT",
        cls: "bg-amber-500/15 text-amber-700 border-amber-500/30 dark:bg-amber-500/20 dark:text-amber-300",
        Icon: ShieldCheck,
      };
    }
    return {
      label: "REMINDER",
      cls: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-300",
      Icon: HeartPulse,
    };
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-label="Notifications"
        aria-expanded={isOpen}
        className={cn(
          "relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-slate-200/80 bg-slate-100/80 text-slate-600 backdrop-blur-md transition-all hover:bg-slate-200/70 hover:text-slate-900 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-300 dark:hover:bg-white/[0.1] dark:hover:text-white",
          label && "w-auto rounded-xl px-3 gap-2",
          buttonClassName
        )}
      >
        <Bell className="h-4 w-4 shrink-0" />
        {label && <span className="text-xs font-semibold">{label}</span>}
        {unreadCount > 0 && (
          <span
            className={cn(
              "flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-extrabold text-white ring-2 ring-white dark:ring-[#0b1715]",
              label ? "ml-auto" : "absolute -top-1 -right-1"
            )}
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          className={cn(
            "z-50 rounded-2xl border border-slate-200/90 bg-white/95 p-3 shadow-2xl backdrop-blur-2xl dark:border-white/10 dark:bg-[#0b1715]/95 dark:shadow-black/60",
            popoverPosition === "top"
              ? "fixed inset-x-3 bottom-20 mx-auto max-w-md sm:absolute sm:inset-x-auto sm:bottom-full sm:mb-2 sm:w-96"
              : "fixed inset-x-3 top-[68px] mx-auto max-w-md sm:absolute sm:inset-x-auto sm:top-full sm:mt-2 sm:w-96",
            popoverAlign === "left" ? "sm:left-0" : "sm:right-0"
          )}
        >
          <div className="flex items-center justify-between border-b border-slate-200/70 pb-2.5 dark:border-white/10">
            <div className="flex items-center gap-2">
              <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                Notifications
              </span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-300">
                  {unreadCount} new
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          <div className="mt-2 max-h-80 space-y-1.5 overflow-y-auto pr-0.5">
            {items.length === 0 ? (
              <div className="py-8 text-center">
                <Bell className="mx-auto h-6 w-6 text-slate-300 dark:text-white/20" />
                <p className="mt-2 text-xs font-medium text-slate-500 dark:text-white/50">
                  You&apos;re all caught up.
                </p>
              </div>
            ) : (
              items.slice(0, 8).map((n) => {
                const sev = getSeverityBadge(n.severity);
                const SevIcon = n.type === "medication_reminder" ? Pill : sev.Icon;
                return (
                  <div
                    key={n.id}
                    className={cn(
                      "rounded-xl border p-2.5 text-left transition-colors",
                      n.is_read
                        ? "border-slate-200/60 bg-slate-50/50 opacity-75 dark:border-white/5 dark:bg-white/[0.02]"
                        : "border-emerald-200/80 bg-emerald-50/40 dark:border-emerald-500/25 dark:bg-emerald-950/20"
                    )}
                  >
                    <div className="flex items-start gap-2">
                      <SevIcon
                        className={cn(
                          "mt-0.5 h-3.5 w-3.5 shrink-0",
                          n.severity === "critical"
                            ? "text-rose-500"
                            : n.severity === "warning"
                            ? "text-amber-500"
                            : "text-emerald-500"
                        )}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span
                            className={cn(
                              "rounded-full border px-1.5 py-0.2 text-[9px] font-extrabold uppercase tracking-wider",
                              sev.cls
                            )}
                          >
                            {sev.label}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleToggleRead(n)}
                              title={n.is_read ? "Mark unread" : "Mark read"}
                              className="cursor-pointer rounded p-0.5 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400"
                            >
                              <Check className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDismiss(n.id)}
                              title="Dismiss"
                              className="cursor-pointer rounded p-0.5 text-slate-400 hover:text-rose-600"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                        <p className="mt-1 text-xs font-bold text-slate-900 dark:text-white leading-snug">
                          {n.title}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-600 dark:text-white/65 line-clamp-2">
                          {n.message}
                        </p>
                        {n.link_href && (
                          <Link
                            href={n.link_href}
                            onClick={() => setIsOpen(false)}
                            className="mt-1.5 inline-block text-[11px] font-bold text-emerald-600 hover:underline dark:text-emerald-400"
                          >
                            {n.link_label || "Open"} →
                          </Link>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {allHref && (
            <div className="mt-2 border-t border-slate-200/70 pt-2 text-center dark:border-white/10">
              <Link
                href={allHref}
                onClick={() => setIsOpen(false)}
                className="text-xs font-bold text-emerald-600 hover:underline dark:text-emerald-400"
              >
                View all notifications →
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

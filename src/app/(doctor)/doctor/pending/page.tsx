"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Clock,
  ShieldAlert,
  RefreshCw,
  LogOut,
  CheckCircle2,
  XCircle,
  Loader2,
  Send,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";

type StatusKey = "pending" | "verified" | "rejected" | "suspended";

const STATUS_UI: Record<
  StatusKey,
  {
    title: string;
    badge: string;
    description: string;
    iconWrap: string;
    icon: React.ComponentType<{ className?: string }>;
    badgeClass: string;
  }
> = {
  pending: {
    title: "BMDC Verification in Progress",
    badge: "Pending Verification",
    description:
      "Your clinical registration has been submitted and is awaiting credential verification by our medical review team.",
    iconWrap: "bg-amber-100 dark:bg-amber-950/80 text-amber-600 dark:text-amber-400",
    icon: Clock,
    badgeClass:
      "text-amber-600 bg-amber-100/80 dark:bg-amber-950/80 dark:text-amber-300",
  },
  verified: {
    title: "Verification Approved",
    badge: "Verified",
    description: "Your account is approved. You can now open the doctor portal.",
    iconWrap:
      "bg-emerald-100 dark:bg-emerald-950/80 text-emerald-600 dark:text-emerald-400",
    icon: CheckCircle2,
    badgeClass:
      "text-emerald-700 bg-emerald-100/80 dark:bg-emerald-950/80 dark:text-emerald-300",
  },
  rejected: {
    title: "Application Not Approved",
    badge: "Rejected",
    description:
      "Our review team could not approve this application. Review the reason below, correct your details and resubmit for another review.",
    iconWrap: "bg-rose-100 dark:bg-rose-950/80 text-rose-600 dark:text-rose-400",
    icon: XCircle,
    badgeClass: "text-rose-700 bg-rose-100/80 dark:bg-rose-950/80 dark:text-rose-300",
  },
  suspended: {
    title: "Account Suspended",
    badge: "Suspended",
    description:
      "Access to the doctor portal has been suspended. Please contact ChronicAI support if you believe this is a mistake.",
    iconWrap: "bg-rose-100 dark:bg-rose-950/80 text-rose-600 dark:text-rose-400",
    icon: ShieldAlert,
    badgeClass: "text-rose-700 bg-rose-100/80 dark:bg-rose-950/80 dark:text-rose-300",
  },
};

export default function DoctorPendingPage() {
  const router = useRouter();
  const { isDoctor, doctorProfile, refreshDoctorProfile, signOut } = useAuth();
  const [checking, setChecking] = useState(false);
  const [resubmitting, setResubmitting] = useState(false);
  const [resubmitError, setResubmitError] = useState<string | null>(null);

  // If now verified, proceed directly to dashboard
  if (isDoctor) {
    router.push("/doctor/dashboard");
    return null;
  }

  const statusKey: StatusKey =
    doctorProfile?.verification_status === "rejected"
      ? "rejected"
      : doctorProfile?.verification_status === "suspended"
      ? "suspended"
      : doctorProfile?.verification_status === "verified"
      ? "verified"
      : "pending";

  const ui = STATUS_UI[statusKey];
  const StatusIcon = ui.icon;

  const handleRefresh = async () => {
    try {
      setChecking(true);
      await refreshDoctorProfile();
    } finally {
      setChecking(false);
    }
  };

  const handleResubmit = async () => {
    setResubmitError(null);
    try {
      setResubmitting(true);
      const res = await fetch("/api/doctor/profile/resubmit", { method: "POST" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Could not resubmit your application.");
      }
      await refreshDoctorProfile();
    } catch (err: any) {
      setResubmitError(err?.message || "Could not resubmit your application.");
    } finally {
      setResubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg py-12 sm:py-20 text-center space-y-6">
      <div className="rounded-3xl border border-slate-200/80 dark:border-white/[0.08] bg-white/90 dark:bg-card/90 p-8 sm:p-10 backdrop-blur-xl shadow-xl space-y-5">
        <div
          className={`mx-auto flex h-16 w-16 items-center justify-center rounded-2xl ${ui.iconWrap}`}
        >
          <StatusIcon className={`h-8 w-8 ${statusKey === "pending" ? "animate-pulse" : ""}`} />
        </div>

        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {ui.title}
          </h1>
          <p className="mt-2 text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            {ui.description}
          </p>
        </div>

        {doctorProfile && (
          <div className="p-4 rounded-2xl bg-slate-50/80 dark:bg-white/[0.03] border border-slate-200/60 dark:border-white/[0.06] text-left text-xs space-y-2">
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">Applicant:</span>
              <span className="font-bold text-slate-900 dark:text-white text-right">
                {doctorProfile.full_name}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">BMDC Registration:</span>
              <span className="font-mono font-bold text-slate-900 dark:text-white">
                {doctorProfile.bmdc_number}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">Specialty:</span>
              <span className="font-semibold text-slate-900 dark:text-white text-right">
                {doctorProfile.specialty}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">Current Status:</span>
              <span
                className={`font-bold uppercase tracking-wide text-[10px] px-2 py-0.5 rounded ${ui.badgeClass}`}
              >
                {ui.badge}
              </span>
            </div>
            {statusKey === "rejected" && doctorProfile.rejection_reason && (
              <div className="mt-1 rounded-xl border border-rose-200/70 bg-rose-50/70 px-3 py-2 text-[11px] text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
                <span className="font-bold">Reviewer note: </span>
                {doctorProfile.rejection_reason}
              </div>
            )}
          </div>
        )}

        {resubmitError && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
            {resubmitError}
          </p>
        )}

        <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
          <Button
            onClick={handleRefresh}
            disabled={checking}
            className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold"
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${checking ? "animate-spin" : ""}`} />
            Check Verification Status
          </Button>

          {statusKey === "rejected" && (
            <Button
              onClick={handleResubmit}
              disabled={resubmitting}
              variant="outline"
              className="w-full sm:w-auto rounded-xl text-xs font-bold"
            >
              {resubmitting ? (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5 mr-1.5" />
              )}
              Resubmit for review
            </Button>
          )}

          <Button
            variant="outline"
            onClick={signOut}
            className="w-full sm:w-auto rounded-xl text-xs"
          >
            <LogOut className="h-3.5 w-3.5 mr-1.5" />
            Sign out
          </Button>
        </div>
      </div>
    </div>
  );
}

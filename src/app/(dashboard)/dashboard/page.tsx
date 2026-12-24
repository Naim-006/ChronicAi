"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Activity,
  Calendar,
  Clock,
  Pill,
  ChevronRight,
  AlertCircle,
  Check,
  TrendingDown,
  TrendingUp,
  UploadCloud,
  CheckCircle2,
  Stethoscope,
  Heart,
  X,
  Zap,
  ArrowRight,
  Droplets,
  Bell,
  Moon,
  Sun,
  ShieldCheck,
  HelpCircle,
  QrCode,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { Medication, Appointment, MedicalDocument, HealthMetric } from "@/types/medical";
import {
  getMedications,
  getMedicationLogs,
  logMedicationAdherence,
  untakeMedicationAdherence,
} from "@/lib/supabase/services/medications";
import { getAppointments } from "@/lib/supabase/services/appointments";
import { getDocuments } from "@/lib/supabase/services/documents";
import { getHealthMetrics, logHealthMetric } from "@/lib/supabase/services/metrics";
import { createClinicalNotification } from "@/lib/supabase/services/notifications";
import { formatDate, formatTime, cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { useRealtimeTables } from "@/hooks/useRealtime";

type TimeRange = "7D" | "30D" | "3M" | "1Y";

function ProgressRing({
  percent,
  size = 72,
  stroke = 7,
}: {
  percent: number;
  size?: number;
  stroke?: number;
}) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percent / 100) * circumference;

  return (
    <svg width={size} height={size} className="progress-ring shrink-0">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="#e2e8f0"
        strokeWidth={stroke}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="url(#ringGrad)"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
      />
      <defs>
        <linearGradient id="ringGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#10b981" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export default function DashboardPage() {
  const { profile, effectiveUserId } = useAuth();
  const { resolvedTheme, toggleTheme } = useTheme();

  const [timeRange, setTimeRange] = useState<TimeRange>("7D");
  const [medications, setMedications] = useState<Medication[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [documents, setDocuments] = useState<MedicalDocument[]>([]);
  const [metrics, setMetrics] = useState<HealthMetric[]>([]);
  const [loggedMeds, setLoggedMeds] = useState<Record<string, boolean>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [showVitalsModal, setShowVitalsModal] = useState(false);
  const [vitals, setVitals] = useState<{
    glucose: number | null;
    systolic: number | null;
    diastolic: number | null;
    heartRate: number | null;
  }>({
    glucose: null,
    systolic: null,
    diastolic: null,
    heartRate: null,
  });
  const [glucoseInput, setGlucoseInput] = useState("");
  const [sysInput, setSysInput] = useState("");
  const [diaInput, setDiaInput] = useState("");
  const [hrInput, setHrInput] = useState("");
  const [glucoseType, setGlucoseType] = useState<"fasting" | "postprandial">("fasting");
  const [logAlert, setLogAlert] = useState<string | null>(null);

  const { todayUtc, todayLocal } = React.useMemo(() => {
    const d = new Date();
    const utc = d.toISOString().split("T")[0];
    const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return { todayUtc: utc, todayLocal: local };
  }, []);

  // Instant mount hydration from cache before network responds
  useEffect(() => {
    if (typeof window !== "undefined" && effectiveUserId) {
      try {
        const cacheKey = `chronicai_med_taken_${effectiveUserId}_${todayLocal}`;
        const cached = localStorage.getItem(cacheKey);
        if (cached) {
          setLoggedMeds(JSON.parse(cached));
        }
      } catch {}
    }
  }, [effectiveUserId, todayLocal]);

  const fetchDashboardData = React.useCallback(async () => {
    if (!effectiveUserId) {
      setMedications([]);
      setAppointments([]);
      setDocuments([]);
      setMetrics([]);
      setIsLoading(false);
      return;
    }
    try {
      const [meds, apts, docs, mets, logs] = await Promise.all([
        getMedications(effectiveUserId),
        getAppointments(effectiveUserId),
        getDocuments(effectiveUserId),
        getHealthMetrics(effectiveUserId),
        getMedicationLogs(effectiveUserId, 14),
      ]);
      setMedications(meds || []);
      setAppointments(apts || []);
      setDocuments(docs || []);
      setMetrics(mets || []);

      // Filter and evaluate today's medication logs
      const nowMs = Date.now();
      const todayLogs = (logs || []).filter((l) => {
        const timeMs = new Date(l.recorded_time || l.scheduled_time || l.created_at || "").getTime();
        const isWithin24h = !isNaN(timeMs) && nowMs - timeMs < 24 * 60 * 60 * 1000 && timeMs <= nowMs + 60 * 60 * 1000;
        const matchesDate =
          l.scheduled_time?.startsWith(todayUtc) ||
          l.scheduled_time?.startsWith(todayLocal) ||
          l.recorded_time?.startsWith(todayUtc) ||
          l.recorded_time?.startsWith(todayLocal) ||
          l.created_at?.startsWith(todayUtc) ||
          l.created_at?.startsWith(todayLocal);
        return isWithin24h || matchesDate;
      });

      const initialMap: Record<string, boolean> = {};
      (meds || []).forEach((m) => {
        initialMap[m.id] = false;
      });
      const sortedTodayLogs = [...todayLogs].sort((a, b) => {
        const timeA = new Date(a.recorded_time || a.created_at || 0).getTime();
        const timeB = new Date(b.recorded_time || b.created_at || 0).getTime();
        return timeA - timeB;
      });
      sortedTodayLogs.forEach((l) => {
        initialMap[l.medication_id] = l.status === "taken";
      });

      try {
        const cacheKey = `chronicai_med_taken_${effectiveUserId}_${todayLocal}`;
        localStorage.setItem(cacheKey, JSON.stringify(initialMap));
      } catch {}

      setLoggedMeds(initialMap);

      // Deduplicated daily medication reminder if active medications are still pending today
      const pendingMeds = (meds || []).filter((m) => !initialMap[m.id]);
      if (pendingMeds.length > 0 && typeof window !== "undefined") {
        const remKey = `chronicai_med_rem_${effectiveUserId}_${todayLocal}`;
        try {
          if (!localStorage.getItem(remKey)) {
            localStorage.setItem(remKey, "1");
            createClinicalNotification({
              user_id: effectiveUserId,
              type: "medication_reminder",
              title: `${pendingMeds.length} Medication${pendingMeds.length === 1 ? "" : "s"} Due Today`,
              message: `Pending: ${pendingMeds.slice(0, 3).map((m) => m.name).join(", ")}${pendingMeds.length > 3 ? "…" : ""}`,
              severity: "info",
              source_trigger: `med_reminder_${todayLocal}`,
              link_href: "/medications",
              link_label: "Log Dose",
            }).catch(() => {});
          }
        } catch {}
      }

      const latestGlucose = (mets || []).find((m) => m.metric_type === "glucose");
      const latestBP = (mets || []).find((m) => m.metric_type === "blood_pressure");
      const latestHR = (mets || []).find((m) => m.metric_type === "heart_rate");

      setVitals({
        glucose: latestGlucose ? latestGlucose.value_primary : null,
        systolic: latestBP ? latestBP.value_primary : null,
        diastolic: latestBP?.value_secondary ? latestBP.value_secondary : null,
        heartRate: latestHR ? latestHR.value_primary : null,
      });
    } catch (err) {
      console.error("Error loading dashboard data:", err);
    } finally {
      setIsLoading(false);
    }
  }, [effectiveUserId, todayUtc, todayLocal]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  // Supabase Realtime Subscription: auto-syncs live updates across tables
  useRealtimeTables({
    tables: [
      "medications",
      "medication_logs",
      "appointments",
      "medical_documents",
      "health_metrics",
      "health_profiles",
    ],
    filter: effectiveUserId ? `user_id=eq.${effectiveUserId}` : undefined,
    enabled: Boolean(effectiveUserId),
    onChange: () => {
      fetchDashboardData();
    },
  });

  const nextAppointment =
    appointments.find((a) => a.status === "upcoming") || null;
  const pendingReviewDocs = documents.filter((d) => d.status === "needs_review");
  const takenCount = Object.values(loggedMeds).filter(Boolean).length;
  const latestHbA1c = metrics.find((m) => m.metric_type === "hba1c");

  const rangeDays: Record<TimeRange, number> = { "7D": 7, "30D": 30, "3M": 90, "1Y": 365 };
  const cutoffMs = Date.now() - rangeDays[timeRange] * 24 * 60 * 60 * 1000;
  const rangeMetrics = metrics.filter((m) => {
    const t = new Date(m.recorded_at || m.created_at || "").getTime();
    return !isNaN(t) && t >= cutoffMs;
  });

  const avgGlucose = (() => {
    const gList = rangeMetrics.filter((m) => m.metric_type === "glucose");
    if (gList.length === 0) return vitals.glucose;
    return Math.round(gList.reduce((sum, m) => sum + Number(m.value_primary || 0), 0) / gList.length);
  })();

  const avgBP = (() => {
    const bpList = rangeMetrics.filter((m) => m.metric_type === "blood_pressure");
    if (bpList.length === 0) {
      return vitals.systolic ? `${vitals.systolic}/${vitals.diastolic || "--"}` : "--/--";
    }
    const sys = Math.round(bpList.reduce((sum, m) => sum + Number(m.value_primary || 0), 0) / bpList.length);
    const dia = Math.round(bpList.reduce((sum, m) => sum + Number(m.value_secondary || 0), 0) / bpList.length);
    return `${sys}/${dia || "--"}`;
  })();

  const regimenMetrics = React.useMemo(() => {
    const scoreParts: number[] = [];
    if (medications.length > 0) {
      scoreParts.push(Math.round((takenCount / medications.length) * 100));
    }
    if (vitals.glucose !== null) {
      scoreParts.push(vitals.glucose >= 70 && vitals.glucose <= 140 ? 100 : 65);
    }
    if (vitals.systolic !== null) {
      const dia = vitals.diastolic ?? 80;
      scoreParts.push(vitals.systolic < 135 && dia < 85 ? 100 : 65);
    }

    const percent =
      scoreParts.length > 0
        ? Math.min(100, Math.max(0, Math.round(scoreParts.reduce((a, b) => a + b, 0) / scoreParts.length)))
        : 0;

    const label =
      percent >= 85
        ? "Optimal"
        : percent >= 60
          ? "On Track"
          : percent > 0
            ? "Attention"
            : "No Data";

    const recentReadings = [...metrics]
      .filter((m) => m.value_primary !== null && m.value_primary !== undefined && !isNaN(Number(m.value_primary)))
      .slice(0, 7)
      .reverse();

    let path = "M 10 34 L 390 34";
    let points: { cx: number; cy: number }[] = [];

    if (recentReadings.length >= 2) {
      const vals = recentReadings.map((m) => Number(m.value_primary));
      const minV = Math.min(...vals);
      const maxV = Math.max(...vals);
      const span = maxV - minV || 1;
      points = vals.map((v, i) => ({
        cx: Math.round(16 + (i / (vals.length - 1)) * 368),
        cy: Math.round(40 - ((v - minV) / span) * 26),
      }));
      path = points
        .map((p, i) => {
          if (i === 0) return `M ${p.cx} ${p.cy}`;
          const prev = points[i - 1];
          const midX = Math.round((prev.cx + p.cx) / 2);
          return `C ${midX} ${prev.cy}, ${midX} ${p.cy}, ${p.cx} ${p.cy}`;
        })
        .join(" ");
    } else if (recentReadings.length === 1) {
      points = [{ cx: 200, cy: 26 }];
      path = "M 10 26 L 390 26";
    }

    const statusText =
      medications.length > 0 || metrics.length > 0
        ? `${takenCount}/${medications.length} meds today · ${metrics.length} vitals logged`
        : "Log vitals or medications to activate live tracking";

    return { percent, label, path, points, statusText, hasReadings: recentReadings.length > 0 };
  }, [medications.length, takenCount, vitals.glucose, vitals.systolic, vitals.diastolic, metrics]);

  const timeRangeData = {
    glucose: avgGlucose ?? "--",
    bp: avgBP,
    glucoseStatus: avgGlucose
      ? avgGlucose <= 130
        ? "In target (70–130)"
        : "Above target (>130)"
      : "No readings yet",
    bpStatus: avgBP !== "--/--" ? `${timeRange} average` : "No readings yet",
    hba1c: latestHbA1c ? `${latestHbA1c.value_primary}%` : "--%",
    hba1cSub: latestHbA1c ? "Latest HbA1c" : "No lab test",
    hba1cPos: latestHbA1c ? Math.min(Math.max((latestHbA1c.value_primary - 4) * 20, 5), 95) : 35,
    medsActive: medications.length > 0 ? `${takenCount} of ${medications.length}` : "0",
    medsStatus: medications.length > 0 ? "Daily protocol active" : "No medications logged",
    pointsGlucose: [
      { cx: 15, cy: 26 },
      { cx: 50, cy: 22 },
      { cx: 85, cy: 29 },
      { cx: 120, cy: 19 },
      { cx: 155, cy: 24 },
      { cx: 190, cy: 17 },
      { cx: 225, cy: 22 },
    ],
    pathGlucose: "M 15 26 Q 50 18, 85 29 T 155 24 T 225 22",
    pointsBP: [
      { cx: 15, cy: 24 },
      { cx: 50, cy: 28 },
      { cx: 85, cy: 20 },
      { cx: 120, cy: 25 },
      { cx: 155, cy: 18 },
      { cx: 190, cy: 23 },
      { cx: 225, cy: 20 },
    ],
    pathBP: "M 15 24 Q 50 30, 85 20 T 155 18 T 225 20",
  };

  const toggleMed = async (medId: string) => {
    const nextState = !loggedMeds[medId];
    const newMap = { ...loggedMeds, [medId]: nextState };
    setLoggedMeds(newMap);

    if (effectiveUserId) {
      try {
        localStorage.setItem(
          `chronicai_med_taken_${effectiveUserId}_${todayLocal}`,
          JSON.stringify(newMap)
        );
      } catch {}

      try {
        if (nextState) {
          await logMedicationAdherence({
            user_id: effectiveUserId,
            medication_id: medId,
            scheduled_time: new Date().toISOString(),
            recorded_time: new Date().toISOString(),
            status: "taken",
          });
        } else {
          await untakeMedicationAdherence(medId, effectiveUserId);
        }
      } catch (err) {
        console.error("Failed to toggle medication in dashboard:", err);
        const rollbackMap = { ...loggedMeds, [medId]: !nextState };
        setLoggedMeds(rollbackMap);
        try {
          localStorage.setItem(
            `chronicai_med_taken_${effectiveUserId}_${todayLocal}`,
            JSON.stringify(rollbackMap)
          );
        } catch {}
      }
    }
  };

  const handleSaveVitals = async (e: React.FormEvent) => {
    e.preventDefault();
    // Only what was typed in is saved. A filled-in default would look like a real reading.
    const entered = (input: string) => (input.trim() ? Number(input) : null);
    const glucose = entered(glucoseInput);
    const systolic = entered(sysInput);
    const diastolic = entered(diaInput);
    const heartRate = entered(hrInput);

    const shared = { user_id: effectiveUserId || "", recorded_at: new Date().toISOString() };
    const readings: Parameters<typeof logHealthMetric>[0][] = [];
    const recorded: string[] = [];
    if (glucose !== null) {
      readings.push({ ...shared, metric_type: "glucose", value_primary: glucose, unit: "mg/dL", context: glucoseType });
      recorded.push(`${glucoseType === "fasting" ? "fasting" : "post-meal"} glucose ${glucose} mg/dL`);
    }
    if (systolic !== null && diastolic !== null) {
      readings.push({
        ...shared,
        metric_type: "blood_pressure",
        value_primary: systolic,
        value_secondary: diastolic,
        unit: "mmHg",
      });
      recorded.push(`blood pressure ${systolic}/${diastolic} mmHg`);
    }
    if (heartRate !== null) {
      readings.push({ ...shared, metric_type: "heart_rate", value_primary: heartRate, unit: "bpm" });
      recorded.push(`pulse ${heartRate} bpm`);
    }
    if (readings.length === 0) return;

    setVitals((prev) => ({
      glucose: glucose ?? prev.glucose,
      systolic: systolic ?? prev.systolic,
      diastolic: diastolic ?? prev.diastolic,
      heartRate: heartRate ?? prev.heartRate,
    }));
    setGlucoseInput("");
    setSysInput("");
    setDiaInput("");
    setHrInput("");
    setShowVitalsModal(false);

    if (effectiveUserId) {
      try {
        await Promise.all(readings.map((reading) => logHealthMetric(reading)));

        // Trigger a real-time critical alert notification if any logged vital is out of safe bounds
        const alerts: string[] = [];
        if (glucose !== null) {
          if (glucose < 70) alerts.push(`Low glucose (${glucose} mg/dL)`);
          else if (glucose >= 250) alerts.push(`Very high glucose (${glucose} mg/dL)`);
        }
        if (systolic !== null && diastolic !== null) {
          if (systolic >= 160 || diastolic >= 100) alerts.push(`Elevated BP (${systolic}/${diastolic} mmHg)`);
          else if (systolic < 90) alerts.push(`Low BP (${systolic}/${diastolic} mmHg)`);
        }
        if (heartRate !== null && (heartRate > 120 || heartRate < 50)) alerts.push(`Abnormal pulse (${heartRate} bpm)`);

        if (alerts.length > 0) {
          await createClinicalNotification({
            user_id: effectiveUserId,
            type: "critical_alert",
            title: "Abnormal Vital Reading Alert",
            message: `${alerts.join(" · ")}. Consider re-checking after rest or contacting your physician.`,
            severity: "critical",
            source_trigger: "vitals_threshold",
            link_href: "/metrics",
            link_label: "View Vitals",
          });
        }
      } catch (err) {
        console.error("Failed to log metrics:", err);
      }
    }

    setLogAlert(`Vitals recorded: ${recorded.join(", ")}.`);
    setTimeout(() => setLogAlert(null), 4000);
  };

  return (
    <div className="space-y-6">
      {isLoading ? (
        <>
          {/* Skeleton loading state */}
          <section className="soft-card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Skeleton className="h-11 w-11 rounded-xl" />
                <div className="space-y-2">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-40" />
                </div>
              </div>
              <Skeleton className="h-16 w-16 rounded-full" />
            </div>
            <div className="mt-4 space-y-2">
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3.5 w-full" />
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3 border-t border-[var(--border)] pt-4">
              <Skeleton className="h-16 rounded-xl" />
              <Skeleton className="h-16 rounded-xl" />
            </div>
          </section>

          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-20 rounded-xl" />
            ))}
          </section>

          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-32 rounded-xl" />
            ))}
          </section>

          <section className="grid gap-5 lg:grid-cols-2">
            <Skeleton className="h-24 rounded-xl" />
            <div className="soft-card divide-y divide-[var(--border)] overflow-hidden">
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          </section>
        </>
      ) : (
        <>
      {/* SECTION 1: Health Overview with 7D, 30D, 3M, 1Y Filter & Analytics */}
      <section>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 px-1">
          <div>
            <div className="flex items-center gap-2 mb-1">
              
              <span className="text-[11px] text-slate-400 font-medium hidden sm:inline">
                {new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
              Welcome back{profile?.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}
            </h2>
          </div>

          {/* Time Range Filter & Analytics CTA */}
          <div className="flex items-center gap-2.5 self-start sm:self-auto">
            <div className="inline-flex p-1 rounded-full bg-slate-200/60 dark:bg-white/[0.06] backdrop-blur-xl border border-slate-300/60 dark:border-white/10 shadow-inner">
              {(["7D", "30D", "3M", "1Y"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setTimeRange(r)}
                  className={cn(
                    "px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer",
                    timeRange === r
                      ? "bg-emerald-500 text-white shadow-xs dark:bg-gradient-to-r dark:from-emerald-400 dark:to-teal-400 dark:text-slate-950 dark:shadow-[0_0_12px_rgba(52,211,153,0.5)] font-black"
                      : "bg-transparent text-slate-600 hover:text-slate-900 hover:bg-white/60 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/[0.08]"
                  )}
                >
                  {r}
                </button>
              ))}
            </div>

            <Link
              href="/metrics"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 shadow-xs dark:text-emerald-400 dark:bg-white/[0.06] dark:hover:bg-emerald-500/15 dark:border-white/10 dark:hover:border-emerald-500/30 backdrop-blur-xl transition-all dark:shadow-[0_0_10px_rgba(16,185,129,0.15)]"
            >
              <TrendingUp className="h-3.5 w-3.5" />
              <span>Analytics</span>
            </Link>
          </div>
        </div>

        {/* Guided Care Setup Checklist (for new or incomplete profiles) */}
        {(documents.length === 0 || medications.length === 0 || metrics.length === 0) && (
          <div className="mb-5 rounded-3xl border border-emerald-200/90 bg-white/85 p-4 sm:p-5 shadow-md shadow-slate-300/25 backdrop-blur-2xl dark:border-emerald-500/20 dark:bg-[#0b1715]/85 dark:shadow-black/30">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  Care Setup Guide
                </span>
                <h3 className="mt-1.5 text-sm font-extrabold text-slate-900 dark:text-white">
                  Complete your chronic care workspace in 4 quick steps
                </h3>
              </div>
              <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                {[
                  Boolean(profile?.full_name),
                  documents.length > 0,
                  medications.length > 0,
                  metrics.length > 0,
                ].filter(Boolean).length}
                /4 completed
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <Link
                href="/profile"
                className="flex items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 transition-all hover:border-emerald-400/50 dark:border-white/10 dark:bg-white/[0.04]"
              >
                <CheckCircle2
                  className={cn(
                    "h-4 w-4 shrink-0",
                    profile?.full_name ? "text-emerald-500" : "text-slate-300 dark:text-slate-600"
                  )}
                />
                <div className="min-w-0">
                  <span className="block text-xs font-bold text-slate-900 dark:text-white truncate">
                    1. Health Profile &amp; QR
                  </span>
                  <span className="block text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    Ready for clinic sharing
                  </span>
                </div>
              </Link>

              <Link
                href="/vault"
                className="flex items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 transition-all hover:border-emerald-400/50 dark:border-white/10 dark:bg-white/[0.04]"
              >
                <CheckCircle2
                  className={cn(
                    "h-4 w-4 shrink-0",
                    documents.length > 0 ? "text-emerald-500" : "text-slate-300 dark:text-slate-600"
                  )}
                />
                <div className="min-w-0">
                  <span className="block text-xs font-bold text-slate-900 dark:text-white truncate">
                    2. Upload Lab / Rx
                  </span>
                  <span className="block text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {documents.length > 0 ? `${documents.length} record(s) indexed` : "Auto-OCR & AI citations"}
                  </span>
                </div>
              </Link>

              <Link
                href="/medications"
                className="flex items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 transition-all hover:border-emerald-400/50 dark:border-white/10 dark:bg-white/[0.04]"
              >
                <CheckCircle2
                  className={cn(
                    "h-4 w-4 shrink-0",
                    medications.length > 0 ? "text-emerald-500" : "text-slate-300 dark:text-slate-600"
                  )}
                />
                <div className="min-w-0">
                  <span className="block text-xs font-bold text-slate-900 dark:text-white truncate">
                    3. Set Medications
                  </span>
                  <span className="block text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {medications.length > 0 ? `${medications.length} active med(s)` : "1-tap dose reminders"}
                  </span>
                </div>
              </Link>

              <button
                type="button"
                onClick={() => setShowVitalsModal(true)}
                className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 text-left transition-all hover:border-emerald-400/50 dark:border-white/10 dark:bg-white/[0.04]"
              >
                <CheckCircle2
                  className={cn(
                    "h-4 w-4 shrink-0",
                    metrics.length > 0 ? "text-emerald-500" : "text-slate-300 dark:text-slate-600"
                  )}
                />
                <div className="min-w-0">
                  <span className="block text-xs font-bold text-slate-900 dark:text-white truncate">
                    4. Log Today&apos;s Vitals
                  </span>
                  <span className="block text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {metrics.length > 0 ? `${metrics.length} reading(s) logged` : "Glucose, BP & pulse"}
                  </span>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* 4 Glassmorphism Vital Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
          {/* 1. Fasting Glucose */}
          <Link
            href="/metrics"
            className="glass-card p-3 sm:p-5 flex flex-col justify-between group transition-all"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                <div className="flex h-7 w-7 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-emerald-500/15 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400 border border-emerald-500/25 dark:border-emerald-500/30 shadow-xs dark:shadow-[0_0_10px_rgba(16,185,129,0.2)]">
                  <Droplets className="h-3.5 w-3.5 sm:h-4.5 sm:w-4.5" />
                </div>
                <span className="text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                  Fasting Glucose
                </span>
              </div>
            </div>

            <div className="mt-2 sm:mt-3">
              <div className="flex items-baseline gap-1">
                <span className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                  {vitals.glucose !== null ? `${timeRangeData.glucose}` : "--"}
                </span>
                <span className="text-[10px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">mg/dL</span>
              </div>
              <span className="mt-1 inline-block text-[9px] sm:text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30 truncate max-w-full">
                {timeRangeData.glucoseStatus}
              </span>
            </div>

            {/* Glowing Wave Sparkline */}
            <div className="mt-2 sm:mt-3 pt-0.5">
              <svg viewBox="0 0 240 36" className="w-full h-5 sm:h-8 overflow-visible">
                <path
                  d={timeRangeData.pathGlucose}
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  className="filter drop-shadow-[0_0_6px_rgba(16,185,129,0.7)]"
                />
                {timeRangeData.pointsGlucose.map((p, i) => (
                  <circle
                    key={i}
                    cx={p.cx}
                    cy={p.cy}
                    r="3.5"
                    fill="#10b981"
                    className="filter drop-shadow-[0_0_4px_rgba(16,185,129,0.9)]"
                  />
                ))}
              </svg>
            </div>
          </Link>

          {/* 2. Blood Pressure */}
          <Link
            href="/metrics"
            className="glass-card p-3 sm:p-5 flex flex-col justify-between group transition-all"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                <div className="flex h-7 w-7 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-cyan-500/15 text-cyan-600 dark:bg-cyan-500/20 dark:text-cyan-400 border border-cyan-500/25 dark:border-cyan-500/30 shadow-xs dark:shadow-[0_0_10px_rgba(6,182,212,0.2)]">
                  <Heart className="h-3.5 w-3.5 sm:h-4.5 sm:w-4.5" />
                </div>
                <span className="text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                  Blood Pressure
                </span>
              </div>
            </div>

            <div className="mt-2 sm:mt-3">
              <div className="flex items-baseline gap-1">
                <span className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                  {vitals.systolic !== null ? timeRangeData.bp : "--/--"}
                </span>
                <span className="text-[10px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">mmHg</span>
              </div>
              <span className="mt-1 inline-block text-[9px] sm:text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-50 text-cyan-800 border border-cyan-200/80 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30 truncate max-w-full">
                {timeRangeData.bpStatus}
              </span>
            </div>

            {/* Glowing Wave Sparkline */}
            <div className="mt-2 sm:mt-3 pt-0.5">
              <svg viewBox="0 0 240 36" className="w-full h-5 sm:h-8 overflow-visible">
                <path
                  d={timeRangeData.pathBP}
                  fill="none"
                  stroke="#06b6d4"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  className="filter drop-shadow-[0_0_6px_rgba(6,182,212,0.7)]"
                />
                {timeRangeData.pointsBP.map((p, i) => (
                  <circle
                    key={i}
                    cx={p.cx}
                    cy={p.cy}
                    r="3.5"
                    fill="#06b6d4"
                    className="filter drop-shadow-[0_0_4px_rgba(6,182,212,0.9)]"
                  />
                ))}
              </svg>
            </div>
          </Link>

          {/* 3. Heart Rate (Pulse) */}
          <Link
            href="/metrics"
            className="glass-card p-3 sm:p-5 flex flex-col justify-between group transition-all"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                <div className="flex h-7 w-7 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-rose-500/15 text-rose-600 dark:bg-rose-500/20 dark:text-rose-400 border border-rose-500/25 dark:border-rose-500/30 shadow-xs dark:shadow-[0_0_10px_rgba(244,63,94,0.2)]">
                  <Activity className="h-3.5 w-3.5 sm:h-4.5 sm:w-4.5" />
                </div>
                <span className="text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                  Heart Rate
                </span>
              </div>
            </div>

            <div className="mt-2 sm:mt-3">
              <div className="flex items-baseline gap-1">
                <span className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                  {vitals.heartRate !== null ? vitals.heartRate : "--"}
                </span>
                <span className="text-[10px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">bpm</span>
              </div>
              <span className="mt-1 inline-block text-[9px] sm:text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30 truncate max-w-full">
                {vitals.heartRate !== null
                  ? vitals.heartRate >= 60 && vitals.heartRate <= 100
                    ? "Normal (60–100)"
                    : "Check pulse"
                  : "No readings yet"}
              </span>
            </div>

            {/* Color Spectrum Slider Bar */}
            <div className="mt-2 sm:mt-3 pt-1.5 sm:pt-3">
              <div className="relative h-2 sm:h-2.5 w-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500 shadow-inner">
                <span
                  className="absolute top-1/2 h-3.5 w-3.5 sm:h-4 sm:w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-slate-900 shadow-[0_0_8px_rgba(255,255,255,0.8)]"
                  style={{
                    left: `${
                      vitals.heartRate !== null
                        ? Math.min(Math.max(((vitals.heartRate - 45) / 80) * 100, 6), 94)
                        : 35
                    }%`,
                  }}
                />
              </div>
            </div>
          </Link>

          {/* 4. Medications with Progress Bars */}
          <Link
            href="/medications"
            className="glass-card p-3 sm:p-5 flex flex-col justify-between group transition-all"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                <div className="flex h-7 w-7 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-teal-500/15 text-teal-600 dark:bg-teal-500/20 dark:text-teal-400 border border-teal-500/25 dark:border-teal-500/30 shadow-xs dark:shadow-[0_0_10px_rgba(20,184,166,0.2)]">
                  <Pill className="h-3.5 w-3.5 sm:h-4.5 sm:w-4.5" />
                </div>
                <span className="text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                  Medications
                </span>
              </div>
            </div>

            <div className="mt-2 sm:mt-3">
              <div className="flex items-baseline gap-1">
                <span className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
                  {timeRangeData.medsActive}
                </span>
                <span className="text-[10px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">active</span>
              </div>
              <span className="mt-1 inline-block text-[9px] sm:text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200/80 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30 truncate max-w-full">
                {timeRangeData.medsStatus}
              </span>
            </div>

            {/* Progress Pill Segments */}
            <div className="mt-2 sm:mt-3 pt-1.5 sm:pt-3 flex items-center gap-1.5 sm:gap-2">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className={cn(
                    "h-2 sm:h-2.5 flex-1 rounded-full transition-all",
                    medications.length > 0 && i < takenCount
                      ? "bg-teal-500 dark:bg-teal-400 shadow-xs dark:shadow-[0_0_8px_rgba(45,212,191,0.5)]"
                      : "bg-slate-200 dark:bg-white/10"
                  )}
                />
              ))}
            </div>
          </Link>
        </div>
      </section>

      {/* Logged Vitals Success Alert */}
      {logAlert && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/50 p-3.5 text-xs font-bold text-emerald-300 flex items-center gap-2.5 shadow-lg shadow-emerald-500/10 animate-in fade-in">
          <CheckCircle2 className="h-4.5 w-4.5 text-emerald-400 shrink-0" />
          <span className="truncate">{logAlert}</span>
        </div>
      )}

      {/* SECTION 2: Quick Actions */}
      <section>
        <div className="flex items-center justify-between mb-3 px-1">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-emerald-500 dark:text-emerald-400" />
            <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-slate-600 dark:text-slate-300">
              Quick Actions
            </h3>
          </div>
          <Link
            href="/vault"
            className="text-xs font-bold text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-400 flex items-center gap-1 transition-colors"
          >
            <span>See all</span>
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* 1. Log Vitals */}
          <button
            type="button"
            onClick={() => setShowVitalsModal(true)}
            className="glass-card p-3.5 sm:p-4 flex items-center gap-3 group text-left cursor-pointer transition-all hover:border-emerald-500/40"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400 border border-emerald-500/25 dark:border-emerald-500/30 shadow-xs dark:shadow-[0_0_12px_rgba(16,185,129,0.25)] transition-transform group-hover:scale-105">
              <Activity className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="block text-xs font-bold text-slate-900 dark:text-white truncate">
                Log Vitals
              </span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate block">
                BP, Glucose
              </span>
            </div>
          </button>

          {/* 2. Add Record */}
          <Link
            href="/vault"
            className="glass-card p-3.5 sm:p-4 flex items-center gap-3 group transition-all hover:border-cyan-500/40"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-600 dark:bg-cyan-500/20 dark:text-cyan-400 border border-cyan-500/25 dark:border-cyan-500/30 shadow-xs dark:shadow-[0_0_12px_rgba(6,182,212,0.25)] transition-transform group-hover:scale-105">
              <UploadCloud className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="block text-xs font-bold text-slate-900 dark:text-white truncate">
                Add Record
              </span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate block">
                PDF, Lab scan
              </span>
            </div>
          </Link>

          {/* 3. Visits */}
          <Link
            href="/appointments"
            className="glass-card p-3.5 sm:p-4 flex items-center gap-3 group transition-all hover:border-amber-500/40"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400 border border-amber-500/25 dark:border-amber-500/30 shadow-xs dark:shadow-[0_0_12px_rgba(245,158,11,0.25)] transition-transform group-hover:scale-105">
              <Calendar className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="block text-xs font-bold text-slate-900 dark:text-white truncate">
                Visits
              </span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate block">
                Schedule, prep
              </span>
            </div>
          </Link>

          {/* 4. Share QR with Doctor */}
          <Link
            href="/profile"
            className="glass-card p-3.5 sm:p-4 flex items-center gap-3 group transition-all hover:border-emerald-500/40"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-500/15 text-teal-600 dark:bg-teal-500/20 dark:text-teal-300 border border-teal-500/25 dark:border-teal-500/30 shadow-xs transition-transform group-hover:scale-105">
              <QrCode className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="block text-xs font-bold text-slate-900 dark:text-white truncate">
                Share QR
              </span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate block">
                Doctor access ID
              </span>
            </div>
          </Link>
        </div>
      </section>

      {/* SECTION 3: Today's Activity & Upcoming Care */}
      <section className="grid gap-4 lg:grid-cols-2">
        {/* Left: Today's Activity (Realtime Waveform & Condition Card) */}
        <div className="glass-card relative overflow-hidden p-5 sm:p-6 bg-gradient-to-br from-emerald-50/80 via-white/85 to-slate-50/80 dark:from-emerald-950/35 dark:via-[#0b1715]/90 dark:to-[#04100d] border border-emerald-200/80 dark:border-emerald-500/20 shadow-xl">
          <div className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full bg-emerald-500/10 dark:bg-emerald-500/15 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-10 left-10 h-36 w-36 rounded-full bg-teal-500/10 blur-3xl" />

          <div className="relative flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-500 text-slate-950 shadow-md shadow-emerald-500/25">
                <Heart className="h-6 w-6 stroke-[2.4]" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white leading-tight">
                  {profile?.chronic_conditions && Array.isArray(profile.chronic_conditions) && profile.chronic_conditions.length > 0
                    ? "Active Health Regimen"
                    : "General Wellness"}
                </h3>
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  {profile?.chronic_conditions && Array.isArray(profile.chronic_conditions) && profile.chronic_conditions.length > 0
                    ? profile.chronic_conditions
                        .map((c: any) => (typeof c === "string" ? c : c?.name || ""))
                        .filter(Boolean)
                        .join(" · ")
                    : "No chronic conditions recorded · General good health"}
                </span>
              </div>
            </div>

            {/* Dynamic Regimen Score Badge */}
            <div className="relative flex shrink-0 items-center justify-center">
              <ProgressRing percent={regimenMetrics.percent} />
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xs font-black text-slate-900 dark:text-white">
                  {regimenMetrics.percent}%
                </span>
                <span className="text-[8px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  {regimenMetrics.label}
                </span>
              </div>
            </div>
          </div>

          {/* Live Vitals Trend Waveform */}
          <div className="relative mt-4">
            <svg viewBox="0 0 400 50" className="w-full h-12 overflow-visible">
              <path
                d={regimenMetrics.path}
                fill="none"
                stroke="#10b981"
                strokeWidth="2.2"
                strokeDasharray={regimenMetrics.hasReadings ? undefined : "5 5"}
                className={regimenMetrics.hasReadings ? "filter drop-shadow-[0_0_8px_rgba(16,185,129,0.7)]" : "opacity-40"}
              />
              {regimenMetrics.points.map((pt, idx) => {
                const isLast = idx === regimenMetrics.points.length - 1;
                return (
                  <circle
                    key={idx}
                    cx={pt.cx}
                    cy={pt.cy}
                    r={isLast ? 4 : 3}
                    fill="#10b981"
                    className={isLast ? "animate-pulse" : undefined}
                  />
                );
              })}
            </svg>

            <div className="flex items-center justify-between mt-2 text-[11px] font-semibold">
              <span className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-bold">
                <span className={`h-2 w-2 rounded-full ${regimenMetrics.percent > 0 ? "bg-emerald-500 dark:bg-emerald-400 animate-pulse shadow-[0_0_8px_#10b981]" : "bg-slate-400"}`} />
                {regimenMetrics.statusText}
              </span>
            </div>

            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-white/10 p-0.5">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500 shadow-xs dark:shadow-[0_0_8px_rgba(52,211,153,0.5)]"
                style={{ width: `${regimenMetrics.percent}%` }}
              />
            </div>
          </div>

          {/* Bottom Vitals Micro Pills */}
          <div className="relative mt-5 grid grid-cols-2 gap-3 border-t border-slate-200/60 dark:border-white/[0.08] pt-4">
            <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/70 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/[0.06] shadow-2xs">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400">
                <Droplets className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="block text-[10px] text-slate-500 dark:text-slate-400 font-semibold truncate">
                  Fasting Glucose
                </span>
                <span className="text-xs font-bold text-slate-900 dark:text-white truncate block">
                  {vitals.glucose !== null ? `${vitals.glucose} mg/dL` : "Not logged"}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/70 dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/[0.06] shadow-2xs">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-600 dark:bg-cyan-500/20 dark:text-cyan-400">
                <Heart className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="block text-[10px] text-slate-500 dark:text-slate-400 font-semibold truncate">
                  Blood Pressure
                </span>
                <span className="text-xs font-bold text-slate-900 dark:text-white truncate block">
                  {vitals.systolic !== null ? `${vitals.systolic}/${vitals.diastolic || 78}` : "Not logged"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Upcoming & Reminders */}
        <div className="glass-card p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-emerald-500 dark:text-emerald-400" />
                <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-slate-600 dark:text-slate-300">
                  Upcoming & Reminders
                </h3>
              </div>
              <Link
                href="/appointments"
                className="text-xs font-bold text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-emerald-400 flex items-center gap-1 transition-colors"
              >
                <span>See all</span>
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            {nextAppointment ? (
              <div className="p-4 rounded-2xl bg-white/70 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3 shadow-2xs">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-500 text-slate-950 font-black text-sm">
                    {nextAppointment.doctor_name
                      .replace("Dr. ", "")
                      .split(" ")
                      .map((n) => n[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {nextAppointment.doctor_name}
                      </p>
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {nextAppointment.specialty} · {nextAppointment.clinic_or_hospital}
                    </p>
                    <p className="mt-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      <span>
                        {formatDate(nextAppointment.appointment_date)} at {formatTime(nextAppointment.appointment_time)}
                      </span>
                    </p>
                  </div>
                </div>

                <Link
                  href="/appointments"
                  className="px-3.5 py-1.5 rounded-full text-xs font-bold text-emerald-700 hover:bg-emerald-50 border border-emerald-300 dark:text-emerald-400 dark:border-emerald-500/30 dark:hover:bg-emerald-500/10 shrink-0 transition-colors"
                >
                  Prep
                </Link>
              </div>
            ) : (
              <div className="py-6 flex flex-col items-center text-center">
                <div className="relative mb-3 flex items-center justify-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-50 to-purple-50 dark:from-indigo-500/20 dark:via-purple-500/20 dark:to-teal-500/20 border border-slate-200 dark:border-white/10 shadow-sm text-indigo-600 dark:text-indigo-400">
                    <Calendar className="h-7 w-7" />
                  </div>
                  <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white dark:text-slate-950 text-[10px] font-black shadow-md">
                    <Clock className="h-3.5 w-3.5" />
                  </span>
                </div>

                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 max-w-xs">
                  No upcoming consultations scheduled.
                </p>
              </div>
            )}
          </div>

          <div className="mt-4 pt-3 border-t border-slate-200/60 dark:border-white/[0.08]">
            <Link
              href="/appointments"
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold text-emerald-700 hover:bg-emerald-50 border border-emerald-300 dark:text-emerald-400 dark:border-emerald-500/30 dark:hover:bg-emerald-500/15 dark:hover:border-emerald-500/60 shadow-xs dark:shadow-[0_0_15px_rgba(16,185,129,0.15)] transition-all cursor-pointer"
            >
              <span>Book Consultation</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </section>

      {/* Verification Banner if needed */}
      {pendingReviewDocs.length > 0 && (
        <div className="glass-card p-4 border-amber-300 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-950/30 flex items-start gap-3 shadow-sm">
          <div className="mt-0.5 shrink-0 rounded-xl bg-amber-100 dark:bg-amber-500/20 p-2 text-amber-600 dark:text-amber-400">
            <AlertCircle className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="block text-xs font-bold text-amber-900 dark:text-amber-200">
              Verification needed · {pendingReviewDocs[0].file_name}
            </span>
            <p className="mt-0.5 text-xs text-amber-800/80 dark:text-amber-300/80">
              New clinical notes parsed. Confirm findings to add them to your timeline.
            </p>
            <Link
              href="/vault"
              className="mt-2.5 inline-flex items-center gap-1 rounded-lg bg-amber-100 hover:bg-amber-200 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 border border-amber-300 dark:border-amber-500/30 px-3 py-1 text-xs font-bold text-amber-800 dark:text-amber-200 transition-colors"
            >
              Review data
              <ChevronRight className="h-3 w-3" />
            </Link>
          </div>
        </div>
      )}

      {/* SECTION 4: Bottom Footer with Theme Switcher & Status */}
      <footer className="mt-8 pt-4 border-t border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
      

      
      </footer>
        </>
      )}

      {/* Quick Vitals Logger Modal */}
      {showVitalsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md p-4 animate-in fade-in">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl glass-card bg-white dark:bg-[#0b1324] text-slate-900 dark:text-white p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-white/10 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/10 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400 border border-emerald-500/25 dark:border-emerald-500/30">
                  <Activity className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white leading-tight">
                    Log Your Daily Vitals
                  </h3>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Fill in only what you measured
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowVitalsModal(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveVitals} className="space-y-4 text-xs">
              {/* Glucose Section */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 dark:text-white">Blood Glucose</span>
                  <div className="flex items-center gap-1 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => setGlucoseType("fasting")}
                      className={cn(
                        "px-2.5 py-1 rounded-lg transition-colors cursor-pointer",
                        glucoseType === "fasting"
                          ? "bg-emerald-500 text-white dark:text-slate-950 font-black shadow-xs dark:shadow-[0_0_8px_rgba(16,185,129,0.5)]"
                          : "bg-slate-200/70 dark:bg-white/[0.06] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                      )}
                    >
                      Fasting
                    </button>
                    <button
                      type="button"
                      onClick={() => setGlucoseType("postprandial")}
                      className={cn(
                        "px-2.5 py-1 rounded-lg transition-colors cursor-pointer",
                        glucoseType === "postprandial"
                          ? "bg-emerald-500 text-white dark:text-slate-950 font-black shadow-xs dark:shadow-[0_0_8px_rgba(16,185,129,0.5)]"
                          : "bg-slate-200/70 dark:bg-white/[0.06] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                      )}
                    >
                      Post-Meal
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    placeholder="Optional"
                    min="40"
                    max="450"
                    value={glucoseInput}
                    onChange={(e) => setGlucoseInput(e.target.value)}
                    className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0b1715] px-3.5 text-sm font-bold text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
                  />
                  <span className="text-xs font-bold text-slate-500 dark:text-slate-400">mg/dL</span>
                </div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                  Target: 70–130 mg/dL (HbA1c &lt; 7.0%)
                </span>
              </div>

              {/* Blood Pressure Section */}
              <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10 space-y-2.5">
                <span className="font-bold text-slate-900 dark:text-white block">Blood Pressure & Pulse</span>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-1">Systolic</label>
                    <input
                      type="number"
                      required={diaInput !== ""}
                      placeholder="Optional"
                      min="70"
                      max="240"
                      value={sysInput}
                      onChange={(e) => setSysInput(e.target.value)}
                      className="w-full h-10 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0b1715] px-3 text-xs font-bold text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-1">Diastolic</label>
                    <input
                      type="number"
                      required={sysInput !== ""}
                      placeholder="Optional"
                      min="40"
                      max="140"
                      value={diaInput}
                      onChange={(e) => setDiaInput(e.target.value)}
                      className="w-full h-10 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0b1715] px-3 text-xs font-bold text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block mb-1">Pulse (bpm)</label>
                    <input
                      type="number"
                      placeholder="Optional"
                      min="40"
                      max="200"
                      value={hrInput}
                      onChange={(e) => setHrInput(e.target.value)}
                      className="w-full h-10 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#0b1715] px-3 text-xs font-bold text-slate-900 dark:text-white focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200/80 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => setShowVitalsModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-xs font-bold text-white shadow-md shadow-emerald-500/25 transition-all cursor-pointer"
                >
                  Save Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

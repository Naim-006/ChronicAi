"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  KeyRound,
  Mic,
  PhoneCall,
  Play,
  Plus,
  QrCode,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Users,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  getClinicQueue,
  getDoctorClinics,
  updateVisitTokenStatus,
  QueueItem,
  ClinicRecord,
} from "@/lib/supabase/services/queue";
import { createClient } from "@/lib/supabase/client";
import { VisitPriority } from "@/types/doctor-portal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/EmptyState";
import { RegisterVisitModal } from "@/components/doctor/RegisterVisitModal";
import { RequestAccessModal } from "@/components/doctor/RequestAccessModal";

type QueueFilter = "all" | "waiting" | "in_triage" | "in_progress" | "completed";

function ProgressRing({ value, max }: { value: number; max: number }) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const radius = 16;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - ratio);

  return (
    <svg viewBox="0 0 40 40" className="h-10 w-10 shrink-0 -rotate-90" aria-hidden="true">
      <circle
        cx="20"
        cy="20"
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth="4"
        className="text-slate-200 dark:text-white/10"
      />
      <circle
        cx="20"
        cy="20"
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        className="text-emerald-500 transition-all duration-500"
      />
    </svg>
  );
}

function MiniSparkline() {
  return (
    <svg viewBox="0 0 72 24" className="h-7 w-16 shrink-0" fill="none" aria-hidden="true">
      <path
        d="M2 20 L14 16 L26 18 L38 11 L50 13 L60 7 L70 3"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-emerald-400"
      />
    </svg>
  );
}

export default function DoctorQueuePage() {
  const { user, profile, doctorProfile, isDoctor } = useAuth();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [clinics, setClinics] = useState<ClinicRecord[]>([]);
  const [selectedClinicId, setSelectedClinicId] = useState<string>("");
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<QueueFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [quickScanCode, setQuickScanCode] = useState("");
  const [modalInitialCode, setModalInitialCode] = useState("");
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState("");

  const doctorId = doctorProfile?.id || "";
  const rawName =
    doctorProfile?.full_name ||
    profile?.full_name ||
    user?.user_metadata?.full_name ||
    "Doctor";
  const displayName = /^dr\.?\s/i.test(rawName) ? rawName : `Dr. ${rawName}`;
  const specialty = doctorProfile?.specialty || "General Physician";
  const bmdcNo = doctorProfile?.bmdc_number || "Verified BMDC";
  const activeClinic = clinics.find((c) => c.id === selectedClinicId) || clinics[0];

  useEffect(() => {
    const updateClock = () =>
      setCurrentTime(
        new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      );
    updateClock();
    const timer = setInterval(updateClock, 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // 1. Load clinics
  useEffect(() => {
    getDoctorClinics().then((cls) => {
      setClinics(cls);
      if (cls.length > 0) {
        setSelectedClinicId(cls[0].id);
      } else {
        setLoading(false);
      }
    });
  }, []);

  // 2. Load queue when clinic changes
  const fetchQueue = async () => {
    if (!selectedClinicId) return;
    setLoading(true);
    try {
      const items = await getClinicQueue(selectedClinicId);
      setQueue(items);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedClinicId) {
      fetchQueue();
    }
  }, [selectedClinicId]);

  // 3. Realtime updates on visit_tokens
  useEffect(() => {
    if (!selectedClinicId) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`realtime_queue_${selectedClinicId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "visit_tokens",
          filter: `clinic_id=eq.${selectedClinicId}`,
        },
        () => {
          fetchQueue();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [selectedClinicId]);

  // Actions
  const handleCallPatient = async (tokenId: string) => {
    setActionLoadingId(tokenId);
    try {
      await updateVisitTokenStatus(tokenId, "in_progress");
      await fetchQueue();
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleCompleteVisit = async (tokenId: string) => {
    setActionLoadingId(tokenId);
    try {
      await updateVisitTokenStatus(tokenId, "completed");
      await fetchQueue();
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleCancelVisit = async (tokenId: string) => {
    if (!confirm("Cancel this visit?")) return;
    setActionLoadingId(tokenId);
    try {
      await updateVisitTokenStatus(tokenId, "cancelled");
      await fetchQueue();
    } finally {
      setActionLoadingId(null);
    }
  };

  // Next patient in triage priority
  const nextWaitingPatient = useMemo(() => {
    const waitingPatients = queue.filter((item) => item.status === "waiting");
    if (waitingPatients.length === 0) return null;

    const priorityWeight: Record<VisitPriority, number> = {
      emergency: 3,
      urgent: 2,
      normal: 1,
    };
    return [...waitingPatients].sort((a, b) => {
      const diff = priorityWeight[b.priority] - priorityWeight[a.priority];
      if (diff !== 0) return diff;
      return a.serial_number - b.serial_number;
    })[0];
  }, [queue]);

  const handleCallNext = async () => {
    if (nextWaitingPatient) {
      await handleCallPatient(nextWaitingPatient.id);
    }
  };

  // Counts
  const activeItems = queue.filter((i) => i.status !== "cancelled");
  const waitingItems = queue.filter((i) => i.status === "waiting");
  const triageItems = waitingItems.filter(
    (i) => i.priority === "urgent" || i.priority === "emergency"
  );
  const inProgressItems = queue.filter((i) => i.status === "in_progress");
  const completedItems = queue.filter((i) => i.status === "completed");

  const currentConsultation = inProgressItems[0] || null;

  // Filtered queue list for Upcoming Queue Timeline
  const filteredQueue = useMemo(() => {
    const byTab = queue.filter((item) => {
      if (filter === "all") return item.status !== "cancelled";
      if (filter === "in_triage") {
        return (
          item.status === "waiting" &&
          (item.priority === "urgent" || item.priority === "emergency")
        );
      }
      return item.status === filter;
    });

    const q = searchQuery.trim().toLowerCase();
    if (!q) return byTab;

    return byTab.filter(
      (item) =>
        (item.patient_name || "").toLowerCase().includes(q) ||
        (item.patient_code || "").toLowerCase().includes(q) ||
        String(item.serial_number).includes(q) ||
        String(item.triage?.chief_complaint || "").toLowerCase().includes(q)
    );
  }, [queue, filter, searchQuery]);

  const timelineItems =
    filter === "all"
      ? filteredQueue.filter((item) => item.id !== currentConsultation?.id)
      : filteredQueue;

  const openCodeModal = (prefill = "") => {
    setModalInitialCode(prefill.trim().toUpperCase());
    setIsAccessModalOpen(true);
  };

  return (
    <div className="w-full space-y-5">
      {/* 1. Header */}
      <header className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-[1.65rem]">
            Today&apos;s Chamber Live Queue
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Realtime daily serial triage, call next patient, and instant access to pre-visit briefs.
          </p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {displayName}
            </span>
            <span>•</span>
            <span>{specialty}</span>
            <span>•</span>
            <span className="font-mono text-slate-600 dark:text-slate-300">
              BMDC ID: {bmdcNo}
            </span>
            {isDoctor && (
              <>
                <span>•</span>
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Verified
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-col items-start gap-2 xl:items-end">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setIsRegisterModalOpen(true)}
              className="h-9 rounded-xl border-slate-200/80 text-xs font-semibold dark:border-white/10"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Issue Visit Token
            </Button>
            <Button
              size="sm"
              onClick={handleCallNext}
              disabled={waitingItems.length === 0 || actionLoadingId !== null}
              className="h-9 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 shadow-[0_0_18px_rgba(16,185,129,0.28)] hover:bg-emerald-400 disabled:opacity-50"
            >
              <Play className="mr-1.5 h-3.5 w-3.5 fill-current" />
              {nextWaitingPatient
                ? `Call Next Patient (Serial #${String(nextWaitingPatient.serial_number).padStart(2, "0")})`
                : "Call Next Patient"}
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled
              title="Coming soon"
              className="inline-flex h-7 cursor-not-allowed items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 text-[11px] font-semibold text-emerald-700 opacity-80 dark:text-emerald-300"
            >
              <Mic className="h-3 w-3" />
              AI Scribe
            </button>
            <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/80 px-2.5 font-mono text-[11px] font-medium text-slate-600 dark:border-white/10 dark:bg-[#0c1626] dark:text-slate-300">
              <Clock className="h-3 w-3 text-slate-400" />
              {currentTime || "—"}
              {activeClinic?.name ? ` • ${activeClinic.name}` : ""}
            </span>
          </div>
        </div>
      </header>

      {/* 2. Four Stat Cards (4 -> 2 -> 1) */}
      <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {/* Waiting */}
        <div className="rounded-2xl border border-slate-200/80 bg-white/85 p-4 dark:border-white/[0.08] dark:bg-[#0c1626]/90">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Waiting in Chamber
          </span>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
              {loading ? "—" : waitingItems.length}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">Patients</span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {triageItems.length} Priority
            </span>
            {waitingItems.length > 0 && (
              <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                <div
                  className="h-full rounded-full bg-emerald-400"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (waitingItems.length / Math.max(activeItems.length, 1)) * 100
                      )
                    )}%`,
                  }}
                />
              </div>
            )}
          </div>
        </div>

        {/* In Consultation */}
        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-50/60 p-4 dark:bg-emerald-950/25">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
            In Consultation
          </span>
          <div className="mt-2 flex items-center justify-between">
            <div className="flex items-baseline gap-2">
              <span className="font-display text-2xl font-extrabold text-emerald-800 dark:text-emerald-200">
                {loading ? "—" : inProgressItems.length}
              </span>
              <span className="text-xs text-emerald-600 dark:text-emerald-400">Active</span>
            </div>
            {inProgressItems.length > 0 && (
              <span className="relative flex h-3 w-3">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-400" />
              </span>
            )}
          </div>
          <p className="mt-2 truncate text-[11px] text-emerald-700/80 dark:text-emerald-300/80">
            {currentConsultation
              ? `Serial #${String(currentConsultation.serial_number).padStart(2, "0")} • ${
                  currentConsultation.patient_name || "Patient"
                }`
              : "No active session"}
          </p>
        </div>

        {/* Seen Today */}
        <div className="rounded-2xl border border-slate-200/80 bg-white/85 p-4 dark:border-white/[0.08] dark:bg-[#0c1626]/90">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Seen Today
              </span>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
                  {loading ? "—" : completedItems.length}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">Completed</span>
              </div>
              <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                {activeItems.length > 0
                  ? `${Math.round(
                      (completedItems.length / activeItems.length) * 100
                    )}% of today's queue`
                  : "0 completed"}
              </p>
            </div>
            {completedItems.length > 0 && (
              <ProgressRing
                value={completedItems.length}
                max={Math.max(activeItems.length, 1)}
              />
            )}
          </div>
        </div>

        {/* Total Registered */}
        <div className="rounded-2xl border border-slate-200/80 bg-white/85 p-4 dark:border-white/[0.08] dark:bg-[#0c1626]/90">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Total Registered
              </span>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
                  {loading ? "—" : activeItems.length}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">Today</span>
              </div>
              <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
                {activeClinic?.name || "Chamber Queue"}
              </p>
            </div>
            {activeItems.length > 0 && <MiniSparkline />}
          </div>
        </div>
      </section>

      {/* 3. Filter Pills + Search + Queue Settings */}
      <section className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-slate-200/80 dark:border-white/[0.08] pb-3.5">
        <div className="flex items-center gap-2 overflow-x-auto">
          {[
            { id: "all" as const, label: `All Active (${activeItems.length})` },
            { id: "waiting" as const, label: `Waiting (${waitingItems.length})` },
            { id: "in_triage" as const, label: `In Triage (${triageItems.length})` },
            { id: "in_progress" as const, label: `In Progress (${inProgressItems.length})` },
            { id: "completed" as const, label: `Completed (${completedItems.length})` },
          ].map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`cursor-pointer whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                  active
                    ? "bg-emerald-500 text-slate-950 shadow-[0_0_14px_rgba(16,185,129,0.25)]"
                    : "border border-slate-200/80 bg-white/70 text-slate-600 hover:bg-slate-100 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-400 dark:hover:bg-white/[0.07]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <Input
              ref={searchInputRef}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search queue, serial, or code..."
              className="h-9 rounded-xl border-slate-200/80 bg-white/80 pl-8 pr-11 text-xs dark:border-white/10 dark:bg-[#0c1626]"
            />
            <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-400">
              ⌘K
            </kbd>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled
            title="Coming soon"
            className="h-9 shrink-0 cursor-not-allowed rounded-xl text-xs font-semibold opacity-70"
          >
            <Settings className="mr-1.5 h-3.5 w-3.5" />
            Queue Settings
          </Button>
        </div>
      </section>

      {/* 4. Two Columns (~2.3:1) */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-10">
        {/* Left Column (~70% = 7 cols) */}
        <div className="space-y-5 xl:col-span-7">
          <div>
            <h2 className="mb-3 font-display text-sm font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Now in Chamber &amp; Queue List
            </h2>

            {/* Highlighted Now in Consultation Card */}
            {currentConsultation ? (
              <div className="rounded-2xl border border-emerald-500/45 bg-emerald-50/75 p-5 shadow-[0_0_24px_rgba(16,185,129,0.12)] dark:bg-[#09231f]/90">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-emerald-600 dark:text-emerald-400">
                    Now in Consultation • Serial #
                    {String(currentConsultation.serial_number).padStart(2, "0")}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                      currentConsultation.priority === "emergency" ||
                      currentConsultation.priority === "urgent"
                        ? "border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-300"
                        : "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    }`}
                  >
                    Triage: {currentConsultation.priority}
                  </span>
                </div>

                <h3 className="mt-2 font-display text-lg font-extrabold text-slate-900 dark:text-white">
                  {currentConsultation.patient_name ||
                    `Patient #${currentConsultation.serial_number}`}
                  {currentConsultation.patient_code && (
                    <span className="ml-2 font-mono text-xs font-normal text-slate-500 dark:text-slate-400">
                      • {currentConsultation.patient_code}
                    </span>
                  )}
                </h3>

                {/* Vitals / Triage Chips */}
                <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="rounded-lg border border-slate-200/80 bg-white/80 px-2.5 py-1 font-medium text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
                    BP: {currentConsultation.triage?.bp || "—"}
                  </span>
                  <span className="rounded-lg border border-slate-200/80 bg-white/80 px-2.5 py-1 font-medium text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
                    Temp: {currentConsultation.triage?.temp || "—"}
                  </span>
                  <span className="rounded-lg border border-slate-200/80 bg-white/80 px-2.5 py-1 font-medium text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
                    HR: {currentConsultation.triage?.hr || "—"}
                  </span>
                  <span className="rounded-lg border border-slate-200/80 bg-white/80 px-2.5 py-1 font-medium text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
                    SpO2: {currentConsultation.triage?.spo2 || "—"}
                  </span>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Link
                    href={
                      currentConsultation.patient_id
                        ? `/doctor/consultations?patientId=${currentConsultation.patient_id}`
                        : "/doctor/consultations"
                    }
                  >
                    <Button
                      size="sm"
                      className="h-9 rounded-xl bg-emerald-500 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                    >
                      <Stethoscope className="mr-1.5 h-3.5 w-3.5" />
                      Write Rx (e-Prescription)
                    </Button>
                  </Link>

                  {currentConsultation.has_active_grant && (
                    <Link href={`/doctor/patients/${currentConsultation.patient_id}`}>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-9 rounded-xl text-xs font-semibold"
                      >
                        <FileText className="mr-1.5 h-3.5 w-3.5" />
                        View EHR History
                      </Button>
                    </Link>
                  )}

                  <Button
                    size="sm"
                    variant="outline"
                    disabled={actionLoadingId === currentConsultation.id}
                    onClick={() => handleCompleteVisit(currentConsultation.id)}
                    className="h-9 rounded-xl text-xs font-semibold"
                  >
                    <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-500" />
                    {actionLoadingId === currentConsultation.id
                      ? "Completing..."
                      : "Complete Session"}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-white/70 p-5 text-center dark:border-white/10 dark:bg-[#0c1626]/70">
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  No patient in consultation
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Use &ldquo;Call Next Patient&rdquo; or click &ldquo;Call Next&rdquo; on a waiting token below.
                </p>
              </div>
            )}
          </div>

          {/* Upcoming Queue Timeline */}
          <div>
            <h3 className="mb-3 font-display text-sm font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Upcoming Queue Timeline
            </h3>

            {loading ? (
              <div className="space-y-2.5">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-20 animate-pulse rounded-2xl border border-slate-200/80 bg-white/70 dark:border-white/[0.08] dark:bg-[#0c1626]/70"
                  />
                ))}
              </div>
            ) : timelineItems.length === 0 ? (
              <div className="rounded-2xl border border-slate-200/80 bg-white/85 p-8 dark:border-white/[0.08] dark:bg-[#0c1626]/90">
                <EmptyState
                  icon={Users}
                  title="No Patients in this Queue View"
                  description="New patients will appear in realtime when reception or the doctor issues daily serial tokens."
                  actionLabel="Issue First Token"
                  onAction={() => setIsRegisterModalOpen(true)}
                />
              </div>
            ) : (
              <div className="space-y-2.5">
                {timelineItems.map((item) => {
                  const isHighPriority =
                    item.priority === "urgent" || item.priority === "emergency";
                  const isCallingThis = actionLoadingId === item.id;
                  const arrivalTime = new Date(item.created_at).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  });

                  return (
                    <div
                      key={item.id}
                      className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 transition-colors sm:flex-row sm:items-center ${
                        isHighPriority
                          ? "border-amber-500/40 bg-amber-50/60 dark:bg-amber-950/20"
                          : "border-slate-200/80 bg-white/85 dark:border-white/[0.08] dark:bg-[#0c1626]/90"
                      }`}
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 font-mono dark:border-white/10 dark:bg-white/[0.04]">
                          <span className="text-[9px] uppercase text-slate-400">Serial</span>
                          <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                            #{String(item.serial_number).padStart(2, "0")}
                          </span>
                        </div>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                              {item.patient_name || `Patient #${item.serial_number}`}
                            </span>
                            {item.patient_code && (
                              <span className="font-mono text-[11px] text-slate-400">
                                {item.patient_code}
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                                isHighPriority
                                  ? "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                  : "border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-300"
                              }`}
                            >
                              {isHighPriority && <AlertTriangle className="h-3 w-3" />}
                              Triage: {item.priority}
                            </span>
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              Arrived {arrivalTime}
                            </span>
                            <span>
                              Reason: {item.triage?.chief_complaint || "—"}
                            </span>
                            {!item.has_active_grant && (
                              <button
                                type="button"
                                onClick={() => openCodeModal(item.patient_code || "")}
                                className="inline-flex cursor-pointer items-center gap-1 font-semibold text-amber-600 hover:underline dark:text-amber-400"
                              >
                                <KeyRound className="h-3 w-3" />
                                Request Consent
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 self-end sm:self-center">
                        {item.status === "waiting" && (
                          <Button
                            size="sm"
                            disabled={isCallingThis}
                            onClick={() => handleCallPatient(item.id)}
                            className={`h-8 rounded-xl text-xs font-bold ${
                              isHighPriority
                                ? "bg-amber-500 text-slate-950 hover:bg-amber-400"
                                : "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                            }`}
                          >
                            <PhoneCall className="mr-1 h-3.5 w-3.5" />
                            Call Next
                          </Button>
                        )}

                        {item.status === "in_progress" && (
                          <Button
                            size="sm"
                            disabled={isCallingThis}
                            onClick={() => handleCompleteVisit(item.id)}
                            className="h-8 rounded-xl bg-emerald-500 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                          >
                            <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                            Complete
                          </Button>
                        )}

                        {item.has_active_grant && (
                          <Link href={`/doctor/patients/${item.patient_id}`}>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 rounded-xl text-xs font-semibold"
                            >
                              Preview Brief
                            </Button>
                          </Link>
                        )}

                        {item.status !== "completed" && (
                          <button
                            type="button"
                            onClick={() => handleCancelVisit(item.id)}
                            disabled={isCallingThis}
                            className="cursor-pointer px-2 py-1 text-[11px] text-slate-400 hover:text-rose-500"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column (~30% = 3 cols): Chamber Insights & Quick Scan */}
        <aside className="space-y-4 xl:col-span-3">
          <h2 className="font-display text-sm font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            Chamber Insights &amp; Quick Scan
          </h2>

          {/* Scan Patient QR / Code Card */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              openCodeModal(quickScanCode);
            }}
            className="rounded-2xl border border-slate-200/80 bg-white/85 p-5 text-center dark:border-white/[0.08] dark:bg-[#0c1626]/90"
          >
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-500 shadow-[0_0_20px_rgba(16,185,129,0.15)]">
              <QrCode className="h-8 w-8" />
            </div>
            <h3 className="mt-3 font-display text-sm font-extrabold text-slate-900 dark:text-white">
              Scan Patient QR / Code
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Enter share code or scan QR to request patient record access.
            </p>
            <div className="mt-4 flex gap-2">
              <Input
                value={quickScanCode}
                onChange={(e) => setQuickScanCode(e.target.value.toUpperCase())}
                placeholder="CA-XXXX-XXXX"
                className="h-9 rounded-xl font-mono text-xs uppercase"
              />
              <Button
                type="submit"
                size="sm"
                className="h-9 shrink-0 rounded-xl bg-emerald-500 px-3 text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                Scan Code
              </Button>
            </div>
          </form>

          {/* ChronicAI Copilot Briefs Card */}
          <div className="rounded-2xl border border-slate-200/80 bg-white/85 p-5 dark:border-white/[0.08] dark:bg-[#0c1626]/90">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-400" />
              <h3 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                ChronicAI Copilot Briefs
              </h3>
            </div>
            <div className="mt-3 rounded-xl border border-dashed border-slate-200 p-4 text-center dark:border-white/10">
              <Activity className="mx-auto h-5 w-5 text-slate-400" />
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Click &ldquo;Preview Brief&rdquo; on any consented patient in the queue to open their AI pre-visit summary.
              </p>
            </div>
          </div>
        </aside>
      </section>

      {/* Modals */}
      <RegisterVisitModal
        isOpen={isRegisterModalOpen}
        onClose={() => setIsRegisterModalOpen(false)}
        doctorId={doctorId}
        clinics={clinics}
        onSuccess={fetchQueue}
      />

      <RequestAccessModal
        isOpen={isAccessModalOpen}
        onClose={() => setIsAccessModalOpen(false)}
        onSuccess={fetchQueue}
        initialCode={modalInitialCode}
      />
    </div>
  );
}

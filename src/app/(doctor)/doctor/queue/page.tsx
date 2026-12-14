"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
import {
  Check,
  CheckCircle2,
  Clock,
  FileText,
  KeyRound,
  PhoneCall,
  Play,
  Plus,
  QrCode,
  Search,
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

type QueueFilter = "all" | "waiting" | "in_progress" | "completed";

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
  const { doctorProfile } = useAuth();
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

  const doctorId = doctorProfile?.id || "";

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
  const inProgressItems = queue.filter((i) => i.status === "in_progress");
  const completedItems = queue.filter((i) => i.status === "completed");

  const currentConsultation = inProgressItems[0] || null;

  // Filtered queue list
  const filteredQueue = useMemo(() => {
    const byTab = queue.filter((item) => {
      if (filter === "all") return item.status !== "cancelled";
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

  const queueListItems =
    filter === "all"
      ? filteredQueue.filter((item) => item.id !== currentConsultation?.id)
      : filteredQueue;

  const openCodeModal = (prefill = "") => {
    setModalInitialCode(prefill.trim().toUpperCase());
    setIsAccessModalOpen(true);
  };

  const isCompletelyEmpty = !loading && !currentConsultation && queueListItems.length === 0;

  return (
    <div className="w-full space-y-5">
      {/* 1. Header */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-[1.65rem]">
          Live queue
        </h1>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setIsRegisterModalOpen(true)}
            className="h-9 rounded-xl border-slate-200/80 text-xs font-semibold dark:border-white/10"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            Add patient
          </Button>
          <Button
            size="sm"
            onClick={handleCallNext}
            disabled={waitingItems.length === 0 || actionLoadingId !== null}
            className="h-9 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 shadow-[0_0_18px_rgba(16,185,129,0.28)] hover:bg-emerald-400 disabled:opacity-50"
          >
            <Play className="mr-1.5 h-3.5 w-3.5 fill-current" />
            {nextWaitingPatient
              ? `Call next (#${String(nextWaitingPatient.serial_number).padStart(2, "0")})`
              : "Call next"}
          </Button>
        </div>
      </header>

      {/* 2. Four Stat Cards (4 -> 2 -> 1) */}
      <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {/* Waiting */}
        <div className="rounded-2xl border border-slate-200/80 bg-white/85 p-4 dark:border-white/[0.08] dark:bg-[#0c1626]/90">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Waiting
          </span>
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
              {loading ? "—" : waitingItems.length}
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

        {/* With doctor */}
        <div className="rounded-2xl border border-emerald-500/35 bg-emerald-50/60 p-4 dark:bg-emerald-950/25">
          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            With doctor
          </span>
          <div className="mt-2 flex items-center justify-between">
            <span className="font-display text-2xl font-extrabold text-emerald-800 dark:text-emerald-200">
              {loading ? "—" : inProgressItems.length}
            </span>
            {inProgressItems.length > 0 && (
              <span className="relative flex h-3 w-3">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-400" />
              </span>
            )}
          </div>
        </div>

        {/* Seen */}
        <div className="rounded-2xl border border-slate-200/80 bg-white/85 p-4 dark:border-white/[0.08] dark:bg-[#0c1626]/90">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Seen
              </span>
              <div className="mt-2">
                <span className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
                  {loading ? "—" : completedItems.length}
                </span>
              </div>
            </div>
            {completedItems.length > 0 && (
              <ProgressRing
                value={completedItems.length}
                max={Math.max(activeItems.length, 1)}
              />
            )}
          </div>
        </div>

        {/* Total today */}
        <div className="rounded-2xl border border-slate-200/80 bg-white/85 p-4 dark:border-white/[0.08] dark:bg-[#0c1626]/90">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Total today
              </span>
              <div className="mt-2">
                <span className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
                  {loading ? "—" : activeItems.length}
                </span>
              </div>
            </div>
            {activeItems.length > 0 && <MiniSparkline />}
          </div>
        </div>
      </section>

      {/* 3. Filter Pills + Search */}
      <section className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between border-b border-slate-200/80 dark:border-white/[0.08] pb-3.5">
        <div className="flex items-center gap-2 overflow-x-auto">
          {[
            { id: "all" as const, label: `All (${activeItems.length})` },
            { id: "waiting" as const, label: `Waiting (${waitingItems.length})` },
            { id: "in_progress" as const, label: `In progress (${inProgressItems.length})` },
            { id: "completed" as const, label: `Done (${completedItems.length})` },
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

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <Input
            ref={searchInputRef}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search queue"
            className="h-9 rounded-xl border-slate-200/80 bg-white/80 pl-8 pr-11 text-xs dark:border-white/10 dark:bg-[#0c1626]"
          />
          <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-400">
            ⌘K
          </kbd>
        </div>
      </section>

      {/* 4. Two Columns (~2.3:1) */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-10">
        {/* Left Column (~70% = 7 cols) */}
        <div className="space-y-4 xl:col-span-7">
          {loading ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-20 animate-pulse rounded-2xl border border-slate-200/80 bg-white/70 dark:border-white/[0.08] dark:bg-[#0c1626]/70"
                />
              ))}
            </div>
          ) : isCompletelyEmpty ? (
            <div className="rounded-2xl border border-slate-200/80 bg-white/85 p-8 dark:border-white/[0.08] dark:bg-[#0c1626]/90">
              <EmptyState
                icon={Users}
                title="No patients yet"
                description="Add a patient to start today's queue."
                actionLabel="Add patient"
                onAction={() => setIsRegisterModalOpen(true)}
              />
            </div>
          ) : (
            <>
              {/* Active patient with doctor */}
              {currentConsultation && (
                <div className="rounded-2xl border border-emerald-500/45 bg-emerald-50/75 p-5 shadow-[0_0_24px_rgba(16,185,129,0.12)] dark:bg-[#09231f]/90">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-emerald-600 dark:text-emerald-400">
                      With doctor • #{String(currentConsultation.serial_number).padStart(2, "0")}
                    </span>
                    <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                      {currentConsultation.priority}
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
                        Write prescription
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
                          View records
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
                      {actionLoadingId === currentConsultation.id ? "Saving..." : "Mark done"}
                    </Button>
                  </div>
                </div>
              )}

              {/* Queue Rows */}
              <div className="space-y-2.5">
                {queueListItems.map((item) => {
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
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 font-mono text-sm font-extrabold text-slate-900 dark:border-white/10 dark:bg-white/[0.04] dark:text-white">
                          #{String(item.serial_number).padStart(2, "0")}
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
                            {isHighPriority && (
                              <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">
                                {item.priority}
                              </span>
                            )}
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {arrivalTime}
                            </span>
                            {item.triage?.chief_complaint && (
                              <span>{item.triage.chief_complaint}</span>
                            )}
                            {!item.has_active_grant && (
                              <button
                                type="button"
                                onClick={() => openCodeModal(item.patient_code || "")}
                                className="inline-flex cursor-pointer items-center gap-1 font-semibold text-amber-600 hover:underline dark:text-amber-400"
                              >
                                <KeyRound className="h-3 w-3" />
                                Request access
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
                            Call next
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
                            Mark done
                          </Button>
                        )}

                        {item.has_active_grant && (
                          <Link href={`/doctor/patients/${item.patient_id}`}>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 rounded-xl text-xs font-semibold"
                            >
                              View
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
            </>
          )}
        </div>

        {/* Right Column (~30% = 3 cols): Open a patient record */}
        <aside className="xl:col-span-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              openCodeModal(quickScanCode);
            }}
            className="rounded-2xl border border-slate-200/80 bg-white/85 p-5 text-center dark:border-white/[0.08] dark:bg-[#0c1626]/90"
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-500/35 bg-emerald-500/10 text-emerald-500 shadow-[0_0_20px_rgba(16,185,129,0.15)]">
              <QrCode className="h-7 w-7" />
            </div>
            <h2 className="mt-3 font-display text-sm font-extrabold text-slate-900 dark:text-white">
              Open a patient record
            </h2>
            <div className="mt-4 flex gap-2">
              <Input
                value={quickScanCode}
                onChange={(e) => setQuickScanCode(e.target.value.toUpperCase())}
                placeholder="Patient code"
                className="h-9 rounded-xl font-mono text-xs uppercase"
              />
              <Button
                type="submit"
                size="sm"
                className="h-9 shrink-0 rounded-xl bg-emerald-500 px-3 text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                Open record
              </Button>
            </div>
          </form>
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

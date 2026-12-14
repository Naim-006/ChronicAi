"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowRight,
  Bell,
  CalendarClock,
  CheckCircle2,
  Clock,
  Edit3,
  FileText,
  FolderHeart,
  KeyRound,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  UserCheck,
  Users,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RequestAccessModal } from "@/components/doctor/RequestAccessModal";
import {
  getAuthorizedPatients,
  getDoctorClinics,
  getClinicQueue,
  updateVisitTokenStatus,
  AuthorizedPatientRecord,
  QueueItem,
} from "@/lib/supabase/services/queue";
import {
  getDoctorConsultations,
  getDoctorFollowUps,
  DetailedConsultation,
  DetailedFollowUp,
} from "@/lib/supabase/services/consultation";

function SemicircleProgress({ value, max }: { value: number; max: number }) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const radius = 26;
  const circumference = Math.PI * radius;
  const dashOffset = circumference * (1 - ratio);

  return (
    <svg viewBox="0 0 64 36" className="h-10 w-16 shrink-0" aria-hidden="true">
      <path
        d="M 6 32 A 26 26 0 0 1 58 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="5.5"
        strokeLinecap="round"
        className="text-slate-200 dark:text-white/10"
      />
      <path
        d="M 6 32 A 26 26 0 0 1 58 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="5.5"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={dashOffset}
        className="text-emerald-500 transition-all duration-500"
      />
    </svg>
  );
}

export default function DoctorDashboardPage() {
  const router = useRouter();
  const { user, profile, doctorProfile, isDoctor } = useAuth();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);
  const [modalInitialCode, setModalInitialCode] = useState("");
  const [quickCodeInput, setQuickCodeInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [currentTime, setCurrentTime] = useState<string>("");

  const [recentPatients, setRecentPatients] = useState<AuthorizedPatientRecord[]>([]);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [consultations, setConsultations] = useState<DetailedConsultation[]>([]);
  const [followUps, setFollowUps] = useState<DetailedFollowUp[]>([]);
  const [loading, setLoading] = useState(true);
  const [completingId, setCompletingId] = useState<string | null>(null);

  const rawName =
    doctorProfile?.full_name ||
    profile?.full_name ||
    user?.user_metadata?.full_name ||
    "Doctor";
  const displayName = /^dr\.?\s/i.test(rawName) ? rawName : `Dr. ${rawName}`;
  const specialty = doctorProfile?.specialty || "General Physician";
  const bmdcNo = doctorProfile?.bmdc_number || "Verified BMDC";

  // Live clock for top header
  useEffect(() => {
    const updateClock = () => {
      setCurrentTime(
        new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 30000);
    return () => clearInterval(timer);
  }, []);

  // Cmd/Ctrl+K shortcut for header search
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

  const fetchDashboardData = useCallback(async () => {
    if (!doctorProfile?.id) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const [patientsRes, clinicsRes, consultsRes, followUpsRes] = await Promise.all([
        getAuthorizedPatients(doctorProfile.id, ""),
        getDoctorClinics(),
        getDoctorConsultations(doctorProfile.id),
        getDoctorFollowUps(doctorProfile.id),
      ]);

      setRecentPatients(patientsRes);
      setConsultations(consultsRes);
      setFollowUps(followUpsRes);

      if (clinicsRes.length > 0) {
        const queueRes = await getClinicQueue(clinicsRes[0].id);
        setQueue(queueRes);
      } else {
        setQueue([]);
      }
    } finally {
      setLoading(false);
    }
  }, [doctorProfile?.id]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const handleOpenCodeModal = (prefill = "") => {
    setModalInitialCode(prefill.trim().toUpperCase());
    setIsAccessModalOpen(true);
  };

  const handleBannerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleOpenCodeModal(quickCodeInput);
  };

  const handleCompleteConsultation = async (tokenId: string) => {
    try {
      setCompletingId(tokenId);
      const ok = await updateVisitTokenStatus(tokenId, "completed");
      if (ok) {
        await fetchDashboardData();
      }
    } finally {
      setCompletingId(null);
    }
  };

  // Derived real metrics (no hardcoded numbers)
  const activeQueue = queue.filter((q) => q.status !== "cancelled");
  const waitingQueue = activeQueue.filter((q) => q.status === "waiting");
  const inProgressPatient = activeQueue.find((q) => q.status === "in_progress") || null;
  const completedQueueCount = activeQueue.filter((q) => q.status === "completed").length;

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayConsultations = consultations.filter(
    (c) => c.created_at?.slice(0, 10) === todayStr
  ).length;

  const scheduledFollowUps = followUps.filter((f) => f.status === "scheduled");
  const overdueFollowUps = scheduledFollowUps.filter((f) => f.scheduled_date < todayStr).length;
  const dueTodayOrSoon = scheduledFollowUps.length - overdueFollowUps;

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredPatients = normalizedQuery
    ? recentPatients.filter(
        (p) =>
          p.patient_name.toLowerCase().includes(normalizedQuery) ||
          p.patient_code.toLowerCase().includes(normalizedQuery)
      )
    : recentPatients;

  const filteredWaiting = normalizedQuery
    ? waitingQueue.filter(
        (q) =>
          (q.patient_name || "").toLowerCase().includes(normalizedQuery) ||
          (q.patient_code || "").toLowerCase().includes(normalizedQuery) ||
          String(q.triage?.chief_complaint || "").toLowerCase().includes(normalizedQuery)
      )
    : waitingQueue;

  return (
    <div className="w-full space-y-5">
      {/* 1. Top Header */}
      <header className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-[1.65rem]">
              Welcome back, {displayName}
            </h1>
            <Link href="/doctor/profile">
              <Button
                variant="outline"
                size="sm"
                className="h-7 rounded-full border-slate-200/80 px-3 text-[11px] font-semibold dark:border-white/10 dark:bg-white/[0.04]"
              >
                <Edit3 className="mr-1 h-3 w-3" />
                Edit Profile &amp; BMDC
              </Button>
            </Link>
          </div>

          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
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
          </p>
        </div>

        {/* Right Header Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (searchQuery.trim()) {
                router.push("/doctor/patients");
              }
            }}
            className="relative flex-1 sm:flex-initial sm:w-64"
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <Input
              ref={searchInputRef}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search patients, code, Rx..."
              className="h-9 rounded-xl border-slate-200/80 bg-white/80 pl-8 pr-11 text-xs dark:border-white/10 dark:bg-[#0c1626]"
            />
            <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:border-white/10 dark:bg-white/[0.06] dark:text-slate-400">
              ⌘K
            </kbd>
          </form>

          <button
            type="button"
            disabled
            title="Coming soon"
            className="inline-flex h-9 cursor-not-allowed items-center gap-1.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-700 opacity-80 dark:text-emerald-300"
          >
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            In-Clinic • Available
          </button>

          <button
            type="button"
            disabled
            title="Coming soon"
            aria-label="Notifications (Coming soon)"
            className="inline-flex h-9 w-9 cursor-not-allowed items-center justify-center rounded-xl border border-slate-200/80 bg-white/80 text-slate-500 opacity-75 dark:border-white/10 dark:bg-[#0c1626] dark:text-slate-400"
          >
            <Bell className="h-4 w-4" />
          </button>

          <div className="hidden sm:inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/80 px-3 font-mono text-xs font-semibold text-slate-700 dark:border-white/10 dark:bg-[#0c1626] dark:text-slate-200">
            <Clock className="h-3.5 w-3.5 text-slate-400" />
            <span>{currentTime || "—"}</span>
          </div>

          <Link href="/doctor/consultations">
            <Button
              size="sm"
              className="h-9 rounded-xl bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 shadow-[0_0_18px_rgba(16,185,129,0.28)] hover:bg-emerald-400"
            >
              <Plus className="mr-1 h-3.5 w-3.5" />
              New Consultation
            </Button>
          </Link>
        </div>
      </header>

      {/* 2. Four Stat Cards Row (4 -> 2 -> 1) */}
      <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {/* Card 1: Live Queue Status */}
        <Link
          href="/doctor/queue"
          className="group rounded-2xl border border-slate-200/80 bg-white/85 p-4 transition-all hover:border-emerald-500/40 dark:border-white/[0.08] dark:bg-[#0c1626]/90"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <Activity className="h-3.5 w-3.5 text-emerald-500" />
              Live Queue Status
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Live
            </span>
          </div>
          <p className="mt-3 font-display text-2xl font-extrabold text-slate-900 dark:text-white">
            {loading ? "—" : `${activeQueue.length} Patients`}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {waitingQueue.length} Waiting • {inProgressPatient ? 1 : 0} In Chamber •{" "}
            {completedQueueCount} Seen
          </p>
        </Link>

        {/* Card 2: Today's Consultations */}
        <Link
          href="/doctor/consultations"
          className="group rounded-2xl border border-slate-200/80 bg-white/85 p-4 transition-all hover:border-emerald-500/40 dark:border-white/[0.08] dark:bg-[#0c1626]/90"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <Users className="h-3.5 w-3.5 text-teal-500" />
              Today&apos;s Consultations
            </span>
          </div>
          <div className="mt-2 flex items-end justify-between gap-2">
            <div>
              <p className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
                {loading
                  ? "—"
                  : `${todayConsultations}${
                      activeQueue.length > 0 ? ` / ${activeQueue.length}` : ""
                    }`}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {consultations.length} total recorded
              </p>
            </div>
            <SemicircleProgress
              value={todayConsultations}
              max={Math.max(activeQueue.length, todayConsultations, 1)}
            />
          </div>
        </Link>

        {/* Card 3: Follow-ups Due */}
        <Link
          href="/doctor/follow-ups"
          className="group rounded-2xl border border-slate-200/80 bg-white/85 p-4 transition-all hover:border-amber-500/40 dark:border-white/[0.08] dark:bg-[#0c1626]/90"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <CalendarClock className="h-3.5 w-3.5 text-amber-500" />
              Follow-ups Due
            </span>
          </div>
          <p className="mt-3 font-display text-2xl font-extrabold text-slate-900 dark:text-white">
            {loading ? "—" : `${scheduledFollowUps.length} Scheduled`}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {overdueFollowUps} overdue | {dueTodayOrSoon} upcoming
          </p>
        </Link>

        {/* Card 4: AI Health Insights */}
        <div className="rounded-2xl border border-slate-200/80 bg-white/85 p-4 dark:border-white/[0.08] dark:bg-[#0c1626]/90">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
              AI Health Insights
            </span>
          </div>
          <p className="mt-3 font-display text-2xl font-extrabold text-slate-900 dark:text-white">
            —
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Open a patient record for AI pre-visit brief
          </p>
        </div>
      </section>

      {/* 3. Full-width QR Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-emerald-500/40 bg-gradient-to-r from-emerald-50/90 via-teal-50/70 to-emerald-50/90 p-5 shadow-[0_0_28px_rgba(16,185,129,0.12)] dark:from-[#08221e]/90 dark:via-[#0b2628]/90 dark:to-[#081d22]/90">
        {/* Dotted background */}
        <div
          className="pointer-events-none absolute inset-0 opacity-30 dark:opacity-25"
          style={{
            backgroundImage:
              "radial-gradient(rgba(16, 185, 129, 0.45) 1px, transparent 1px)",
            backgroundSize: "14px 14px",
          }}
        />

        <form
          onSubmit={handleBannerSubmit}
          className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"
        >
          <div className="flex items-start gap-3.5 sm:items-center">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-emerald-500/35 bg-emerald-500/15 text-emerald-600 shadow-[0_0_16px_rgba(16,185,129,0.2)] dark:text-emerald-300">
              <QrCode className="h-6 w-6" />
            </span>
            <div>
              <h2 className="font-display text-base font-extrabold text-slate-900 dark:text-white sm:text-lg">
                Scan QR or Enter Patient Code
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300/80">
                Instantly unlock and request patient medical records using their ChronicAI share code.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <Input
              value={quickCodeInput}
              onChange={(e) => setQuickCodeInput(e.target.value.toUpperCase())}
              placeholder="Enter patient code (CA-XXXX-XXXX)"
              className="h-10 w-full rounded-xl border-emerald-500/30 bg-white/90 font-mono text-xs uppercase tracking-wider sm:w-60 dark:bg-[#07131a]/90 dark:text-white"
            />
            <Button
              type="submit"
              className="h-10 shrink-0 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 shadow-[0_0_18px_rgba(16,185,129,0.3)] hover:bg-emerald-400"
            >
              <KeyRound className="mr-1.5 h-3.5 w-3.5" />
              Scan QR / Enter Code
            </Button>
            <button
              type="button"
              onClick={() => handleOpenCodeModal(quickCodeInput)}
              title="Open QR Scanner"
              className="hidden sm:flex h-14 w-14 shrink-0 cursor-pointer flex-col items-center justify-center rounded-xl border border-emerald-500/30 bg-white/80 text-emerald-700 transition-colors hover:border-emerald-400 dark:bg-[#07131a]/90 dark:text-emerald-300"
            >
              <QrCode className="h-6 w-6" />
              <span className="mt-0.5 text-[8px] font-bold uppercase tracking-wider">
                Ready
              </span>
            </button>
          </div>
        </form>
      </section>

      {/* 4. Two Columns (2:1) */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        {/* Left Column (2/3): Live Chamber Queue */}
        <div className="xl:col-span-2 rounded-2xl border border-slate-200/80 bg-white/85 p-5 dark:border-white/[0.08] dark:bg-[#0c1626]/90">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                Live Chamber Queue
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {activeQueue.length} Patients in Chamber • {waitingQueue.length} Waiting
              </p>
            </div>
            <Link
              href="/doctor/queue"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
            >
              Open Queue
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Highlighted Currently in Chamber Card */}
          <div className="mt-4">
            {inProgressPatient ? (
              <div className="rounded-2xl border border-emerald-500/40 bg-emerald-50/70 p-4 shadow-[0_0_20px_rgba(16,185,129,0.1)] dark:bg-emerald-950/25">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-emerald-600 dark:text-emerald-400">
                    Currently in Chamber
                  </span>
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                    Serial #{String(inProgressPatient.serial_number).padStart(2, "0")}
                  </span>
                </div>

                <h3 className="mt-1.5 font-display text-lg font-extrabold text-slate-900 dark:text-white">
                  {inProgressPatient.patient_name || "Patient"}
                </h3>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                  {inProgressPatient.triage?.chief_complaint ||
                    inProgressPatient.triage?.notes ||
                    `Priority: ${inProgressPatient.priority}`}
                </p>

                <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <span>BP —</span>
                  <span>•</span>
                  <span>Temp —</span>
                  <span>•</span>
                  <span>HR —</span>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Link
                    href={
                      inProgressPatient.patient_id
                        ? `/doctor/consultations?patientId=${inProgressPatient.patient_id}`
                        : "/doctor/consultations"
                    }
                  >
                    <Button
                      size="sm"
                      className="h-8 rounded-xl bg-emerald-500 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                    >
                      <Stethoscope className="mr-1.5 h-3.5 w-3.5" />
                      Write Prescription (Rx)
                    </Button>
                  </Link>
                  {inProgressPatient.patient_id && (
                    <Link href={`/doctor/patients/${inProgressPatient.patient_id}`}>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 rounded-xl text-xs font-semibold"
                      >
                        View Full EHR History
                      </Button>
                    </Link>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={completingId === inProgressPatient.id}
                    onClick={() => handleCompleteConsultation(inProgressPatient.id)}
                    className="h-8 rounded-xl text-xs font-semibold"
                  >
                    <CheckCircle2 className="mr-1.5 h-3.5 w-3.5 text-emerald-500" />
                    {completingId === inProgressPatient.id
                      ? "Completing..."
                      : "Complete Consultation"}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-4 text-center dark:border-white/10 dark:bg-white/[0.02]">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  No patient currently in chamber
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Call the next patient from the Live Queue to start a consultation.
                </p>
              </div>
            )}
          </div>

          {/* Waiting Queue List */}
          <div className="mt-4 space-y-2.5">
            {loading ? (
              <p className="py-6 text-center text-xs text-slate-400">
                Loading chamber queue...
              </p>
            ) : filteredWaiting.length === 0 ? (
              <div className="rounded-xl border border-slate-200/70 bg-slate-50/50 py-6 text-center dark:border-white/[0.06] dark:bg-white/[0.02]">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No patients waiting in the queue.
                </p>
              </div>
            ) : (
              filteredWaiting.slice(0, 5).map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 sm:flex-row sm:items-center dark:border-white/[0.07] dark:bg-[#091220]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-10 w-11 shrink-0 flex-col items-center justify-center rounded-xl border border-slate-200 bg-white font-mono dark:border-white/10 dark:bg-white/[0.04]">
                      <span className="text-[9px] uppercase text-slate-400">Serial</span>
                      <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                        #{String(item.serial_number).padStart(2, "0")}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                        {item.patient_name || "Patient"}
                      </p>
                      <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {item.triage?.chief_complaint || item.patient_code || `Priority: ${item.priority}`}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex w-fit shrink-0 items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-300">
                    Waiting
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right Column (1/3): Recent Patients + Assistant Insights */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white/85 p-5 dark:border-white/[0.08] dark:bg-[#0c1626]/90">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  Recent Patients
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Granted access to medical records
                </p>
              </div>
              <Link
                href="/doctor/patients"
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
              >
                Full History
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-4 space-y-2.5">
              {loading ? (
                <p className="py-6 text-center text-xs text-slate-400">
                  Loading recent patients...
                </p>
              ) : filteredPatients.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-200 py-8 text-center dark:border-white/10">
                  <FolderHeart className="h-7 w-7 text-slate-300 dark:text-slate-600" />
                  <p className="px-4 text-xs text-slate-500 dark:text-slate-400">
                    {searchQuery
                      ? `No authorized patients matching "${searchQuery}".`
                      : "No authorized patients yet. Scan a patient's QR code to get started."}
                  </p>
                </div>
              ) : (
                filteredPatients.slice(0, 4).map((p) => (
                  <div
                    key={p.patient_id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-white/[0.07] dark:bg-[#091220]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                        <UserCheck className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                          {p.patient_name}
                        </p>
                        <p className="truncate font-mono text-[10px] text-slate-400">
                          {p.patient_code}
                        </p>
                      </div>
                    </div>
                    <Link href={`/doctor/patients/${p.patient_id}`}>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 shrink-0 rounded-lg px-2.5 text-[11px] font-semibold"
                      >
                        View Record
                        <ArrowRight className="ml-1 h-3 w-3" />
                      </Button>
                    </Link>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* ChronicAI Assistant • Insights */}
          <div className="rounded-2xl border border-emerald-500/25 bg-emerald-50/50 p-4 dark:bg-emerald-950/20">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <FileText className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
                  ChronicAI Assistant • Insights
                </h3>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300/80">
                  Open any authorized patient record to generate a structured AI Pre-Visit Brief, lab summary, and drug-interaction check.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <RequestAccessModal
        isOpen={isAccessModalOpen}
        onClose={() => setIsAccessModalOpen(false)}
        onSuccess={fetchDashboardData}
        initialCode={modalInitialCode}
      />
    </div>
  );
}

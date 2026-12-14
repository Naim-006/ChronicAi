"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Bell,
  ChevronDown,
  Clock,
  FileText,
  Filter,
  FolderHeart,
  KeyRound,
  MessageSquare,
  Search,
  Sparkles,
  Stethoscope,
  Users,
  X,
  Zap,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  getAuthorizedPatients,
  AuthorizedPatientRecord,
} from "@/lib/supabase/services/queue";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/EmptyState";
import { Skeleton } from "@/components/ui/skeleton";
import { RequestAccessModal } from "@/components/doctor/RequestAccessModal";

type DirectoryFilter = "all" | "active";

function getInitials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function getAgeFromDob(dob?: string | null): number | null {
  if (!dob) return null;
  const parsed = new Date(dob);
  if (Number.isNaN(parsed.getTime())) return null;
  const diff = Date.now() - parsed.getTime();
  return Math.max(0, Math.floor(diff / (365.25 * 24 * 60 * 60 * 1000)));
}

function getAccessStatus(expiresAt?: string | null) {
  if (!expiresAt) {
    return {
      dateLabel: "Persistent",
      badgeLabel: "Active",
      tone: "emerald" as const,
      isActive: true,
    };
  }
  const expDate = new Date(expiresAt);
  if (Number.isNaN(expDate.getTime())) {
    return {
      dateLabel: "—",
      badgeLabel: "Active",
      tone: "emerald" as const,
      isActive: true,
    };
  }
  const dateLabel = expDate.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const daysLeft = Math.ceil((expDate.getTime() - Date.now()) / 86400000);
  if (daysLeft <= 0) {
    return {
      dateLabel,
      badgeLabel: "Expired",
      tone: "rose" as const,
      isActive: false,
    };
  }
  if (daysLeft <= 30) {
    return {
      dateLabel,
      badgeLabel: `Expires in ${daysLeft}d`,
      tone: "amber" as const,
      isActive: true,
    };
  }
  return {
    dateLabel,
    badgeLabel: "Active",
    tone: "emerald" as const,
    isActive: true,
  };
}

function SelectedPatientPanel({
  patient,
  onCloseDrawer,
}: {
  patient: AuthorizedPatientRecord | null;
  onCloseDrawer?: () => void;
}) {
  if (!patient) {
    return (
      <div className="rounded-2xl border border-slate-200/80 bg-white/85 p-5 text-center dark:border-white/[0.08] dark:bg-[#0c1626]/90">
        <FolderHeart className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
        <p className="mt-2 text-xs font-bold text-slate-700 dark:text-slate-200">
          No patient selected
        </p>
        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
          Select a patient row from the directory to inspect details and quick actions.
        </p>
      </div>
    );
  }

  const age = getAgeFromDob(patient.date_of_birth);
  const metaParts = [
    age !== null ? `${age}${patient.sex ? patient.sex[0].toUpperCase() : "y"}` : patient.sex || null,
    patient.blood_group || null,
  ].filter(Boolean);

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white/85 p-5 dark:border-white/[0.08] dark:bg-[#0c1626]/90 space-y-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-extrabold text-slate-900 dark:text-white">
          Selected Patient: <span className="text-emerald-600 dark:text-emerald-400">{patient.patient_name}</span>
        </p>
        {onCloseDrawer && (
          <button
            type="button"
            onClick={onCloseDrawer}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white xl:hidden"
            aria-label="Close patient panel"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Patient Header */}
      <div className="flex items-center gap-3 rounded-xl border border-slate-200/70 bg-slate-50/70 p-3 dark:border-white/[0.06] dark:bg-[#091220]">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-xs font-extrabold text-white">
          {patient.avatar_url ? (
            <img
              src={patient.avatar_url}
              alt={patient.patient_name}
              className="h-full w-full object-cover"
            />
          ) : (
            getInitials(patient.patient_name)
          )}
        </div>
        <div className="min-w-0">
          <p className="truncate font-mono text-xs font-bold text-slate-900 dark:text-white">
            {patient.patient_code}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
            {metaParts.length > 0 ? metaParts.join(" • ") : "Demographics —"}
          </p>
          {patient.last_visit_date && (
            <p className="mt-0.5 text-[10px] text-slate-400">
              Last visit:{" "}
              {new Date(patient.last_visit_date).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
                year: "numeric",
              })}
            </p>
          )}
        </div>
      </div>

      {/* Vitals Grid */}
      <div>
        <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Vitals Summary
        </h4>
        <div className="grid grid-cols-2 gap-2">
          {[
            { label: "BP", value: "—" },
            { label: "HR", value: "—" },
            { label: "HbA1c", value: "—" },
            { label: "BMI", value: "—" },
          ].map((v) => (
            <div
              key={v.label}
              className="rounded-xl border border-slate-200/70 bg-slate-50/60 p-2.5 dark:border-white/[0.06] dark:bg-[#091220]"
            >
              <span className="text-[10px] font-semibold text-slate-400">{v.label}</span>
              <p className="mt-0.5 font-display text-sm font-extrabold text-slate-900 dark:text-white">
                {v.value}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* AI Clinical Pre-Visit Summary */}
      <div>
        <h4 className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          AI Clinical Pre-Visit Summary
        </h4>
        <div className="rounded-xl border border-dashed border-slate-200 p-3 text-[11px] leading-relaxed text-slate-500 dark:border-white/10 dark:text-slate-400">
          No cached brief yet. Open <strong className="text-slate-700 dark:text-slate-200">View Brief</strong> to generate a live AI pre-visit summary from this patient&apos;s longitudinal records.
        </div>
      </div>

      {/* Recommended Actions */}
      <div>
        <h4 className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Authorized Scopes
        </h4>
        <div className="flex flex-wrap gap-1.5">
          {patient.grant_scope && patient.grant_scope.length > 0 ? (
            patient.grant_scope.map((scope) => (
              <span
                key={scope}
                className="rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold capitalize text-emerald-700 dark:text-emerald-300"
              >
                {scope}
              </span>
            ))
          ) : (
            <span className="text-[11px] text-slate-400">—</span>
          )}
        </div>
      </div>

      {/* Quick Action Buttons */}
      <div className="space-y-2 pt-1">
        <div className="grid grid-cols-2 gap-2">
          <Link href={`/doctor/patients/${patient.patient_id}`}>
            <Button
              size="sm"
              className="h-9 w-full rounded-xl bg-emerald-500 text-xs font-bold text-slate-950 hover:bg-emerald-400"
            >
              <Sparkles className="mr-1 h-3.5 w-3.5" />
              View Brief
            </Button>
          </Link>
          <Link href={`/doctor/consultations?patientId=${patient.patient_id}`}>
            <Button
              size="sm"
              variant="outline"
              className="h-9 w-full rounded-xl text-xs font-semibold"
            >
              <Stethoscope className="mr-1 h-3.5 w-3.5" />
              Start Consult
            </Button>
          </Link>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled
          title="Coming soon"
          className="h-8 w-full cursor-not-allowed rounded-xl text-[11px] font-semibold opacity-70"
        >
          Request Lab Sync
        </Button>
      </div>
    </div>
  );
}

export default function DoctorPatientsPage() {
  const { doctorProfile } = useAuth();
  const [patients, setPatients] = useState<AuthorizedPatientRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<DirectoryFilter>("all");
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const doctorId = doctorProfile?.id || "";

  const fetchPatients = async () => {
    if (!doctorId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await getAuthorizedPatients(doctorId, searchQuery);
      setPatients(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (doctorId) {
      fetchPatients();
    }
  }, [doctorId, searchQuery]);

  // Keyboard shortcut: '/' focuses search input
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const activePatients = useMemo(
    () => patients.filter((p) => getAccessStatus(p.grant_expires_at).isActive),
    [patients]
  );

  const filteredPatients = useMemo(() => {
    return activeFilter === "active" ? activePatients : patients;
  }, [patients, activePatients, activeFilter]);

  // Select first row by default
  useEffect(() => {
    if (filteredPatients.length === 0) {
      setSelectedPatientId(null);
      return;
    }
    if (
      !selectedPatientId ||
      !filteredPatients.some((p) => p.patient_id === selectedPatientId)
    ) {
      setSelectedPatientId(filteredPatients[0].patient_id);
    }
  }, [filteredPatients, selectedPatientId]);

  const selectedPatient =
    filteredPatients.find((p) => p.patient_id === selectedPatientId) || null;

  return (
    <div className="w-full space-y-5">
      {/* 1. Header */}
      <header className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <p className="text-[11px] font-semibold text-slate-400">
            Care &amp; Records <span className="mx-1">/</span>{" "}
            <span className="text-emerald-600 dark:text-emerald-400">Patient Directory</span>
          </p>
          <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-[1.65rem]">
            Patient Directory &amp; Pre-Visit Briefs
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Access real-time longitudinal records, active consents, and AI pre-visit briefs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:w-52 sm:flex-initial">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search..."
              className="h-9 rounded-xl border-slate-200/80 bg-white/80 pl-8 text-xs dark:border-white/10 dark:bg-[#0c1626]"
            />
          </div>

          <button
            type="button"
            disabled
            title="Coming soon"
            aria-label="Notifications (Coming soon)"
            className="inline-flex h-9 w-9 cursor-not-allowed items-center justify-center rounded-xl border border-slate-200/80 bg-white/80 text-slate-400 opacity-75 dark:border-white/10 dark:bg-[#0c1626]"
          >
            <Bell className="h-4 w-4" />
          </button>

          <button
            type="button"
            disabled
            title="Coming soon"
            aria-label="Messages (Coming soon)"
            className="inline-flex h-9 w-9 cursor-not-allowed items-center justify-center rounded-xl border border-slate-200/80 bg-white/80 text-slate-400 opacity-75 dark:border-white/10 dark:bg-[#0c1626]"
          >
            <MessageSquare className="h-4 w-4" />
          </button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled
            title="Coming soon"
            className="h-9 cursor-not-allowed rounded-xl text-xs font-semibold opacity-75"
          >
            <Zap className="mr-1 h-3.5 w-3.5" />
            Quick Actions
            <ChevronDown className="ml-1 h-3 w-3" />
          </Button>

          <Button
            size="sm"
            onClick={() => setIsModalOpen(true)}
            className="h-9 rounded-xl bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 shadow-[0_0_18px_rgba(16,185,129,0.28)] hover:bg-emerald-400"
          >
            <KeyRound className="mr-1.5 h-3.5 w-3.5" />
            Request Patient Access
          </Button>
        </div>
      </header>

      {/* 2. Four Stat Cards (4 -> 2 -> 1) */}
      <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white/85 p-4 dark:border-white/[0.08] dark:bg-[#0c1626]/90">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <Users className="h-3.5 w-3.5 text-emerald-500" />
            Authorized Patients
          </span>
          <p className="mt-3 font-display text-2xl font-extrabold text-slate-900 dark:text-white">
            {loading ? "—" : patients.length}
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {activePatients.length} active consent grants
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white/85 p-4 dark:border-white/[0.08] dark:bg-[#0c1626]/90">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <FileText className="h-3.5 w-3.5 text-teal-500" />
            AI Pre-Visit Briefs
          </span>
          <p className="mt-3 font-display text-2xl font-extrabold text-slate-900 dark:text-white">
            —
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Select a patient &amp; click View Brief
          </p>
        </div>

        <Link
          href="/doctor/queue"
          className="rounded-2xl border border-slate-200/80 bg-white/85 p-4 transition-colors hover:border-emerald-500/40 dark:border-white/[0.08] dark:bg-[#0c1626]/90"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <Activity className="h-3.5 w-3.5 text-emerald-500" />
              Live Queue
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
              Live
            </span>
          </div>
          <p className="mt-3 font-display text-2xl font-extrabold text-slate-900 dark:text-white">
            —
          </p>
          <p className="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400">
            Open Live Queue →
          </p>
        </Link>

        <div className="rounded-2xl border border-slate-200/80 bg-white/85 p-4 dark:border-white/[0.08] dark:bg-[#0c1626]/90">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <Clock className="h-3.5 w-3.5 text-amber-500" />
            Access Pending
          </span>
          <p className="mt-3 font-display text-2xl font-extrabold text-slate-900 dark:text-white">
            —
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            View pending requests in Request Access
          </p>
        </div>
      </section>

      {/* 3. Search & Filter Panel */}
      <section className="rounded-2xl border border-slate-200/80 bg-white/85 p-4 dark:border-white/[0.08] dark:bg-[#0c1626]/90 space-y-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              ref={searchInputRef}
              placeholder="Search by Patient Code (e.g. CA-XXXX-XXXX) or name... (Press '/' to focus)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-10 rounded-xl border-slate-200/80 bg-slate-50/70 pl-10 pr-16 text-xs dark:border-white/10 dark:bg-[#091220]"
            />
            <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-400 sm:inline-block dark:border-white/10 dark:bg-white/[0.06]">
              Press /
            </kbd>
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            disabled
            title="Coming soon"
            className="h-10 w-10 shrink-0 cursor-not-allowed rounded-xl opacity-70"
          >
            <Filter className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveFilter("all")}
              className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition-all ${
                activeFilter === "all"
                  ? "bg-emerald-500 text-slate-950 shadow-[0_0_12px_rgba(16,185,129,0.25)]"
                  : "border border-slate-200/80 bg-white/70 text-slate-600 hover:bg-slate-100 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-300"
              }`}
            >
              All Patients ({patients.length})
            </button>

            <button
              type="button"
              onClick={() => setActiveFilter("active")}
              className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition-all ${
                activeFilter === "active"
                  ? "bg-emerald-500 text-slate-950 shadow-[0_0_12px_rgba(16,185,129,0.25)]"
                  : "border border-slate-200/80 bg-white/70 text-slate-600 hover:bg-slate-100 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-300"
              }`}
            >
              Active Access ({activePatients.length})
            </button>

            {["AI Flagged", "Live Queue", "Pending Access", "Chronic Care"].map((label) => (
              <button
                key={label}
                type="button"
                disabled
                title="Coming soon"
                className="cursor-not-allowed rounded-full border border-slate-200/60 bg-slate-100/60 px-3 py-1 text-xs font-medium text-slate-400 opacity-60 dark:border-white/[0.05] dark:bg-white/[0.02] dark:text-slate-500"
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 4 & 5. Main Table + Right Inspector */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Patient Table (8/12) */}
        <div className="xl:col-span-8">
          {loading ? (
            <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-white/85 p-5 dark:border-white/[0.08] dark:bg-[#0c1626]/90">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="flex items-center gap-3">
                  <Skeleton className="h-10 w-10 rounded-full" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-3 w-28" />
                  </div>
                  <Skeleton className="h-8 w-24 rounded-xl" />
                </div>
              ))}
            </div>
          ) : filteredPatients.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/80 bg-white/85 p-8 dark:border-white/[0.08] dark:bg-[#0c1626]/90">
              <EmptyState
                icon={FolderHeart}
                title={
                  searchQuery ? "No Authorized Patients Match Query" : "No Authorized Patients Yet"
                }
                description={
                  searchQuery
                    ? `No patient records found matching "${searchQuery}". Enter a patient code to send an access request.`
                    : "Doctors only see clinical data for patients who have approved an access request. Enter a permanent patient code to request access."
                }
                actionLabel="Request Access by Patient Code"
                onAction={() => setIsModalOpen(true)}
              />
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/85 dark:border-white/[0.08] dark:bg-[#0c1626]/90">
              <table className="w-full min-w-[740px] text-left text-xs">
                <thead className="border-b border-slate-200/80 bg-slate-50/70 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:border-white/[0.08] dark:bg-white/[0.02] dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Patient Name &amp; Info</th>
                    <th className="px-4 py-3">Patient Code</th>
                    <th className="px-4 py-3">Access Status</th>
                    <th className="px-4 py-3">AI Brief Preview</th>
                    <th className="px-4 py-3">Risk</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                  {filteredPatients.map((patient) => {
                    const isSelected = patient.patient_id === selectedPatientId;
                    const access = getAccessStatus(patient.grant_expires_at);
                    const age = getAgeFromDob(patient.date_of_birth);
                    const subInfo = [
                      age !== null ? `${age}${patient.sex ? patient.sex[0].toUpperCase() : "y"}` : patient.sex || null,
                      patient.blood_group || null,
                    ]
                      .filter(Boolean)
                      .join(" • ");

                    return (
                      <tr
                        key={patient.patient_id}
                        onClick={() => {
                          setSelectedPatientId(patient.patient_id);
                          setMobileDrawerOpen(true);
                        }}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-emerald-50/70 dark:bg-emerald-950/25"
                            : "hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                        }`}
                      >
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-[11px] font-extrabold text-white">
                              {patient.avatar_url ? (
                                <img
                                  src={patient.avatar_url}
                                  alt={patient.patient_name}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                getInitials(patient.patient_name)
                              )}
                            </div>
                            <div>
                              <p className="font-bold text-slate-900 dark:text-white">
                                {patient.patient_name}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {subInfo || "—"}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3.5 font-mono text-slate-600 dark:text-slate-300">
                          {patient.patient_code}
                        </td>

                        <td className="px-4 py-3.5">
                          <p className="text-slate-700 dark:text-slate-200">{access.dateLabel}</p>
                          <span
                            className={`text-[10px] font-bold ${
                              access.tone === "rose"
                                ? "text-rose-500"
                                : access.tone === "amber"
                                ? "text-amber-500"
                                : "text-emerald-500"
                            }`}
                          >
                            {access.badgeLabel}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 text-[11px] text-slate-400">
                          No data yet
                        </td>

                        <td className="px-4 py-3.5 text-[11px] text-slate-400">—</td>

                        <td
                          className="px-4 py-3.5 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex flex-col items-end gap-1.5 sm:flex-row sm:items-center">
                            <Link href={`/doctor/patients/${patient.patient_id}`}>
                              <Button
                                size="sm"
                                className="h-7 rounded-lg bg-emerald-500 px-2.5 text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
                              >
                                View Brief
                              </Button>
                            </Link>
                            <Link href={`/doctor/patients/${patient.patient_id}`}>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 rounded-lg px-2.5 text-[11px] font-semibold"
                              >
                                Open EHR
                                <ArrowRight className="ml-1 h-3 w-3" />
                              </Button>
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Desktop Right Inspector (4/12) */}
        <aside className="hidden xl:block xl:col-span-4">
          <SelectedPatientPanel patient={selectedPatient} />
        </aside>
      </section>

      {/* Mobile / Tablet Slide-over Drawer for Selected Patient */}
      {mobileDrawerOpen && selectedPatient && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs xl:hidden">
          <div className="h-full w-full max-w-md overflow-y-auto bg-slate-50 p-4 dark:bg-[#070d18]">
            <SelectedPatientPanel
              patient={selectedPatient}
              onCloseDrawer={() => setMobileDrawerOpen(false)}
            />
          </div>
        </div>
      )}

      <RequestAccessModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={fetchPatients}
      />
    </div>
  );
}

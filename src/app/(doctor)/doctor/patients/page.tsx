"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FolderHeart,
  KeyRound,
  Search,
  Stethoscope,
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
    };
  }
  const expDate = new Date(expiresAt);
  if (Number.isNaN(expDate.getTime())) {
    return {
      dateLabel: "—",
      badgeLabel: "Active",
      tone: "emerald" as const,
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
    };
  }
  if (daysLeft <= 7) {
    return {
      dateLabel,
      badgeLabel: `Expires in ${daysLeft}d`,
      tone: "amber" as const,
    };
  }
  return {
    dateLabel,
    badgeLabel: "Active",
    tone: "emerald" as const,
  };
}

export default function DoctorPatientsPage() {
  const router = useRouter();
  const { doctorProfile } = useAuth();
  const [patients, setPatients] = useState<AuthorizedPatientRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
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

  return (
    <div className="w-full space-y-5">
      {/* Header */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-[1.65rem]">
            Patients
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Patients who shared their records with you.
          </p>
        </div>

        <Button
          size="sm"
          onClick={() => setIsModalOpen(true)}
          className="h-9 w-fit rounded-xl bg-emerald-500 px-3.5 text-xs font-bold text-slate-950 shadow-[0_0_18px_rgba(16,185,129,0.28)] hover:bg-emerald-400"
        >
          <KeyRound className="mr-1.5 h-3.5 w-3.5" />
          Add patient
        </Button>
      </header>

      {/* Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input
          ref={searchInputRef}
          placeholder="Search patients"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="h-10 rounded-xl border-slate-200/80 bg-white/85 pl-10 pr-12 text-xs dark:border-white/[0.08] dark:bg-[#0c1626]/90"
        />
        <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-400 sm:inline-block dark:border-white/10 dark:bg-white/[0.06]">
          /
        </kbd>
      </div>

      {/* Full-Width Patient Table */}
      {loading ? (
        <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-white/85 p-5 dark:border-white/[0.08] dark:bg-[#0c1626]/90">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="h-9 w-9 rounded-full" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-3 w-28" />
              </div>
              <Skeleton className="h-8 w-24 rounded-xl" />
            </div>
          ))}
        </div>
      ) : patients.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white/85 p-8 dark:border-white/[0.08] dark:bg-[#0c1626]/90">
          <EmptyState
            icon={FolderHeart}
            title={searchQuery ? "No matching patients" : "No patients yet"}
            description={
              searchQuery
                ? `No patients match "${searchQuery}".`
                : "Enter a patient code to request access to their records."
            }
            actionLabel="Add patient"
            onAction={() => setIsModalOpen(true)}
          />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white/85 dark:border-white/[0.08] dark:bg-[#0c1626]/90">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead className="border-b border-slate-200/80 bg-slate-50/70 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:border-white/[0.08] dark:bg-white/[0.02] dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Access until</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
              {patients.map((patient) => {
                const access = getAccessStatus(patient.grant_expires_at);
                const age = getAgeFromDob(patient.date_of_birth);
                const subInfo = [
                  age !== null
                    ? `${age}${patient.sex ? patient.sex[0].toUpperCase() : "y"}`
                    : patient.sex || null,
                  patient.blood_group || null,
                ]
                  .filter(Boolean)
                  .join(" • ");

                return (
                  <tr
                    key={patient.patient_id}
                    onClick={() => router.push(`/doctor/patients/${patient.patient_id}`)}
                    className="cursor-pointer transition-colors hover:bg-slate-50/70 dark:hover:bg-white/[0.03]"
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
                          {subInfo && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {subInfo}
                            </p>
                          )}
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

                    <td
                      className="px-4 py-3.5 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-2">
                        <Link href={`/doctor/patients/${patient.patient_id}`}>
                          <Button
                            size="sm"
                            className="h-7 rounded-lg bg-emerald-500 px-3 text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
                          >
                            View
                          </Button>
                        </Link>
                        <Link href={`/doctor/consultations?patientId=${patient.patient_id}`}>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 rounded-lg px-2.5 text-[11px] font-semibold"
                          >
                            <Stethoscope className="mr-1 h-3 w-3" />
                            Prescribe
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

      <RequestAccessModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={fetchPatients}
      />
    </div>
  );
}

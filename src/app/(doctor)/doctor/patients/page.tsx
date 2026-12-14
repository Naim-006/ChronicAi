"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  FolderHeart,
  Search,
  KeyRound,
  ShieldCheck,
  Stethoscope,
  Calendar,
  Activity,
  Droplet,
  User,
  ArrowRight,
  Clock,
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

export default function DoctorPatientsPage() {
  const { doctorProfile } = useAuth();
  const [patients, setPatients] = useState<AuthorizedPatientRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const doctorId = doctorProfile?.id || "";

  const fetchPatients = async () => {
    if (!doctorId) return;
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
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-3 rounded-3xl border border-slate-200/80 bg-white/90 p-5 shadow-xs backdrop-blur-md dark:border-white/[0.08] dark:bg-slate-900/70 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              Patient Access History
            </h1>
            {!loading && (
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                {patients.length}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Authorized patients you can inspect. Open any record to view their pre-visit brief.
          </p>
        </div>

        <Button
          size="sm"
          onClick={() => setIsModalOpen(true)}
          className="cursor-pointer rounded-xl bg-emerald-600 text-xs font-bold text-white shadow-xs hover:bg-emerald-700"
        >
          <KeyRound className="mr-1.5 h-3.5 w-3.5" />
          Scan / Enter Code
        </Button>
      </div>

      {/* Keyboard-First Search Input */}
      <div className="relative max-w-lg">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
        <Input
          ref={searchInputRef}
          placeholder="Search by Patient Code (e.g. CA-XXXX-XXXX) or name... (Press '/' to focus)"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="pl-10 pr-14 h-11 rounded-2xl bg-white/90 dark:bg-card/90 shadow-xs border-slate-200/80 dark:border-white/[0.08]"
        />
        <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1">
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono font-bold text-slate-400 bg-slate-100 dark:bg-slate-800 rounded border border-slate-200 dark:border-slate-700">
            /
          </kbd>
        </div>
      </div>

      {/* Directory Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="p-5 rounded-3xl border border-slate-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-card/80 space-y-3"
            >
              <div className="flex items-center gap-3">
                <Skeleton className="h-12 w-12 rounded-2xl" />
                <div className="space-y-1.5 flex-1">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-24" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : patients.length === 0 ? (
        <div className="rounded-3xl border border-slate-200/80 dark:border-border/60 bg-white/80 dark:bg-card/80 p-8 backdrop-blur-md">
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
        <div className="overflow-x-auto rounded-3xl border border-slate-200/80 bg-white/95 shadow-xs dark:border-white/[0.08] dark:bg-slate-900/70">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:border-white/[0.08] dark:bg-slate-950/50 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3.5">Patient</th>
                <th className="px-5 py-3.5">Patient Code</th>
                <th className="px-5 py-3.5">Access Expires</th>
                <th className="px-5 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
              {patients.map((patient) => {
                const expDate = patient.grant_expires_at
                  ? new Date(patient.grant_expires_at).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })
                  : "Persistent";
                const ptInitials = patient.patient_name
                  .split(" ")
                  .map((n) => n[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase();

                return (
                  <tr
                    key={patient.patient_id}
                    className="transition-colors hover:bg-slate-50/80 dark:hover:bg-white/[0.02]"
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-emerald-100 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                          {patient.avatar_url ? (
                            <img
                              src={patient.avatar_url}
                              alt={patient.patient_name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            ptInitials || "PT"
                          )}
                        </span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {patient.patient_name}
                        </span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="rounded-lg border border-slate-200/80 bg-slate-50 px-2 py-1 font-mono text-[11px] font-semibold text-slate-600 dark:border-white/10 dark:bg-slate-800/80 dark:text-slate-300">
                        {patient.patient_code}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {expDate}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Link href={`/doctor/patients/${patient.patient_id}`}>
                        <Button
                          size="sm"
                          variant="outline"
                          className="cursor-pointer rounded-xl border-slate-200 text-xs font-semibold hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 dark:border-white/10 dark:hover:border-emerald-500/40 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-300"
                        >
                          View
                          <ArrowRight className="ml-1 h-3.5 w-3.5" />
                        </Button>
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Request Access Modal */}
      <RequestAccessModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={fetchPatients}
      />
    </div>
  );
}

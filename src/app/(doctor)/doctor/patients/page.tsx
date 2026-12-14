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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Patient Directory & Pre-Visit Briefs
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Patients who have granted you active consent. Access real-time longitudinal records and AI briefs.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => setIsModalOpen(true)}
            className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-xs"
          >
            <KeyRound className="h-3.5 w-3.5 mr-1" />
            Request Patient Access
          </Button>
        </div>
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
        <div className="overflow-x-auto rounded-2xl border border-slate-200/80 bg-white dark:border-white/[0.08] dark:bg-slate-900/70">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200/80 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:border-white/[0.08] dark:bg-slate-950/40 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Patient Name</th>
                <th className="px-4 py-3">Patient Code</th>
                <th className="px-4 py-3">Access Expires</th>
                <th className="px-4 py-3 text-right">Action</th>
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

                return (
                  <tr
                    key={patient.patient_id}
                    className="transition-colors hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                  >
                    <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">
                      {patient.patient_name}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-500 dark:text-slate-400">
                      {patient.patient_code}
                    </td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                      {expDate}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link href={`/doctor/patients/${patient.patient_id}`}>
                        <Button
                          size="sm"
                          variant="outline"
                          className="rounded-xl text-xs font-semibold"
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

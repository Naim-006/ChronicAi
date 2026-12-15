"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Clock,
  FolderHeart,
  KeyRound,
  QrCode,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  UserCheck,
  Users,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { RequestAccessModal } from "@/components/doctor/RequestAccessModal";
import {
  getAuthorizedPatients,
  AuthorizedPatientRecord,
} from "@/lib/supabase/services/queue";

export default function DoctorDashboardPage() {
  const { user, profile, doctorProfile } = useAuth();
  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);
  const [patients, setPatients] = useState<AuthorizedPatientRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const doctorName =
    doctorProfile?.full_name ||
    profile?.full_name ||
    user?.user_metadata?.full_name ||
    "Doctor";
  const specialty = doctorProfile?.specialty || "General Physician";
  const bmdcNo = doctorProfile?.bmdc_number || "Verified BMDC";
  const avatarUrl =
    profile?.avatar_url || (user?.user_metadata?.avatar_url as string) || null;

  const initials = doctorName
    .replace(/^Dr\.\s+/i, "")
    .split(" ")
    .map((n: string) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const fetchPatients = async () => {
    if (!doctorProfile?.id) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const data = await getAuthorizedPatients(doctorProfile.id, "");
      setPatients(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPatients();
  }, [doctorProfile?.id]);

  const recentPatients = patients.slice(0, 6);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Executive Clinical Header */}
      <div className="flex flex-col justify-between gap-4 rounded-3xl border border-slate-200/90 bg-white/85 p-5 shadow-lg shadow-slate-300/30 backdrop-blur-2xl dark:border-white/10 dark:bg-[#0b1715]/90 dark:shadow-black/40 sm:flex-row sm:items-center sm:p-6">
        <div className="flex items-center gap-4">
          <div className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-base font-extrabold text-white shadow-sm">
            {avatarUrl ? (
              <img src={avatarUrl} alt={doctorName} className="h-full w-full object-cover" />
            ) : (
              initials || "DR"
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
                {doctorName}
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-950/60 dark:text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                Verified MD
              </span>
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                <Stethoscope className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                {specialty}
              </span>
              <span>·</span>
              <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">
                BMDC: {bmdcNo}
              </span>
            </p>
          </div>
        </div>

        <Link href="/doctor/profile">
          <Button
            variant="outline"
            size="sm"
            className="cursor-pointer rounded-xl border-slate-200 text-xs font-semibold hover:bg-slate-100 dark:border-white/10 dark:hover:bg-white/[0.06]"
          >
            Edit Profile &amp; BMDC
          </Button>
        </Link>
      </div>

      {/* Main Grid: Scan QR Action + Quick Summary */}
      <div className="grid gap-5 lg:grid-cols-3">
        {/* Primary Scan Card */}
        <Card className="relative overflow-hidden rounded-3xl border-emerald-200/80 bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/60 shadow-lg shadow-slate-300/25 backdrop-blur-2xl dark:border-emerald-500/25 dark:from-emerald-950/35 dark:via-[#0b1715]/95 dark:to-teal-950/25 dark:shadow-black/40 lg:col-span-2">
          <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-emerald-400/15 blur-2xl" />
          <CardHeader className="pb-3">
            <div className="flex items-start gap-3.5">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm">
                <QrCode className="h-6 w-6" />
              </span>
              <div className="space-y-1">
                <CardTitle className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Scan QR or Enter Patient Code
                </CardTitle>
                <CardDescription className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  Scan a patient&apos;s QR code or enter their ChronicAI code to request access or
                  unlock records instantly with an Instant Access QR.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3 pt-1">
            <Button
              size="lg"
              onClick={() => setIsAccessModalOpen(true)}
              className="cursor-pointer rounded-2xl bg-emerald-600 px-5 text-xs font-bold text-white shadow-sm transition-all hover:bg-emerald-700 active:scale-[0.99]"
            >
              <KeyRound className="mr-2 h-4 w-4" />
              Scan QR / Enter Code
            </Button>
            <Link href="/doctor/patients">
              <Button
                variant="outline"
                size="lg"
                className="cursor-pointer rounded-2xl border-slate-200/90 bg-white/80 text-xs font-semibold dark:border-white/10 dark:bg-slate-900/60"
              >
                <FolderHeart className="mr-2 h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                View Patient History
              </Button>
            </Link>
          </CardContent>
        </Card>

        {/* Compact Clinical Snapshot */}
        <Card className="flex flex-col justify-between rounded-3xl border-slate-200/80 bg-white/90 shadow-xs dark:border-white/[0.08] dark:bg-slate-900/70">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Sparkles className="h-3.5 w-3.5 text-emerald-500" />
              Portal Overview
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between rounded-2xl border border-slate-200/70 bg-slate-50/70 p-3.5 dark:border-white/[0.06] dark:bg-slate-950/40">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <Users className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Authorized Patients
                  </p>
                  <p className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {loading ? "—" : patients.length}
                  </p>
                </div>
              </div>
              <Link
                href="/doctor/patients"
                className="text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
              >
                History
              </Link>
            </div>

            <div className="flex items-center gap-2 rounded-2xl border border-slate-200/70 bg-slate-50/70 px-3.5 py-2.5 text-[11px] text-slate-600 dark:border-white/[0.06] dark:bg-slate-950/40 dark:text-slate-300">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-500" />
              <span>Consent-protected clinical access</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Authorized Patients */}
      <Card className="overflow-hidden rounded-3xl border-slate-200/80 bg-white/90 shadow-xs dark:border-white/[0.08] dark:bg-slate-900/70">
        <CardHeader className="flex flex-row items-center justify-between border-b border-slate-100 pb-4 dark:border-white/[0.06]">
          <div>
            <CardTitle className="font-display text-base font-bold">
              Recent Authorized Patients
            </CardTitle>
            <CardDescription className="text-xs">
              Click View to open a patient&apos;s pre-visit brief and shared clinical records.
            </CardDescription>
          </div>
          <Link href="/doctor/patients">
            <Button
              variant="ghost"
              size="sm"
              className="cursor-pointer rounded-xl text-xs font-semibold text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
            >
              Full History
              <ArrowRight className="ml-1 h-3.5 w-3.5" />
            </Button>
          </Link>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="divide-y divide-slate-100 p-4 dark:divide-white/[0.05]">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex items-center justify-between py-3">
                  <div className="flex items-center gap-3">
                    <Skeleton className="h-10 w-10 rounded-xl" />
                    <div className="space-y-1.5">
                      <Skeleton className="h-3.5 w-32" />
                      <Skeleton className="h-3 w-20" />
                    </div>
                  </div>
                  <Skeleton className="h-8 w-20 rounded-xl" />
                </div>
              ))}
            </div>
          ) : recentPatients.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2.5 px-6 py-12 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
                <FolderHeart className="h-6 w-6" />
              </span>
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                No authorized patients yet
              </p>
              <p className="max-w-sm text-xs text-slate-500 dark:text-slate-400">
                Scan a patient&apos;s QR code or enter their ChronicAI code to request or unlock access.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.05]">
              {recentPatients.map((p) => {
                const ptInitials = p.patient_name
                  .split(" ")
                  .map((n) => n[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase();
                const expDate = p.grant_expires_at
                  ? new Date(p.grant_expires_at).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })
                  : "Persistent";

                return (
                  <div
                    key={p.patient_id}
                    className="flex flex-col justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-slate-50/80 dark:hover:bg-white/[0.02] sm:flex-row sm:items-center"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-emerald-100 text-xs font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        {p.avatar_url ? (
                          <img
                            src={p.avatar_url}
                            alt={p.patient_name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          ptInitials || <UserCheck className="h-4 w-4" />
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {p.patient_name}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-semibold">{p.patient_code}</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            Expires {expDate}
                          </span>
                        </div>
                      </div>
                    </div>

                    <Link href={`/doctor/patients/${p.patient_id}`}>
                      <Button
                        size="sm"
                        variant="outline"
                        className="cursor-pointer rounded-xl border-slate-200 text-xs font-semibold hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 dark:border-white/10 dark:hover:border-emerald-500/40 dark:hover:bg-emerald-950/40 dark:hover:text-emerald-300"
                      >
                        View Record
                        <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <RequestAccessModal
        isOpen={isAccessModalOpen}
        onClose={() => setIsAccessModalOpen(false)}
        onSuccess={fetchPatients}
      />
    </div>
  );
}

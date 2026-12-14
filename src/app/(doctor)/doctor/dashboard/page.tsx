"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  ArrowRight,
  FolderHeart,
  KeyRound,
  QrCode,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RequestAccessModal } from "@/components/doctor/RequestAccessModal";
import {
  getAuthorizedPatients,
  AuthorizedPatientRecord,
} from "@/lib/supabase/services/queue";

export default function DoctorDashboardPage() {
  const { user, profile, doctorProfile } = useAuth();
  const [isAccessModalOpen, setIsAccessModalOpen] = useState(false);
  const [recentPatients, setRecentPatients] = useState<AuthorizedPatientRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const doctorName =
    doctorProfile?.full_name ||
    profile?.full_name ||
    user?.user_metadata?.full_name ||
    "Doctor";
  const specialty = doctorProfile?.specialty || "Physician";
  const bmdcNo = doctorProfile?.bmdc_number || "Verified BMDC";

  const fetchRecentPatients = async () => {
    if (!doctorProfile?.id) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const data = await getAuthorizedPatients(doctorProfile.id, "");
      setRecentPatients(data.slice(0, 5));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRecentPatients();
  }, [doctorProfile?.id]);

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Welcome, {doctorName}
          </h1>
          <p className="mt-0.5 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{specialty}</span>
            <span>·</span>
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              {bmdcNo}
            </span>
          </p>
        </div>

        <Link href="/doctor/profile">
          <Button variant="outline" size="sm" className="rounded-xl text-xs font-semibold">
            Edit Profile &amp; BMDC
          </Button>
        </Link>
      </div>

      {/* Primary Action: Scan QR or Enter Patient Code */}
      <Card className="overflow-hidden rounded-3xl border-emerald-200/80 bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/50 dark:border-emerald-500/20 dark:from-emerald-950/20 dark:via-slate-900/90 dark:to-teal-950/10">
        <CardHeader className="pb-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm">
              <QrCode className="h-5 w-5" />
            </span>
            <div>
              <CardTitle className="text-lg">Scan QR or Enter Patient Code</CardTitle>
              <CardDescription className="text-xs">
                Request or unlock patient medical records using their ChronicAI share code.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Button
            size="lg"
            onClick={() => setIsAccessModalOpen(true)}
            className="cursor-pointer rounded-2xl bg-emerald-600 text-white hover:bg-emerald-700"
          >
            <KeyRound className="mr-2 h-4 w-4" />
            Scan QR / Enter Code
          </Button>
        </CardContent>
      </Card>

      {/* Recent Authorized Patients */}
      <Card className="rounded-3xl border-slate-200/80 dark:border-white/10">
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="text-base">Recent Patients</CardTitle>
            <CardDescription className="text-xs">
              Patients who have granted you access to view their records.
            </CardDescription>
          </div>
          <Link href="/doctor/patients">
            <Button variant="ghost" size="sm" className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              Full History
              <ArrowRight className="ml-1 h-3.5 w-3.5" />
            </Button>
          </Link>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="py-6 text-center text-xs text-slate-400">Loading recent patients…</p>
          ) : recentPatients.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
              <FolderHeart className="h-8 w-8 text-slate-300 dark:text-slate-600" />
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                No authorized patients yet. Scan a patient&apos;s QR code to get started.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {recentPatients.map((p) => (
                <div
                  key={p.patient_id}
                  className="flex items-center justify-between py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      <UserCheck className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {p.patient_name}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400">{p.patient_code}</p>
                    </div>
                  </div>
                  <Link href={`/doctor/patients/${p.patient_id}`}>
                    <Button size="sm" variant="outline" className="rounded-xl text-xs">
                      View
                      <ArrowRight className="ml-1 h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <RequestAccessModal
        isOpen={isAccessModalOpen}
        onClose={() => setIsAccessModalOpen(false)}
        onSuccess={fetchRecentPatients}
      />
    </div>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  ShieldAlert,
  Stethoscope,
  XCircle,
  PauseCircle,
  PlayCircle,
  Plus,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type DoctorStatus = "pending" | "verified" | "rejected" | "suspended";

type DoctorRow = {
  id: string;
  user_id: string;
  full_name: string;
  bmdc_number: string;
  specialty: string;
  qualifications: string | null;
  chamber_info: any;
  verification_status: DoctorStatus;
  is_active: boolean;
  verified_at: string | null;
  rejection_reason: string | null;
  reviewed_at: string | null;
  created_at: string;
  email: string | null;
};

const STATUS_META: Record<
  DoctorStatus,
  { label: string; badge: string; dot: string }
> = {
  pending: {
    label: "Pending review",
    badge: "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300",
    dot: "bg-amber-500",
  },
  verified: {
    label: "Verified",
    badge: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300",
    dot: "bg-emerald-500",
  },
  rejected: {
    label: "Rejected",
    badge: "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300",
    dot: "bg-rose-500",
  },
  suspended: {
    label: "Suspended",
    badge: "border-slate-300 bg-slate-100 text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300",
    dot: "bg-slate-500",
  },
};

const FILTERS: { id: "all" | DoctorStatus; label: string }[] = [
  { id: "all", label: "All" },
  { id: "pending", label: "Pending" },
  { id: "verified", label: "Verified" },
  { id: "rejected", label: "Rejected" },
  { id: "suspended", label: "Suspended" },
];

function formatDate(value: string | null): string {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return "—";
  }
}

export default function AdminDashboardPage() {
  const [doctors, setDoctors] = useState<DoctorRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | DoctorStatus>("pending");
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<DoctorRow | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [doctorPaused, setDoctorPaused] = useState(false);
  const [togglingPause, setTogglingPause] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newBmdc, setNewBmdc] = useState("");
  const [newSpecialty, setNewSpecialty] = useState("General Physician");
  const [creating, setCreating] = useState(false);

  const loadDoctors = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/doctors", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load doctor applications.");
      }
      setDoctors(json.doctors || []);
      setCounts(json.counts || {});
      setDoctorPaused(Boolean(json.doctorRegistrationPaused));
    } catch (err: any) {
      setError(err?.message || "Failed to load doctor applications.");
    } finally {
      setLoading(false);
    }
  }, []);

  async function toggleDoctorPause() {
    setTogglingPause(true);
    setActionError(null);
    try {
      const res = await fetch("/api/admin/doctors", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ doctorRegistrationPaused: !doctorPaused }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Could not update registration status.");
      }
      setDoctorPaused(Boolean(json.doctorRegistrationPaused));
    } catch (err: any) {
      setActionError(err?.message || "Could not update registration status.");
    } finally {
      setTogglingPause(false);
    }
  }

  async function handleCreateDoctor(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setActionError(null);
    try {
      const res = await fetch("/api/admin/doctors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: newName,
          email: newEmail,
          password: newPassword,
          bmdcNumber: newBmdc,
          specialty: newSpecialty,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Could not create doctor.");
      }
      setShowAddModal(false);
      setNewName("");
      setNewEmail("");
      setNewPassword("");
      setNewBmdc("");
      setNewSpecialty("General Physician");
      await loadDoctors();
    } catch (err: any) {
      setActionError(err?.message || "Could not create doctor.");
    } finally {
      setCreating(false);
    }
  }

  async function handleDeleteDoctor(d: DoctorRow) {
    const ok = window.confirm(
      `Permanently delete Dr. ${d.full_name} (${d.email || d.bmdc_number}) from the system?`
    );
    if (!ok) return;
    setBusyId(d.id);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/doctors/${d.id}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Could not delete doctor.");
      }
      await loadDoctors();
    } catch (err: any) {
      setActionError(err?.message || "Could not delete doctor.");
    } finally {
      setBusyId(null);
    }
  }

  useEffect(() => {
    loadDoctors();
  }, [loadDoctors]);

  async function updateStatus(doctorId: string, status: DoctorStatus, reason?: string) {
    setBusyId(doctorId);
    setActionError(null);
    try {
      const res = await fetch("/api/admin/verify-doctor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ doctorId, status, rejectionReason: reason }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Could not update this doctor.");
      }
      await loadDoctors();
      setRejectTarget(null);
      setRejectReason("");
    } catch (err: any) {
      setActionError(err?.message || "Could not update this doctor.");
    } finally {
      setBusyId(null);
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return doctors.filter((d) => {
      if (filter !== "all" && d.verification_status !== filter) return false;
      if (!q) return true;
      return (
        d.full_name?.toLowerCase().includes(q) ||
        d.bmdc_number?.toLowerCase().includes(q) ||
        d.specialty?.toLowerCase().includes(q) ||
        (d.email || "").toLowerCase().includes(q)
      );
    });
  }, [doctors, filter, query]);

  const totalPending = counts.pending || 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 rounded-3xl border border-slate-200/90 bg-white/85 p-5 shadow-lg shadow-slate-300/30 backdrop-blur-2xl dark:border-white/10 dark:bg-[#0b1715]/90 dark:shadow-black/40 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              Admin Console
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider",
                doctorPaused
                  ? "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              )}
            >
              {doctorPaused ? "Doctor Signup Paused" : "Doctor Signup Active"}
            </span>
          </div>
          <h1 className="mt-2 font-display text-2xl font-black tracking-tight text-slate-900 dark:text-white">
            Doctor verification
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-white/60 sm:text-sm">
            Approve, reject, suspend, add or delete doctors, and pause or resume new doctor signups.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={toggleDoctorPause}
            disabled={togglingPause}
            className={cn(
              "cursor-pointer rounded-xl text-xs font-bold",
              doctorPaused
                ? "border-emerald-400/50 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300"
                : "border-amber-400/50 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300"
            )}
          >
            {togglingPause ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : doctorPaused ? (
              <PlayCircle className="mr-1.5 h-3.5 w-3.5" />
            ) : (
              <PauseCircle className="mr-1.5 h-3.5 w-3.5" />
            )}
            {doctorPaused ? "Resume Signups" : "Pause Signups"}
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={() => setShowAddModal(true)}
            className="cursor-pointer rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-xs font-extrabold text-white shadow-sm hover:brightness-110"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            Add Doctor
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={loadDoctors}
            disabled={loading}
            className="w-fit cursor-pointer rounded-xl border-slate-200/90 bg-white/80 text-xs font-semibold hover:bg-slate-100 dark:border-white/10 dark:bg-white/[0.05] dark:hover:bg-white/10"
          >
            <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", loading && "animate-spin")} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {(["pending", "verified", "rejected", "suspended"] as DoctorStatus[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={cn(
              "rounded-2xl border p-4 text-left backdrop-blur-xl transition-all hover:-translate-y-0.5 hover:shadow-md",
              filter === key
                ? "border-emerald-400/60 ring-2 ring-emerald-500/20 dark:border-emerald-500/40"
                : "border-slate-200/90 dark:border-white/10",
              "bg-white/85 dark:bg-[#0b1715]/85"
            )}
          >
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <span className={cn("h-1.5 w-1.5 rounded-full", STATUS_META[key].dot)} />
              {STATUS_META[key].label}
            </div>
            <div className="mt-2 font-display text-2xl font-black text-slate-900 dark:text-white">
              {counts[key] || 0}
            </div>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs font-bold transition-colors",
                filter === f.id
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "bg-white text-slate-500 hover:bg-slate-100 dark:bg-white/5 dark:text-slate-300 dark:hover:bg-white/10"
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, BMDC, email…"
            className="h-10 pl-9"
          />
        </div>
      </div>

      {actionError && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {totalPending > 0 && filter !== "pending" && (
        <button
          type="button"
          onClick={() => setFilter("pending")}
          className="flex w-full items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-left text-xs font-semibold text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300"
        >
          <Clock className="h-4 w-4" />
          {totalPending} application{totalPending === 1 ? "" : "s"} awaiting review
        </button>
      )}

      {/* List */}
      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-white/[0.03]"
            >
              <Skeleton className="h-5 w-48" />
              <Skeleton className="mt-3 h-3 w-72" />
              <Skeleton className="mt-3 h-8 w-40" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white/60 p-12 text-center dark:border-white/10 dark:bg-white/[0.02]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-white/5">
            <Stethoscope className="h-6 w-6" />
          </div>
          <p className="mt-3 text-sm font-semibold text-slate-600 dark:text-slate-300">
            No applications in this view
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Doctor applications will appear here as soon as they register.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((d) => {
            const meta = STATUS_META[d.verification_status];
            const chamber = d.chamber_info || {};
            const isBusy = busyId === d.id;
            return (
              <div
                key={d.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition-shadow hover:shadow-md dark:border-white/10 dark:bg-white/[0.03] sm:p-5"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="flex min-w-0 gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      <Stethoscope className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-sm font-extrabold text-slate-900 dark:text-white">
                          {d.full_name}
                        </h3>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
                            meta.badge
                          )}
                        >
                          <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} />
                          {meta.label}
                        </span>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Mail className="h-3 w-3" />
                          {d.email || "email unavailable"}
                        </span>
                        <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">
                          BMDC {d.bmdc_number}
                        </span>
                        <span>{d.specialty}</span>
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays className="h-3 w-3" />
                          Applied {formatDate(d.created_at)}
                        </span>
                      </div>

                      {(chamber?.clinic_name || chamber?.visiting_hours || chamber?.phone) && (
                        <p className="mt-1.5 truncate text-[11px] text-slate-400">
                          {[chamber?.clinic_name, chamber?.visiting_hours, chamber?.phone]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}

                      {d.verification_status === "rejected" && d.rejection_reason && (
                        <p className="mt-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-600 dark:bg-rose-950/30 dark:text-rose-300">
                          <span className="font-bold">Reason: </span>
                          {d.rejection_reason}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <ActionButtons
                      status={d.verification_status}
                      busy={isBusy}
                      onApprove={() => updateStatus(d.id, "verified")}
                      onReject={() => {
                        setRejectTarget(d);
                        setRejectReason("");
                      }}
                      onPending={() => updateStatus(d.id, "pending")}
                      onSuspend={() => updateStatus(d.id, "suspended")}
                      onDelete={() => handleDeleteDoctor(d)}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Reject modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-[#0b1420]">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-100 text-rose-600 dark:bg-rose-950/70 dark:text-rose-400">
                <XCircle className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Reject application
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {rejectTarget.full_name} · BMDC {rejectTarget.bmdc_number}
                </p>
              </div>
            </div>

            <label className="mt-4 block text-xs font-bold text-slate-600 dark:text-slate-300">
              Reason (shown to the doctor)
            </label>
            <textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={3}
              placeholder="e.g. BMDC number could not be verified. Please check the digits and resubmit."
              className="mt-1.5 w-full resize-none rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none transition-colors focus:border-rose-300 focus:ring-2 focus:ring-rose-500/20 dark:border-white/10 dark:bg-white/5 dark:text-slate-100"
            />

            <div className="mt-5 flex justify-end gap-2">
              <Button
                variant="outline"
                className="rounded-xl"
                onClick={() => {
                  setRejectTarget(null);
                  setRejectReason("");
                }}
              >
                Cancel
              </Button>
              <Button
                className="rounded-xl bg-rose-600 text-white hover:bg-rose-700"
                disabled={busyId === rejectTarget.id}
                onClick={() => updateStatus(rejectTarget.id, "rejected", rejectReason)}
              >
                {busyId === rejectTarget.id ? (
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                ) : (
                  <XCircle className="mr-1.5 h-4 w-4" />
                )}
                Reject
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Add Doctor Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#0b1715]">
            <div className="flex items-center justify-between border-b border-slate-200/70 pb-3 dark:border-white/10">
              <div className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-emerald-500" />
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Add Verified Doctor
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateDoctor} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                  Full Name (with Dr.) *
                </label>
                <Input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Dr. Sarah Rahman"
                  className="h-9 rounded-xl text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                    BMDC Number *
                  </label>
                  <Input
                    required
                    value={newBmdc}
                    onChange={(e) => setNewBmdc(e.target.value)}
                    placeholder="A-54321"
                    className="h-9 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                    Specialty *
                  </label>
                  <Input
                    required
                    value={newSpecialty}
                    onChange={(e) => setNewSpecialty(e.target.value)}
                    placeholder="Cardiology"
                    className="h-9 rounded-xl text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                  Email *
                </label>
                <Input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="doctor@clinic.com"
                  className="h-9 rounded-xl text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                  Password (min 8 chars) *
                </label>
                <Input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  className="h-9 rounded-xl text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowAddModal(false)}
                  className="cursor-pointer rounded-xl"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={creating}
                  className="cursor-pointer rounded-xl bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  {creating ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null}
                  Create Doctor
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function ActionButtons({
  status,
  busy,
  onApprove,
  onReject,
  onPending,
  onSuspend,
  onDelete,
}: {
  status: DoctorStatus;
  busy: boolean;
  onApprove: () => void;
  onReject: () => void;
  onPending: () => void;
  onSuspend: () => void;
  onDelete: () => void;
}) {
  if (busy) {
    return (
      <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin" />
        Updating…
      </span>
    );
  }

  return (
    <>
      {status !== "verified" && (
        <Button
          size="sm"
          onClick={onApprove}
          className="rounded-xl bg-emerald-600 text-white hover:bg-emerald-700"
        >
          <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
          Approve
        </Button>
      )}

      {status !== "rejected" && status !== "suspended" && (
        <Button size="sm" variant="outline" onClick={onReject} className="rounded-xl text-rose-600 hover:border-rose-300 hover:text-rose-700">
          <XCircle className="mr-1 h-3.5 w-3.5" />
          Reject
        </Button>
      )}

      {status === "verified" && (
        <Button
          size="sm"
          variant="outline"
          onClick={onSuspend}
          className="rounded-xl text-slate-600 dark:text-slate-300"
        >
          <ShieldAlert className="mr-1 h-3.5 w-3.5" />
          Suspend
        </Button>
      )}

      {(status === "rejected" || status === "suspended") && (
        <Button size="sm" variant="outline" onClick={onPending} className="rounded-xl">
          <Clock className="mr-1 h-3.5 w-3.5" />
          Re-review
        </Button>
      )}

      <Button
        size="sm"
        variant="outline"
        onClick={onDelete}
        className="cursor-pointer rounded-xl border-rose-200 text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/40"
      >
        <Trash2 className="mr-1 h-3.5 w-3.5" />
        Delete
      </Button>
    </>
  );
}

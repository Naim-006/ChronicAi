"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Mail,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface PatientRow {
  id: string;
  full_name: string;
  email: string;
  created_at: string;
  last_sign_in_at: string | null;
}

function formatDate(val: string | null) {
  if (!val) return "Never";
  try {
    return new Date(val).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return "—";
  }
}

export default function AdminPatientsPage() {
  const [patients, setPatients] = useState<PatientRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [paused, setPaused] = useState(false);
  const [togglingPause, setTogglingPause] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [showAddModal, setShowAddModal] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadPatients = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/patients");
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Failed to load patient directory.");
      } else {
        setPatients(data.patients || []);
        setPaused(Boolean(data.patientRegistrationPaused));
      }
    } catch {
      setError("Network error while loading patients.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPatients();
  }, [loadPatients]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter(
      (p) =>
        p.full_name.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q)
    );
  }, [patients, query]);

  const handleToggleRegistration = async () => {
    setTogglingPause(true);
    setError(null);
    setStatusMsg(null);
    try {
      const nextPaused = !paused;
      const res = await fetch("/api/admin/patients", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patientRegistrationPaused: nextPaused }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Failed to update registration status.");
      } else {
        setPaused(Boolean(data.patientRegistrationPaused));
        setStatusMsg(
          data.patientRegistrationPaused
            ? "New patient registrations are now paused."
            : "New patient registrations are now open."
        );
      }
    } catch {
      setError("Could not update registration setting.");
    } finally {
      setTogglingPause(false);
    }
  };

  const handleAddPatient = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/admin/patients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Could not create patient.");
      } else {
        setPatients((prev) => [data.patient, ...prev]);
        setShowAddModal(false);
        setFullName("");
        setEmail("");
        setPassword("");
        setStatusMsg(`Added patient ${data.patient.full_name} (${data.patient.email}).`);
      }
    } catch {
      setError("Network error while creating patient.");
    } finally {
      setCreating(false);
    }
  };

  const handleDeletePatient = async (p: PatientRow) => {
    const confirmed = window.confirm(
      `Permanently delete ${p.full_name} (${p.email}) from the system? This cannot be undone.`
    );
    if (!confirmed) return;

    setDeletingId(p.id);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/admin/patients/${p.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Failed to delete patient.");
      } else {
        setPatients((prev) => prev.filter((row) => row.id !== p.id));
        setStatusMsg(`Deleted ${p.full_name} (${p.email}) from the system.`);
      }
    } catch {
      setError("Network error while deleting patient.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Executive Header */}
      <div className="flex flex-col gap-4 rounded-3xl border border-slate-200/90 bg-white/85 p-5 shadow-lg shadow-slate-300/30 backdrop-blur-2xl dark:border-white/10 dark:bg-[#0b1715]/90 dark:shadow-black/40 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              Patient Directory
            </span>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider",
                paused
                  ? "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              )}
            >
              {paused ? "Signup Paused" : "Signup Active"}
            </span>
          </div>
          <h1 className="mt-2 font-display text-2xl font-black tracking-tight text-slate-900 dark:text-white">
            Patients ({patients.length})
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-white/60 sm:text-sm">
            View registered patients, add or remove accounts, and pause or resume new signups anytime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleToggleRegistration}
            disabled={togglingPause}
            className={cn(
              "cursor-pointer rounded-xl text-xs font-bold",
              paused
                ? "border-emerald-400/50 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300"
                : "border-amber-400/50 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300"
            )}
          >
            {togglingPause ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : paused ? (
              <PlayCircle className="mr-1.5 h-3.5 w-3.5" />
            ) : (
              <PauseCircle className="mr-1.5 h-3.5 w-3.5" />
            )}
            {paused ? "Resume Signups" : "Pause Signups"}
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={() => setShowAddModal(true)}
            className="cursor-pointer rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-xs font-extrabold text-white shadow-sm hover:brightness-110"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            Add Patient
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadPatients}
            disabled={loading}
            className="cursor-pointer rounded-xl text-xs font-semibold"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          </Button>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {statusMsg && (
        <div className="flex items-start gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Search Bar */}
      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search patient name or email…"
          className="h-10 rounded-xl pl-9 text-xs"
        />
      </div>

      {/* Patient List */}
      <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white/85 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-[#0b1715]/85">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center">
            <Users className="mx-auto h-7 w-7 text-slate-300 dark:text-white/25" />
            <p className="mt-2 text-xs font-semibold text-slate-500 dark:text-white/55">
              No patients match your search.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-white/10">
            {filtered.map((p) => (
              <div
                key={p.id}
                className="flex flex-col gap-3 p-4 transition-colors hover:bg-slate-50/70 dark:hover:bg-white/[0.03] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-extrabold text-slate-900 dark:text-white">
                    {p.full_name}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-slate-500 dark:text-white/60">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    <span className="truncate">{p.email}</span>
                  </p>
                </div>

                <div className="flex items-center justify-between gap-4 sm:justify-end">
                  <div className="text-left sm:text-right text-[11px] text-slate-500 dark:text-white/50">
                    <span className="block">Joined: {formatDate(p.created_at)}</span>
                    <span className="block">Last sign-in: {formatDate(p.last_sign_in_at)}</span>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={deletingId === p.id}
                    onClick={() => handleDeletePatient(p)}
                    className="cursor-pointer rounded-xl border-rose-200 text-xs font-bold text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                  >
                    {deletingId === p.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="mr-1 h-3.5 w-3.5" />
                    )}
                    Delete
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Patient Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#0b1715]">
            <div className="flex items-center justify-between border-b border-slate-200/70 pb-3 dark:border-white/10">
              <div className="flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-emerald-500" />
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Add New Patient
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

            <form onSubmit={handleAddPatient} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                  Full Name *
                </label>
                <Input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Patient full name"
                  className="h-9 rounded-xl text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                  Email *
                </label>
                <Input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="patient@example.com"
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
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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
                  Create Patient
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

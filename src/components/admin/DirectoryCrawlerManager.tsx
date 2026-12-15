"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Globe,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  ShieldCheck,
  Stethoscope,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface AdminDirectoryDoctor {
  id: string;
  source_url: string;
  name: string;
  alternate_name: string | null;
  specialty: string;
  city: string | null;
  primary_hospital: string | null;
  address: string | null;
  phone: string | null;
  fee: string | null;
  bmdc_number: string | null;
}

export function DirectoryCrawlerManager() {
  const [doctors, setDoctors] = useState<AdminDirectoryDoctor[]>([]);
  const [totalInDirectory, setTotalInDirectory] = useState<number | null>(null);
  const [sourceType, setSourceType] = useState<string>("");
  const [loadingList, setLoadingList] = useState(true);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState<string | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [customUrl, setCustomUrl] = useState("");
  const [maxPages, setMaxPages] = useState<number>(10);

  const [editingDoc, setEditingDoc] = useState<AdminDirectoryDoctor | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const loadDirectory = useCallback(async () => {
    setLoadingList(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      params.set("page", String(page));
      params.set("limit", "10");

      const res = await fetch(`/api/directory/doctors?${params.toString()}`);
      const data = await res.json();
      if (res.ok) {
        setDoctors(data.doctors || []);
        setTotalInDirectory(data.total ?? 0);
        setTotalPages(data.totalPages || 1);
        setSourceType(data.source || "");
      }
    } catch {
      // ignore
    } finally {
      setLoadingList(false);
    }
  }, [q, page]);

  useEffect(() => {
    const t = setTimeout(loadDirectory, 200);
    return () => clearTimeout(t);
  }, [loadDirectory]);

  const handleSync = async (onlyNew: boolean) => {
    setSyncing(true);
    setSyncMessage(null);
    setSyncProgress("Starting multi-source crawler...");
    try {
      let offset = 0;
      const limit = 25;
      let totalInserted = 0;
      let totalUpdated = 0;
      let totalUnchanged = 0;
      let totalAvailable = 0;

      for (let batchIdx = 0; batchIdx < 45; batchIdx++) {
        setSyncProgress(
          onlyNew
            ? `Crawling new doctors (batch ${batchIdx + 1})...`
            : totalAvailable > 0
            ? `Verifying & updating (${Math.min(offset, totalAvailable)}/${totalAvailable})...`
            : `Syncing verified doctors & checking live updates...`
        );
        const res = await fetch("/api/directory/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ offset, limit, onlyNew }),
        });
        const data = await res.json();
        if (!res.ok) {
          setSyncMessage(data?.error || "Sync failed.");
          break;
        }
        if (data.dbError) {
          setSyncMessage(
            `Database error: ${data.dbError}. Run the directory_doctors SQL migration in Supabase.`
          );
          break;
        }
        totalInserted += data.inserted || 0;
        totalUpdated += data.updated || 0;
        totalUnchanged += data.unchanged || 0;
        totalAvailable = data.totalAvailable || totalAvailable;
        offset += limit;

        const doneNew = onlyNew && (data.remainingNew === 0 || (data.scraped || 0) === 0);
        const doneAll = !onlyNew && (offset >= totalAvailable || (data.scraped || 0) === 0);

        if (data.crawlWarning || doneNew || doneAll) {
          setSyncMessage(
            `Directory synced: ${totalInserted} added, ${totalUpdated} updated, ${totalUnchanged} unchanged.${
              data.crawlWarning ? ` (${data.crawlWarning})` : ""
            }`
          );
          break;
        }
      }
      await loadDirectory();
    } catch {
      setSyncMessage("Could not sync directory.");
    } finally {
      setSyncing(false);
      setSyncProgress(null);
    }
  };

  const handleCustomScrape = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customUrl.trim()) return;
    setSyncing(true);
    setSyncMessage(null);
    setSyncProgress(`Multi-page crawling ${customUrl.trim()} (up to ${maxPages} pages)...`);
    try {
      const res = await fetch("/api/directory/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customUrl: customUrl.trim(), maxPages }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSyncMessage(data?.error || "Custom web scrape failed.");
      } else if (data.dbError) {
        setSyncMessage(`Database error: ${data.dbError}`);
      } else {
        setSyncMessage(
          `Crawled ${data.pagesCrawled || 1} page(s), scraped ${data.scraped} profile(s): ${data.inserted} added, ${data.updated} updated, ${data.unchanged} unchanged.`
        );
        setCustomUrl("");
        await loadDirectory();
      }
    } catch {
      setSyncMessage("Could not scrape that URL.");
    } finally {
      setSyncing(false);
      setSyncProgress(null);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDoc) return;
    setSavingEdit(true);
    setEditError(null);
    try {
      const res = await fetch(`/api/admin/directory/${editingDoc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editingDoc),
      });
      const data = await res.json();
      if (!res.ok) {
        setEditError(data?.error || "Failed to update doctor");
        return;
      }
      setEditingDoc(null);
      await loadDirectory();
    } catch {
      setEditError("Failed to update doctor.");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteDoctor = async (doc: AdminDirectoryDoctor) => {
    if (!confirm(`Remove ${doc.name} from directory?`)) return;
    try {
      const res = await fetch(`/api/admin/directory/${doc.id}`, { method: "DELETE" });
      if (res.ok) {
        await loadDirectory();
      }
    } catch {}
  };

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs dark:border-white/10 dark:bg-slate-900/70 space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            <Stethoscope className="h-5 w-5" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Doctor Directory &amp; Web Crawler
              </h2>
              {totalInDirectory !== null && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <ShieldCheck className="h-3 w-3" />
                  {totalInDirectory} doctors ({sourceType || "ready"})
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Crawl new doctors from bddoctorsdirectory.com or any public URL, and edit or remove directory entries.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleSync(true)}
            disabled={syncing}
            className="cursor-pointer rounded-xl text-xs font-semibold"
          >
            {syncing ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            )}
            Sync New Doctors
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleSync(false)}
            disabled={syncing}
            className="cursor-pointer rounded-xl text-xs font-semibold"
          >
            <Search className="mr-1.5 h-3.5 w-3.5" />
            Verify &amp; Update All
          </Button>
        </div>
      </div>

      {/* Custom Web URL Scraper */}
      <form
        onSubmit={handleCustomScrape}
        className="flex flex-col gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-white/10 dark:bg-slate-950/40 sm:flex-row"
      >
        <div className="relative flex-1">
          <Globe className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            type="url"
            required
            placeholder="Paste any doctor profile or hospital directory URL (https://...)"
            value={customUrl}
            onChange={(e) => setCustomUrl(e.target.value)}
            className="h-9 pl-9 text-xs"
          />
        </div>
        <select
          value={maxPages}
          onChange={(e) => setMaxPages(Number(e.target.value))}
          aria-label="Max pages to crawl"
          className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 outline-none focus:border-emerald-500 dark:border-white/10 dark:bg-[#0b1715] dark:text-slate-200"
        >
          <option value={5}>Up to 5 pages</option>
          <option value={10}>Up to 10 pages</option>
          <option value={20}>Up to 20 pages</option>
          <option value={30}>Up to 30 pages</option>
        </select>
        <Button
          type="submit"
          size="sm"
          disabled={syncing}
          className="cursor-pointer rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700"
        >
          Scrape &amp; Save to DB
        </Button>
      </form>

      {syncProgress && (
        <p className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
          <span>{syncProgress}</span>
        </p>
      )}

      {syncMessage && (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
          {syncMessage}
        </p>
      )}

      {/* Directory List & Edit */}
      <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-white/[0.06]">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Directory List ({totalInDirectory ?? 0})
          </h3>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <Input
              type="search"
              placeholder="Search name, city, specialty..."
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              className="h-9 pl-8 text-xs"
            />
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-white/10">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200/80 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:border-white/10 dark:bg-slate-950/40 dark:text-slate-400">
              <tr>
                <th className="px-3.5 py-2.5">Doctor</th>
                <th className="px-3.5 py-2.5">Specialty</th>
                <th className="px-3.5 py-2.5">City</th>
                <th className="px-3.5 py-2.5">Hospital</th>
                <th className="px-3.5 py-2.5">Fee / BMDC</th>
                <th className="px-3.5 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
              {loadingList ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                    Loading directory…
                  </td>
                </tr>
              ) : doctors.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                    No directory doctors found.
                  </td>
                </tr>
              ) : (
                doctors.map((doc) => (
                  <tr
                    key={doc.id || doc.source_url}
                    className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                  >
                    <td className="px-3.5 py-2.5 font-bold text-slate-900 dark:text-white">
                      {doc.name}
                    </td>
                    <td className="px-3.5 py-2.5 text-emerald-700 dark:text-emerald-300">
                      {doc.specialty}
                    </td>
                    <td className="px-3.5 py-2.5 text-slate-600 dark:text-slate-300">
                      {doc.city || "—"}
                    </td>
                    <td className="max-w-[180px] truncate px-3.5 py-2.5 text-slate-500 dark:text-slate-400">
                      {doc.primary_hospital || "—"}
                    </td>
                    <td className="px-3.5 py-2.5 text-slate-500 dark:text-slate-400">
                      {[doc.fee, doc.bmdc_number ? `BMDC ${doc.bmdc_number}` : null]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </td>
                    <td className="px-3.5 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={sourceType !== "supabase"}
                          onClick={() => {
                            setEditError(null);
                            setEditingDoc({ ...doc });
                          }}
                          className="h-7 cursor-pointer rounded-lg px-2 text-[11px]"
                          title={
                            sourceType !== "supabase"
                              ? "Click Sync New Doctors first to store in Supabase"
                              : "Edit doctor"
                          }
                        >
                          <Pencil className="mr-1 h-3 w-3" />
                          Edit
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={sourceType !== "supabase"}
                          onClick={() => handleDeleteDoctor(doc)}
                          className="h-7 cursor-pointer rounded-lg px-2 text-[11px] text-rose-600 hover:text-rose-700"
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>
              Page {page} of {totalPages}
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-7 rounded-lg px-2 text-xs"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-7 rounded-lg px-2 text-xs"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Edit Doctor Modal */}
      {editingDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setEditingDoc(null)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-slate-900 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-white/10">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Edit Directory Doctor
              </h3>
              <button
                type="button"
                onClick={() => setEditingDoc(null)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Name *</label>
                  <Input
                    required
                    value={editingDoc.name}
                    onChange={(e) => setEditingDoc({ ...editingDoc, name: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-slate-600 dark:text-slate-300">
                    Specialty *
                  </label>
                  <Input
                    required
                    value={editingDoc.specialty}
                    onChange={(e) => setEditingDoc({ ...editingDoc, specialty: e.target.value })}
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-600 dark:text-slate-300">City</label>
                  <Input
                    value={editingDoc.city || ""}
                    onChange={(e) => setEditingDoc({ ...editingDoc, city: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-slate-600 dark:text-slate-300">
                    Primary Hospital
                  </label>
                  <Input
                    value={editingDoc.primary_hospital || ""}
                    onChange={(e) =>
                      setEditingDoc({ ...editingDoc, primary_hospital: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Phone</label>
                  <Input
                    value={editingDoc.phone || ""}
                    onChange={(e) => setEditingDoc({ ...editingDoc, phone: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-slate-600 dark:text-slate-300">Fee</label>
                  <Input
                    value={editingDoc.fee || ""}
                    onChange={(e) => setEditingDoc({ ...editingDoc, fee: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-semibold text-slate-600 dark:text-slate-300">
                    BMDC No.
                  </label>
                  <Input
                    value={editingDoc.bmdc_number || ""}
                    onChange={(e) =>
                      setEditingDoc({ ...editingDoc, bmdc_number: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-600 dark:text-slate-300">Address</label>
                <Input
                  value={editingDoc.address || ""}
                  onChange={(e) => setEditingDoc({ ...editingDoc, address: e.target.value })}
                />
              </div>

              {editError && (
                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
                  {editError}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingDoc(null)}
                  className="rounded-xl text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={savingEdit}
                  className="cursor-pointer rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  {savingEdit ? "Saving…" : "Save Changes"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

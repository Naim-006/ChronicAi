"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Building2,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Stethoscope,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface DirectoryChamber {
  name: string;
  address: string | null;
  city: string | null;
  phone: string | null;
  fee: string | null;
  mapUrl: string | null;
}

export interface DirectoryDoctor {
  id: string;
  source_url: string;
  name: string;
  alternate_name: string | null;
  specialty: string;
  categories: string[];
  city: string | null;
  hospitals: string[];
  primary_hospital: string | null;
  address: string | null;
  phone: string | null;
  fee: string | null;
  bmdc_number: string | null;
  image_url: string | null;
  chambers?: DirectoryChamber[];
}

interface FindDoctorDirectoryProps {
  onBookDoctor: (doctor: DirectoryDoctor, chamber?: DirectoryChamber) => void;
}

export function FindDoctorDirectory({ onBookDoctor }: FindDoctorDirectoryProps) {
  const [doctors, setDoctors] = useState<DirectoryDoctor[]>([]);
  const [selectedDoctor, setSelectedDoctor] = useState<DirectoryDoctor | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const [q, setQ] = useState("");
  const [city, setCity] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [hospital, setHospital] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [cities, setCities] = useState<string[]>([]);
  const [specialties, setSpecialties] = useState<string[]>([]);
  const [hospitals, setHospitals] = useState<string[]>([]);

  const fetchDoctors = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (city) params.set("city", city);
      if (specialty) params.set("specialty", specialty);
      if (hospital) params.set("hospital", hospital);
      params.set("page", String(page));
      params.set("limit", "12");

      const res = await fetch(`/api/directory/doctors?${params.toString()}`);
      const data = await res.json();
      if (res.ok) {
        setDoctors(data.doctors || []);
        setTotal(data.total || 0);
        setTotalPages(data.totalPages || 1);
        if (data.filters) {
          setCities(data.filters.cities || []);
          setSpecialties(data.filters.specialties || []);
          setHospitals(data.filters.hospitals || []);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [q, city, specialty, hospital, page]);

  useEffect(() => {
    const timer = setTimeout(fetchDoctors, 200);
    return () => clearTimeout(timer);
  }, [fetchDoctors]);

  const [syncProgress, setSyncProgress] = useState<string | null>(null);
  const [showCustomScraper, setShowCustomScraper] = useState(false);
  const [customUrl, setCustomUrl] = useState("");

  const handleSync = async (onlyNew = true) => {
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

      // Crawl across all pages until complete
      for (let batchIdx = 0; batchIdx < 45; batchIdx++) {
        setSyncProgress(
          onlyNew
            ? `Crawling new doctors (batch ${batchIdx + 1})...`
            : totalAvailable > 0
            ? `Verifying & syncing (${Math.min(offset, totalAvailable)}/${totalAvailable})...`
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
            `Database error: ${data.dbError}. Make sure you ran the directory_doctors SQL migration in Supabase.`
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
            `Synced DB: ${totalInserted} added, ${totalUpdated} updated, ${totalUnchanged} unchanged.${
              data.crawlWarning ? ` (${data.crawlWarning})` : ""
            }`
          );
          break;
        }
      }
      await fetchDoctors();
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
    setSyncProgress(`Crawling ${customUrl.trim()}...`);
    try {
      const res = await fetch("/api/directory/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customUrl: customUrl.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSyncMessage(data?.error || "Custom web scrape failed.");
      } else if (data.dbError) {
        setSyncMessage(`Database error: ${data.dbError}`);
      } else {
        setSyncMessage(
          `Scraped ${data.scraped} profile(s) from URL: ${data.inserted} added, ${data.updated} updated, ${data.unchanged} unchanged.`
        );
        setCustomUrl("");
        await fetchDoctors();
      }
    } catch {
      setSyncMessage("Could not scrape that URL.");
    } finally {
      setSyncing(false);
      setSyncProgress(null);
    }
  };

  const clearFilters = () => {
    setQ("");
    setCity("");
    setSpecialty("");
    setHospital("");
    setPage(1);
  };

  const hasFilters = Boolean(q || city || specialty || hospital);

  return (
    <div className="space-y-4">
      {/* Search & Filter Panel */}
      <div className="soft-card space-y-3 p-4 sm:p-5">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-extrabold text-[var(--foreground)]">
              Find a Specialist Doctor
            </h2>
            <p className="text-xs text-[var(--muted-foreground)]">
              Search verified doctors across Bangladesh by location, specialty, or hospital.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowCustomScraper((v) => !v)}
              disabled={syncing}
              className="cursor-pointer rounded-xl text-xs font-semibold"
            >
              Crawl Web URL
            </Button>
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
              {syncing ? "Crawling…" : "Sync New Doctors"}
            </Button>
          </div>
        </div>

        {showCustomScraper && (
          <form onSubmit={handleCustomScrape} className="flex flex-col gap-2 rounded-2xl border border-[var(--border)] bg-[var(--muted)]/50 p-3 sm:flex-row">
            <Input
              type="url"
              required
              placeholder="Paste any doctor profile or hospital directory URL (https://...)"
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              className="h-9 flex-1 text-xs"
            />
            <Button
              type="submit"
              size="sm"
              disabled={syncing}
              className="cursor-pointer rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700"
            >
              Scrape &amp; Save
            </Button>
          </form>
        )}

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

        {/* Quick City Pills */}
        {cities.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 hide-scrollbar">
            <button
              type="button"
              onClick={() => {
                setCity("");
                setPage(1);
              }}
              className={`shrink-0 cursor-pointer rounded-full px-3 py-1 text-xs font-bold transition-colors ${
                city === ""
                  ? "bg-emerald-600 text-white"
                  : "border border-[var(--border)] bg-white text-[var(--muted-foreground)] hover:text-[var(--foreground)] dark:bg-[var(--card)]"
              }`}
            >
              All Cities
            </button>
            {cities.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setCity(c);
                  setPage(1);
                }}
                className={`shrink-0 cursor-pointer rounded-full px-3 py-1 text-xs font-bold transition-colors ${
                  city === c
                    ? "bg-emerald-600 text-white"
                    : "border border-[var(--border)] bg-white text-[var(--muted-foreground)] hover:text-[var(--foreground)] dark:bg-[var(--card)]"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        )}

        {/* Search Input */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted-foreground)]" />
          <Input
            type="search"
            placeholder="Search by doctor name, specialty, hospital, or area…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            className="pl-10"
          />
        </div>

        {/* Multi-Filter Row */}
        <div className="grid gap-2.5 sm:grid-cols-3">
          <select
            aria-label="Filter by city"
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-xl border border-[var(--border)] bg-white px-3 text-xs font-medium text-[var(--foreground)] dark:bg-[var(--card)]"
          >
            <option value="">All Cities ({cities.length})</option>
            {cities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by specialty"
            value={specialty}
            onChange={(e) => {
              setSpecialty(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-xl border border-[var(--border)] bg-white px-3 text-xs font-medium text-[var(--foreground)] dark:bg-[var(--card)]"
          >
            <option value="">All Specialties ({specialties.length})</option>
            {specialties.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by hospital"
            value={hospital}
            onChange={(e) => {
              setHospital(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-xl border border-[var(--border)] bg-white px-3 text-xs font-medium text-[var(--foreground)] dark:bg-[var(--card)]"
          >
            <option value="">All Hospitals ({hospitals.length})</option>
            {hospitals.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between text-xs text-[var(--muted-foreground)]">
          <span>
            Showing <strong>{doctors.length}</strong> of <strong>{total}</strong> doctors
          </span>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex cursor-pointer items-center gap-1 font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
            >
              <X className="h-3 w-3" />
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Doctor Cards Grid */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
        </div>
      ) : doctors.length === 0 ? (
        <div className="soft-card py-12 text-center">
          <Stethoscope className="mx-auto mb-2 h-8 w-8 text-[var(--muted-foreground)]" />
          <p className="text-sm font-bold text-[var(--foreground)]">No doctors match your filters</p>
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">
            Try clearing a filter or searching a different specialty or hospital.
          </p>
        </div>
      ) : (
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {doctors.map((doc) => {
            const initials = doc.name
              .replace(/^(Prof\.|Professor|Dr\.|Assoc\.|Asst\.)\s+/gi, "")
              .split(" ")
              .map((n) => n[0])
              .join("")
              .slice(0, 2)
              .toUpperCase();

            return (
              <article
                key={doc.id || doc.source_url}
                onClick={() => setSelectedDoctor(doc)}
                className="soft-card flex cursor-pointer flex-col justify-between gap-3.5 p-4 transition-all hover:border-emerald-300 hover:shadow-md dark:hover:border-emerald-700"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-xs font-extrabold text-white">
                      {doc.image_url ? (
                        <img src={doc.image_url} alt={doc.name} className="h-full w-full object-cover" />
                      ) : (
                        initials || "DR"
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="line-clamp-2 text-sm font-extrabold text-[var(--foreground)]">
                        {doc.name}
                      </h3>
                      <p className="mt-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                        {doc.specialty}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1 text-[11px] text-[var(--muted-foreground)]">
                    {doc.primary_hospital && (
                      <p className="flex items-start gap-1.5">
                        <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="line-clamp-1 font-medium text-[var(--foreground)]">
                          {doc.primary_hospital}
                        </span>
                      </p>
                    )}
                    {(doc.city || doc.address) && (
                      <p className="flex items-start gap-1.5">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="line-clamp-2">
                          {doc.city ? `${doc.city}${doc.address ? ` · ${doc.address}` : ""}` : doc.address}
                        </span>
                      </p>
                    )}
                    {doc.phone && (
                      <p className="flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="truncate">{doc.phone}</span>
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-[var(--border)]/80 pt-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {doc.fee && (
                      <span className="rounded-lg bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        {doc.fee}
                      </span>
                    )}
                    {doc.bmdc_number && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        <ShieldCheck className="h-3 w-3 text-emerald-500" />
                        {doc.bmdc_number}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedDoctor(doc);
                      }}
                      className="cursor-pointer rounded-xl text-xs font-semibold"
                    >
                      Details
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        onBookDoctor(doc);
                      }}
                      className="cursor-pointer rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      <CalendarPlus className="mr-1.5 h-3.5 w-3.5" />
                      Book
                    </Button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-xl text-xs"
          >
            <ChevronLeft className="h-4 w-4" />
            Prev
          </Button>
          <span className="text-xs font-semibold text-[var(--muted-foreground)]">
            Page {page} of {totalPages}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="rounded-xl text-xs"
          >
            Next
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}

      {/* Doctor Details Modal */}
      {selectedDoctor && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
          onClick={() => setSelectedDoctor(null)}
        >
          <div
            className="soft-card-lift max-h-[88vh] w-full max-w-xl overflow-y-auto p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-4">
              <div className="flex items-start gap-3.5">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-base font-extrabold text-white shadow-sm">
                  {selectedDoctor.image_url ? (
                    <img
                      src={selectedDoctor.image_url}
                      alt={selectedDoctor.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    selectedDoctor.name
                      .replace(/^(Prof\.|Professor|Dr\.|Assoc\.|Asst\.)\s+/gi, "")
                      .split(" ")
                      .map((n) => n[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase() || "DR"
                  )}
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-[var(--foreground)] sm:text-lg">
                    {selectedDoctor.name}
                  </h3>
                  {selectedDoctor.alternate_name && (
                    <p className="text-xs font-medium text-[var(--muted-foreground)]">
                      {selectedDoctor.alternate_name}
                    </p>
                  )}
                  <p className="mt-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    {selectedDoctor.specialty}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedDoctor(null)}
                className="cursor-pointer rounded-xl p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
                aria-label="Close doctor details"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Key Badges */}
            <div className="flex flex-wrap items-center gap-2">
              {selectedDoctor.city && (
                <span className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--muted)] px-2.5 py-1 text-xs font-semibold text-[var(--foreground)]">
                  <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                  {selectedDoctor.city}
                </span>
              )}
              {selectedDoctor.fee && (
                <span className="rounded-xl bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                  Fee: {selectedDoctor.fee}
                </span>
              )}
              {selectedDoctor.bmdc_number && (
                <span className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                  BMDC: {selectedDoctor.bmdc_number}
                </span>
              )}
              {selectedDoctor.phone && (
                <span className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)]">
                  <Phone className="h-3.5 w-3.5 text-emerald-600" />
                  {selectedDoctor.phone}
                </span>
              )}
            </div>

            {/* Categories / Services */}
            {selectedDoctor.categories?.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
                  Specialties &amp; Services
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {selectedDoctor.categories.map((cat) => (
                    <span
                      key={cat}
                      className="rounded-lg border border-emerald-200/70 bg-emerald-50/70 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:border-emerald-800/50 dark:bg-emerald-950/40 dark:text-emerald-300"
                    >
                      {cat}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Chambers & Hospitals */}
            <div className="space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
                Chambers &amp; Hospitals
              </p>
              {selectedDoctor.chambers && selectedDoctor.chambers.length > 0 ? (
                <div className="space-y-2.5">
                  {selectedDoctor.chambers.map((ch, idx) => (
                    <div
                      key={`${ch.name}-${idx}`}
                      className="rounded-2xl border border-[var(--border)] bg-[var(--muted)]/50 p-3.5 text-xs space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-bold text-[var(--foreground)] flex items-center gap-1.5">
                          <Building2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          {ch.name}
                        </p>
                        {ch.fee && (
                          <span className="shrink-0 rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                            {ch.fee}
                          </span>
                        )}
                      </div>
                      {ch.address && (
                        <p className="text-[11px] text-[var(--muted-foreground)]">{ch.address}</p>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                        <div className="flex flex-wrap items-center gap-3">
                          {ch.phone && (
                            <span className="inline-flex items-center gap-1 font-medium text-[var(--foreground)]">
                              <Phone className="h-3 w-3 text-emerald-600" />
                              {ch.phone}
                            </span>
                          )}
                          {ch.mapUrl && (
                            <a
                              href={ch.mapUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                            >
                              View on Map
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const doc = selectedDoctor;
                            setSelectedDoctor(null);
                            onBookDoctor(doc, ch);
                          }}
                          className="cursor-pointer rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                        >
                          Book Here
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-[var(--border)] p-3.5 text-xs text-[var(--muted-foreground)]">
                  {selectedDoctor.primary_hospital || selectedDoctor.address || "Hospital details not listed."}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
              <a
                href={selectedDoctor.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--muted-foreground)] hover:text-emerald-600 hover:underline"
              >
                Source Profile
                <ExternalLink className="h-3.5 w-3.5" />
              </a>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedDoctor(null)}
                  className="cursor-pointer rounded-xl text-xs"
                >
                  Close
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    const doc = selectedDoctor;
                    setSelectedDoctor(null);
                    onBookDoctor(doc);
                  }}
                  className="cursor-pointer rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700"
                >
                  <CalendarPlus className="mr-1.5 h-3.5 w-3.5" />
                  Book Appointment
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

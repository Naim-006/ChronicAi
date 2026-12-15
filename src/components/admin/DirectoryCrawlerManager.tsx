"use client";

import { useEffect, useState } from "react";
import { Globe, Loader2, RefreshCw, Search, ShieldCheck, Stethoscope } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function DirectoryCrawlerManager() {
  const [totalInDirectory, setTotalInDirectory] = useState<number | null>(null);
  const [sourceType, setSourceType] = useState<string>("");
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState<string | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [customUrl, setCustomUrl] = useState("");

  const loadCount = async () => {
    try {
      const res = await fetch("/api/directory/doctors?limit=1");
      const data = await res.json();
      if (res.ok) {
        setTotalInDirectory(data.total ?? 0);
        setSourceType(data.source || "");
      }
    } catch {}
  };

  useEffect(() => {
    loadCount();
  }, []);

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
      await loadCount();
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
        await loadCount();
      }
    } catch {
      setSyncMessage("Could not scrape that URL.");
    } finally {
      setSyncing(false);
      setSyncProgress(null);
    }
  };

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs dark:border-white/10 dark:bg-slate-900/70 space-y-4">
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
              Crawl new doctors from bddoctorsdirectory.com or any public medical directory URL and save changes to Supabase.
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
    </section>
  );
}

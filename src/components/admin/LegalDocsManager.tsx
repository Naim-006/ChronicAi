"use client";

import { useEffect, useState } from "react";
import { ExternalLink, FileText, Loader2, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";

type LegalDocsState = {
  termsUrl: string | null;
  privacyUrl: string | null;
  termsName: string | null;
  privacyName: string | null;
};

export function LegalDocsManager() {
  const [docs, setDocs] = useState<LegalDocsState>({
    termsUrl: null,
    privacyUrl: null,
    termsName: null,
    privacyName: null,
  });
  const [loading, setLoading] = useState(true);
  const [busyType, setBusyType] = useState<"terms" | "privacy" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/legal")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setDocs(data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function handleUpload(type: "terms" | "privacy", file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusyType(type);
    try {
      const formData = new FormData();
      formData.append("type", type);
      formData.append("file", file);
      const res = await fetch("/api/admin/legal", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Upload failed");
        return;
      }
      setDocs(data);
    } catch {
      setError("Upload failed");
    } finally {
      setBusyType(null);
    }
  }

  async function handleDelete(type: "terms" | "privacy") {
    setError(null);
    setBusyType(type);
    try {
      const res = await fetch("/api/admin/legal", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Delete failed");
        return;
      }
      setDocs(data);
    } catch {
      setError("Delete failed");
    } finally {
      setBusyType(null);
    }
  }

  const items: {
    type: "terms" | "privacy";
    title: string;
    url: string | null;
    name: string | null;
  }[] = [
    {
      type: "terms",
      title: "Terms & Conditions",
      url: docs.termsUrl,
      name: docs.termsName,
    },
    {
      type: "privacy",
      title: "Privacy Policy",
      url: docs.privacyUrl,
      name: docs.privacyName,
    },
  ];

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-xs dark:border-white/10 dark:bg-slate-900/70">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            Legal Documents (Sign-in Footer)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Upload or delete Terms &amp; Conditions and Privacy Policy stored in Supabase Storage.
          </p>
        </div>
      </div>

      {error && (
        <p className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
          {error}
        </p>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading documents…
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {items.map((item) => {
            const isBusy = busyType === item.type;
            return (
              <div
                key={item.type}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 dark:border-white/10 dark:bg-slate-950/40"
              >
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    <FileText className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">{item.title}</p>
                    {item.url ? (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-0.5 inline-flex items-center gap-1 truncate text-[11px] font-medium text-emerald-600 hover:underline dark:text-emerald-400"
                      >
                        <span className="truncate">{item.name || "View document"}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ) : (
                      <p className="mt-0.5 text-[11px] text-slate-400">No file uploaded</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
                    {isBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    <span>{item.url ? "Replace" : "Upload"}</span>
                    <input
                      type="file"
                      accept=".pdf,.txt,.md,.doc,.docx,application/pdf,text/plain"
                      disabled={isBusy}
                      className="hidden"
                      onChange={(e) => {
                        handleUpload(item.type, e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>

                  {item.url && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={() => handleDelete(item.type)}
                      className="rounded-xl text-rose-600 hover:border-rose-300 hover:text-rose-700"
                    >
                      <Trash2 className="mr-1 h-3.5 w-3.5" />
                      Delete
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

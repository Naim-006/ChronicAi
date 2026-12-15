"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import {
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  AreaChart,
  Area,
} from "recharts";
import {
  Plus,
  X,
  Activity,
  Loader2,
  Stethoscope,
  AlertCircle,
  CheckCircle2,
  Trash2,
  Search,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/context/AuthContext";
import { HealthMetric, MedicalDocument } from "@/types/medical";
import {
  deleteHealthMetric,
  getHealthMetrics,
  logHealthMetric,
} from "@/lib/supabase/services/metrics";
import { getDocuments } from "@/lib/supabase/services/documents";
import { createClinicalNotification } from "@/lib/supabase/services/notifications";
import {
  BIOMARKER_PRESETS,
  BiomarkerCategory,
  NormalizedBiomarker,
  normalizeMetricRow,
} from "@/lib/biomarkers/catalog";
import { cn, formatDate } from "@/lib/utils";
import { useRealtimeTable } from "@/hooks/useRealtime";

const CATEGORY_TABS: { id: "all" | BiomarkerCategory; label: string }[] = [
  { id: "all", label: "All" },
  { id: "vitals", label: "Vitals" },
  { id: "metabolic", label: "Metabolic" },
  { id: "renal", label: "Renal" },
  { id: "hematology", label: "Hematology" },
  { id: "lipid", label: "Lipids" },
  { id: "hepatic", label: "Hepatic" },
  { id: "endocrine", label: "Endocrine" },
  { id: "other", label: "Custom & Other" },
];

export default function MetricsPage() {
  const { effectiveUserId } = useAuth();
  const [metrics, setMetrics] = useState<HealthMetric[]>([]);
  const [documents, setDocuments] = useState<MedicalDocument[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"all" | BiomarkerCategory>("all");
  const [timeFilter, setTimeFilter] = useState<"all" | "30d" | "90d">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSeriesName, setSelectedSeriesName] = useState<string>("");

  // Dynamic Log Modal State
  const [showLogModal, setShowLogModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedPresetKey, setSelectedPresetKey] = useState<string>("blood_pressure");
  const [val1, setVal1] = useState("");
  const [val2, setVal2] = useState("");
  const [context, setContext] = useState<"fasting" | "postprandial" | "resting" | "random" | "bedtime">("resting");
  const [customName, setCustomName] = useState("");
  const [customUnit, setCustomUnit] = useState("");
  const [customRefLow, setCustomRefLow] = useState("");
  const [customRefHigh, setCustomRefHigh] = useState("");

  const loadData = useCallback(async () => {
    if (!effectiveUserId) {
      setMetrics([]);
      setDocuments([]);
      setIsLoading(false);
      return;
    }
    try {
      const [mRes, dRes] = await Promise.all([
        getHealthMetrics(effectiveUserId),
        getDocuments(effectiveUserId),
      ]);
      setMetrics(mRes || []);
      setDocuments(dRes || []);
    } catch {
      setMetrics([]);
      setDocuments([]);
    } finally {
      setIsLoading(false);
    }
  }, [effectiveUserId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useRealtimeTable({
    table: "health_metrics",
    filter: effectiveUserId ? `user_id=eq.${effectiveUserId}` : undefined,
    enabled: Boolean(effectiveUserId),
    onChange: () => {
      loadData();
    },
  });

  const docMap = useMemo(() => {
    const map = new Map<string, string>();
    documents.forEach((d) => map.set(d.id, d.file_name));
    return map;
  }, [documents]);

  const normalizedList: NormalizedBiomarker[] = useMemo(() => {
    return metrics.map((m) =>
      normalizeMetricRow(m, m.document_id ? docMap.get(m.document_id) : undefined)
    );
  }, [metrics, docMap]);

  // Latest unique snapshot per biomarker name (used for executive summary cards & chart series list)
  const latestByName = useMemo(() => {
    const map = new Map<string, NormalizedBiomarker>();
    for (const item of normalizedList) {
      if (!map.has(item.name)) {
        map.set(item.name, item);
      }
    }
    return Array.from(map.values());
  }, [normalizedList]);

  // Keep selectedSeriesName valid whenever data loads
  useEffect(() => {
    if (latestByName.length === 0) {
      setSelectedSeriesName("");
      return;
    }
    if (!selectedSeriesName || !latestByName.some((b) => b.name === selectedSeriesName)) {
      setSelectedSeriesName(latestByName[0].name);
    }
  }, [latestByName, selectedSeriesName]);

  const filteredBiomarkers = useMemo(() => {
    let list = normalizedList;
    if (activeTab !== "all") {
      list = list.filter((b) => b.category === activeTab);
    }
    if (timeFilter !== "all") {
      const days = timeFilter === "30d" ? 30 : 90;
      const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
      list = list.filter((b) => new Date(b.recordedAt).getTime() >= cutoff);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (b) =>
          b.name.toLowerCase().includes(q) ||
          b.statusText.toLowerCase().includes(q) ||
          (b.documentTitle || "").toLowerCase().includes(q)
      );
    }
    return list;
  }, [normalizedList, activeTab, timeFilter, searchQuery]);

  const activeSeriesItem = latestByName.find((b) => b.name === selectedSeriesName) || latestByName[0];

  const chartData = useMemo(() => {
    if (!selectedSeriesName) return [];
    return [...normalizedList]
      .filter((b) => b.name === selectedSeriesName)
      .reverse()
      .map((b) => ({
        date: formatDate(b.recordedAt),
        val: b.value,
        val2: b.secondaryValue,
        unit: b.unit,
      }));
  }, [normalizedList, selectedSeriesName]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: normalizedList.length };
    for (const item of normalizedList) {
      counts[item.category] = (counts[item.category] || 0) + 1;
    }
    return counts;
  }, [normalizedList]);

  const selectedPreset = BIOMARKER_PRESETS.find((p) => p.key === selectedPresetKey);
  const isCustomMode = selectedPresetKey === "custom";

  const handleLogSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveUserId || !val1.trim()) return;
    const v1 = parseFloat(val1);
    const v2 = val2.trim() ? parseFloat(val2) : undefined;
    if (isNaN(v1)) return;

    setIsSubmitting(true);
    try {
      const metricType = isCustomMode
        ? "other"
        : selectedPreset?.metric_type || "other";
      const label = isCustomMode
        ? customName.trim() || "Custom Biomarker"
        : selectedPreset?.label || "Vital Reading";
      const unit = isCustomMode
        ? customUnit.trim() || "unit"
        : selectedPreset?.defaultUnit || "";
      const refLow = isCustomMode
        ? customRefLow.trim()
          ? parseFloat(customRefLow)
          : undefined
        : selectedPreset?.refLow;
      const refHigh = isCustomMode
        ? customRefHigh.trim()
          ? parseFloat(customRefHigh)
          : undefined
        : selectedPreset?.refHigh;

      const isAbnormal =
        (refLow !== undefined && !isNaN(refLow) && v1 < refLow) ||
        (refHigh !== undefined && !isNaN(refHigh) && v1 > refHigh) ||
        (metricType === "blood_pressure" && (v1 >= 140 || (v2 ?? 0) >= 90));

      const refStr =
        refLow !== undefined && refHigh !== undefined
          ? `${refLow} - ${refHigh} ${unit}`.trim()
          : selectedPreset?.refText || "Custom";

      await logHealthMetric({
        user_id: effectiveUserId,
        metric_type: metricType,
        value_primary: v1,
        value_secondary: v2,
        unit,
        context,
        reference_low: refLow,
        reference_high: refHigh,
        is_abnormal: isAbnormal,
        notes: `${label} (Ref: ${refStr})`,
        recorded_at: new Date().toISOString(),
      });

      if (isAbnormal) {
        await createClinicalNotification({
          user_id: effectiveUserId,
          type: "critical_alert",
          title: `Abnormal ${label} Alert`,
          message: `Recorded ${v1}${v2 ? `/${v2}` : ""} ${unit} (Ref: ${refStr}).`,
          severity: "critical",
          source_trigger: "metrics_log",
          link_href: "/metrics",
          link_label: "View Lab & Vitals",
        }).catch(() => {});
      }

      await loadData();
      setShowLogModal(false);
      setVal1("");
      setVal2("");
      setCustomName("");
      setCustomUnit("");
      setCustomRefLow("");
      setCustomRefHigh("");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteMetric = async (id: string) => {
    if (!effectiveUserId) return;
    setMetrics((prev) => prev.filter((m) => m.id !== id));
    await deleteHealthMetric(id, effectiveUserId);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-16">
      {/* Header */}
      <div className="flex flex-col gap-4 rounded-3xl border border-slate-200/90 bg-white/85 p-5 shadow-lg shadow-slate-300/25 backdrop-blur-2xl dark:border-white/10 dark:bg-[#0b1715]/90 dark:shadow-black/40 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
            Dynamic Lab &amp; Vitals Hub
          </span>
          <h1 className="mt-1.5 font-display text-xl font-black tracking-tight text-slate-900 dark:text-white sm:text-2xl">
            Health Trends &amp; Biomarkers
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-white/60">
            Tracks all extracted lab results from your Vault plus any custom vital or biomarker you add.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={() => setShowLogModal(true)}
            className="cursor-pointer rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-xs font-extrabold text-white shadow-sm hover:brightness-110"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            Log / Add Biomarker
          </Button>
          <Link
            href="/assistant"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-200/90 bg-white/80 px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-200 dark:hover:bg-white/10"
          >
            <Stethoscope className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Ask Copilot</span>
          </Link>
        </div>
      </div>

      {/* Latest Biomarker Snapshot Cards (Dynamic — no hardcoded fake values) */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
        </div>
      ) : latestByName.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white/75 p-8 text-center backdrop-blur-xl dark:border-white/15 dark:bg-[#0b1715]/75">
          <Activity className="mx-auto h-8 w-8 text-emerald-500" />
          <h2 className="mt-3 text-sm font-extrabold text-slate-900 dark:text-white">
            No vitals or lab biomarkers recorded yet
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-white/60">
            Upload a lab report in your Medical Vault or add any standard or custom biomarker here.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <Button
              size="sm"
              onClick={() => setShowLogModal(true)}
              className="cursor-pointer rounded-xl bg-emerald-600 text-xs font-bold text-white hover:bg-emerald-700"
            >
              <Plus className="mr-1 h-3.5 w-3.5" />
              Add First Reading
            </Button>
            <Link
              href="/vault"
              className="inline-flex h-8 items-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-slate-200"
            >
              Upload Lab Report
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {latestByName.slice(0, 8).map((bio) => (
              <button
                key={bio.id}
                type="button"
                onClick={() => setSelectedSeriesName(bio.name)}
                className={cn(
                  "cursor-pointer rounded-2xl border p-4 text-left backdrop-blur-xl transition-all hover:-translate-y-0.5",
                  selectedSeriesName === bio.name
                    ? "border-emerald-400/70 bg-emerald-50/60 ring-2 ring-emerald-500/20 dark:border-emerald-500/50 dark:bg-emerald-950/30"
                    : "border-slate-200/90 bg-white/85 dark:border-white/10 dark:bg-[#0b1715]/85"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-white/55">
                    {bio.name}
                  </span>
                  {bio.status === "abnormal" ? (
                    <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  )}
                </div>
                <div className="mt-2 text-xl font-black text-slate-900 dark:text-white">
                  {bio.value}
                  {bio.secondaryValue ? `/${bio.secondaryValue}` : ""}{" "}
                  <span className="text-xs font-semibold text-slate-500 dark:text-white/50">
                    {bio.unit}
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between text-[10px]">
                  <span
                    className={cn(
                      "font-bold",
                      bio.status === "abnormal"
                        ? "text-rose-600 dark:text-rose-400"
                        : bio.status === "borderline"
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-emerald-600 dark:text-emerald-400"
                    )}
                  >
                    {bio.statusText}
                  </span>
                  <span className="text-slate-400">{formatDate(bio.recordedAt)}</span>
                </div>
              </button>
            ))}
          </div>

          {/* Interactive Trend Chart for Any Selected Biomarker */}
          <div className="rounded-3xl border border-slate-200/90 bg-white/85 p-5 shadow-lg shadow-slate-300/20 backdrop-blur-2xl dark:border-white/10 dark:bg-[#0b1715]/90 dark:shadow-black/40">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  {selectedSeriesName || "Biomarker"} Trend
                </h2>
                {activeSeriesItem && (
                  <p className="text-[11px] text-slate-500 dark:text-white/55">
                    Ref: {activeSeriesItem.referenceRange} · {chartData.length} reading
                    {chartData.length === 1 ? "" : "s"}
                  </p>
                )}
              </div>

              <select
                value={selectedSeriesName}
                onChange={(e) => setSelectedSeriesName(e.target.value)}
                aria-label="Select biomarker chart"
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-800 outline-none focus:border-emerald-500 dark:border-white/10 dark:bg-[#0b1715] dark:text-white"
              >
                {latestByName.map((b) => (
                  <option key={b.name} value={b.name}>
                    {b.name} ({b.unit || "value"})
                  </option>
                ))}
              </select>
            </div>

            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="metricsAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                  <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "12px",
                      border: "1px solid rgba(16,185,129,0.3)",
                      backgroundColor: "rgba(11,23,21,0.95)",
                      color: "#fff",
                      fontSize: "12px",
                    }}
                  />
                  {activeSeriesItem?.refHigh !== undefined && (
                    <ReferenceLine
                      y={activeSeriesItem.refHigh}
                      stroke="#f59e0b"
                      strokeDasharray="4 4"
                      label={{ value: "Upper Ref", fill: "#f59e0b", fontSize: 10 }}
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="val"
                    name={selectedSeriesName}
                    stroke="#10b981"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#metricsAreaGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}

      {/* Filter Tabs + Search + Full Dynamic Directory */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "all" | BiomarkerCategory)}
        className="space-y-4"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <TabsList className="flex h-auto flex-wrap justify-start gap-1 rounded-2xl border border-slate-200/80 bg-white/80 p-1 backdrop-blur-xl dark:border-white/10 dark:bg-[#0b1715]/80">
            {CATEGORY_TABS.filter((t) => t.id === "all" || (categoryCounts[t.id] || 0) > 0).map(
              (tab) => (
                <TabsTrigger
                  key={tab.id}
                  value={tab.id}
                  className="cursor-pointer rounded-xl px-3 py-1.5 text-xs font-bold data-[state=active]:bg-emerald-600 data-[state=active]:text-white"
                >
                  {tab.label} ({categoryCounts[tab.id] || 0})
                </TabsTrigger>
              )
            )}
          </TabsList>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter biomarkers…"
                className="h-9 w-44 rounded-xl pl-8 text-xs sm:w-56"
              />
            </div>

            <div className="flex rounded-xl border border-slate-200/80 bg-white/80 p-0.5 text-[11px] font-bold dark:border-white/10 dark:bg-[#0b1715]/80">
              {(["all", "30d", "90d"] as const).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setTimeFilter(tf)}
                  className={cn(
                    "cursor-pointer rounded-lg px-2.5 py-1 transition-colors",
                    timeFilter === tf
                      ? "bg-emerald-600 text-white"
                      : "text-slate-500 dark:text-white/60"
                  )}
                >
                  {tf === "all" ? "All" : tf.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filteredBiomarkers.map((bio) => (
            <div
              key={bio.id}
              className="flex flex-col justify-between space-y-2.5 rounded-2xl border border-slate-200/90 bg-white/85 p-4 backdrop-blur-xl transition-all hover:border-emerald-500/40 dark:border-white/10 dark:bg-[#0b1715]/85"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-extrabold text-slate-900 dark:text-white">
                    {bio.name}
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-white/55">
                    Ref: {bio.referenceRange}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[10px] font-extrabold",
                      bio.status === "abnormal"
                        ? "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-400"
                        : bio.status === "borderline"
                        ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                        : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                    )}
                  >
                    {bio.statusText}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteMetric(bio.id)}
                    title="Delete reading"
                    className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex items-baseline justify-between border-t border-slate-200/70 pt-2 dark:border-white/10">
                <span className="text-lg font-black text-slate-900 dark:text-white">
                  {bio.value}
                  {bio.secondaryValue ? `/${bio.secondaryValue}` : ""}{" "}
                  <span className="text-xs font-semibold text-slate-500 dark:text-white/50">
                    {bio.unit}
                  </span>
                </span>
                <div className="text-right">
                  <span className="block text-[10px] font-semibold text-slate-400">
                    {formatDate(bio.recordedAt)}
                  </span>
                  {bio.documentTitle && (
                    <span className="inline-block max-w-[160px] truncate text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                      {bio.documentTitle}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </Tabs>

      {/* Dynamic Log / Add Custom Biomarker Modal */}
      {showLogModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-white/10 dark:bg-[#0b1715]">
            <div className="flex items-center justify-between border-b border-slate-200/70 pb-3 dark:border-white/10">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-emerald-500" />
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Log Vital or Add Custom Biomarker
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowLogModal(false)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleLogSubmit} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                  Biomarker / Vital Field
                </label>
                <select
                  value={selectedPresetKey}
                  onChange={(e) => setSelectedPresetKey(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 outline-none focus:border-emerald-500 dark:border-white/10 dark:bg-[#0b1715] dark:text-white"
                >
                  {BIOMARKER_PRESETS.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label} ({p.defaultUnit})
                    </option>
                  ))}
                  <option value="custom">+ Add New Custom Biomarker…</option>
                </select>
              </div>

              {isCustomMode && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                      Test / Field Name *
                    </label>
                    <Input
                      required
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder="e.g. Vitamin D, CRP"
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                      Unit *
                    </label>
                    <Input
                      required
                      value={customUnit}
                      onChange={(e) => setCustomUnit(e.target.value)}
                      placeholder="e.g. ng/mL, mg/L"
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                </div>
              )}

              <div className={cn("grid gap-2.5", selectedPreset?.isDualValue ? "grid-cols-2" : "grid-cols-1")}>
                <div>
                  <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                    {selectedPreset?.isDualValue
                      ? "Systolic (mmHg) *"
                      : `Value (${isCustomMode ? customUnit || "unit" : selectedPreset?.defaultUnit || ""}) *`}
                  </label>
                  <Input
                    type="number"
                    step="any"
                    required
                    value={val1}
                    onChange={(e) => setVal1(e.target.value)}
                    placeholder="Enter value"
                    className="h-9 rounded-xl text-xs"
                  />
                </div>
                {selectedPreset?.isDualValue && (
                  <div>
                    <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                      Diastolic (mmHg) *
                    </label>
                    <Input
                      type="number"
                      step="any"
                      required
                      value={val2}
                      onChange={(e) => setVal2(e.target.value)}
                      placeholder="e.g. 80"
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                )}
              </div>

              {isCustomMode && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                      Ref Min (Optional)
                    </label>
                    <Input
                      type="number"
                      step="any"
                      value={customRefLow}
                      onChange={(e) => setCustomRefLow(e.target.value)}
                      placeholder="e.g. 30"
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                      Ref Max (Optional)
                    </label>
                    <Input
                      type="number"
                      step="any"
                      value={customRefHigh}
                      onChange={(e) => setCustomRefHigh(e.target.value)}
                      placeholder="e.g. 100"
                      className="h-9 rounded-xl text-xs"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block font-bold text-slate-700 dark:text-slate-200">
                  Measurement Context
                </label>
                <select
                  value={context}
                  onChange={(e) => setContext(e.target.value as any)}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 outline-none focus:border-emerald-500 dark:border-white/10 dark:bg-[#0b1715] dark:text-white"
                >
                  <option value="resting">Resting / Standard</option>
                  <option value="fasting">Fasting</option>
                  <option value="postprandial">Post-meal (2h)</option>
                  <option value="bedtime">Bedtime</option>
                  <option value="random">Random</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowLogModal(false)}
                  className="cursor-pointer rounded-xl"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isSubmitting}
                  className="cursor-pointer rounded-xl bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  {isSubmitting ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null}
                  Save Biomarker
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

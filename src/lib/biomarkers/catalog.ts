import { HealthMetric, MetricType } from "@/types/medical";

export type BiomarkerCategory =
  | "vitals"
  | "metabolic"
  | "renal"
  | "hematology"
  | "lipid"
  | "hepatic"
  | "endocrine"
  | "other";

export interface BiomarkerPreset {
  key: string;
  label: string;
  metric_type: MetricType;
  category: BiomarkerCategory;
  defaultUnit: string;
  refLow?: number;
  refHigh?: number;
  refText: string;
  isDualValue?: boolean;
  aliases: string[];
}

export const BIOMARKER_PRESETS: BiomarkerPreset[] = [
  {
    key: "blood_pressure",
    label: "Blood Pressure (BP)",
    metric_type: "blood_pressure",
    category: "vitals",
    defaultUnit: "mmHg",
    refLow: 90,
    refHigh: 120,
    refText: "< 120/80 mmHg",
    isDualValue: true,
    aliases: ["blood pressure", "bp", "systolic", "diastolic"],
  },
  {
    key: "glucose",
    label: "Blood Glucose",
    metric_type: "glucose",
    category: "metabolic",
    defaultUnit: "mg/dL",
    refLow: 70,
    refHigh: 99,
    refText: "70 – 99 mg/dL (Fasting)",
    aliases: ["glucose", "blood sugar", "fasting sugar", "rbs", "fbs", "ppbs"],
  },
  {
    key: "hba1c",
    label: "Hemoglobin A1c (HbA1c)",
    metric_type: "hba1c",
    category: "metabolic",
    defaultUnit: "%",
    refLow: 4.0,
    refHigh: 5.6,
    refText: "< 5.7%",
    aliases: ["hba1c", "a1c", "glycated hemoglobin"],
  },
  {
    key: "heart_rate",
    label: "Heart Rate (Pulse)",
    metric_type: "heart_rate",
    category: "vitals",
    defaultUnit: "bpm",
    refLow: 60,
    refHigh: 100,
    refText: "60 – 100 bpm",
    aliases: ["heart rate", "pulse", "bpm"],
  },
  {
    key: "spo2",
    label: "Oxygen Saturation (SpO2)",
    metric_type: "spo2",
    category: "vitals",
    defaultUnit: "%",
    refLow: 95,
    refHigh: 100,
    refText: "95 – 100%",
    aliases: ["spo2", "oxygen", "o2 sat"],
  },
  {
    key: "weight",
    label: "Body Weight",
    metric_type: "weight",
    category: "vitals",
    defaultUnit: "kg",
    refText: "Tracked baseline",
    aliases: ["weight", "body weight"],
  },
  {
    key: "temperature",
    label: "Body Temperature",
    metric_type: "temperature",
    category: "vitals",
    defaultUnit: "°F",
    refLow: 97.0,
    refHigh: 99.1,
    refText: "97.0 – 99.1 °F",
    aliases: ["temperature", "temp", "fever"],
  },
  {
    key: "creatinine",
    label: "Serum Creatinine",
    metric_type: "renal_panel",
    category: "renal",
    defaultUnit: "mg/dL",
    refLow: 0.7,
    refHigh: 1.2,
    refText: "0.70 – 1.20 mg/dL",
    aliases: ["creatinine", "s. creatinine", "serum creatinine"],
  },
  {
    key: "egfr",
    label: "eGFR (Kidney Filtration)",
    metric_type: "renal_panel",
    category: "renal",
    defaultUnit: "mL/min/1.73m²",
    refLow: 60,
    refHigh: 140,
    refText: "> 60 mL/min/1.73m²",
    aliases: ["egfr", "gfr", "glomerular"],
  },
  {
    key: "uric_acid",
    label: "Uric Acid",
    metric_type: "renal_panel",
    category: "renal",
    defaultUnit: "mg/dL",
    refLow: 3.4,
    refHigh: 7.0,
    refText: "3.4 – 7.0 mg/dL",
    aliases: ["uric acid", "urate"],
  },
  {
    key: "hemoglobin",
    label: "Hemoglobin (Hb)",
    metric_type: "cbc",
    category: "hematology",
    defaultUnit: "g/dL",
    refLow: 12.0,
    refHigh: 17.0,
    refText: "12.0 – 17.0 g/dL",
    aliases: ["hemoglobin", "haemoglobin", "hb"],
  },
  {
    key: "platelets",
    label: "Platelet Count",
    metric_type: "cbc",
    category: "hematology",
    defaultUnit: "K/µL",
    refLow: 150,
    refHigh: 410,
    refText: "150 – 410 K/µL",
    aliases: ["platelet", "platelets", "plt"],
  },
  {
    key: "wbc",
    label: "White Blood Cells (WBC)",
    metric_type: "cbc",
    category: "hematology",
    defaultUnit: "K/µL",
    refLow: 4.0,
    refHigh: 10.0,
    refText: "4.0 – 10.0 K/µL",
    aliases: ["wbc", "white blood", "total count", "tc"],
  },
  {
    key: "rbc",
    label: "Red Blood Cells (RBC)",
    metric_type: "cbc",
    category: "hematology",
    defaultUnit: "M/µL",
    refLow: 4.2,
    refHigh: 5.5,
    refText: "4.20 – 5.50 M/µL",
    aliases: ["rbc", "red blood"],
  },
  {
    key: "cholesterol",
    label: "Total Cholesterol",
    metric_type: "lipid_panel",
    category: "lipid",
    defaultUnit: "mg/dL",
    refLow: 100,
    refHigh: 200,
    refText: "< 200 mg/dL",
    aliases: ["total cholesterol", "cholesterol"],
  },
  {
    key: "ldl",
    label: "LDL Cholesterol",
    metric_type: "lipid_panel",
    category: "lipid",
    defaultUnit: "mg/dL",
    refLow: 0,
    refHigh: 100,
    refText: "< 100 mg/dL",
    aliases: ["ldl"],
  },
  {
    key: "hdl",
    label: "HDL Cholesterol",
    metric_type: "lipid_panel",
    category: "lipid",
    defaultUnit: "mg/dL",
    refLow: 40,
    refHigh: 100,
    refText: "> 40 mg/dL",
    aliases: ["hdl"],
  },
  {
    key: "triglycerides",
    label: "Triglycerides",
    metric_type: "lipid_panel",
    category: "lipid",
    defaultUnit: "mg/dL",
    refLow: 0,
    refHigh: 150,
    refText: "< 150 mg/dL",
    aliases: ["triglyceride", "tg"],
  },
  {
    key: "alt",
    label: "ALT (SGPT)",
    metric_type: "hepatic_panel",
    category: "hepatic",
    defaultUnit: "U/L",
    refLow: 7,
    refHigh: 45,
    refText: "7 – 45 U/L",
    aliases: ["alt", "sgpt"],
  },
  {
    key: "ast",
    label: "AST (SGOT)",
    metric_type: "hepatic_panel",
    category: "hepatic",
    defaultUnit: "U/L",
    refLow: 8,
    refHigh: 40,
    refText: "8 – 40 U/L",
    aliases: ["ast", "sgot"],
  },
  {
    key: "tsh",
    label: "Thyroid Stimulating Hormone (TSH)",
    metric_type: "other",
    category: "endocrine",
    defaultUnit: "mIU/L",
    refLow: 0.4,
    refHigh: 4.5,
    refText: "0.40 – 4.50 mIU/L",
    aliases: ["tsh", "thyroid"],
  },
  {
    key: "sodium",
    label: "Sodium (Na+)",
    metric_type: "electrolyte",
    category: "renal",
    defaultUnit: "mmol/L",
    refLow: 135,
    refHigh: 145,
    refText: "135 – 145 mmol/L",
    aliases: ["sodium", "na+"],
  },
  {
    key: "potassium",
    label: "Potassium (K+)",
    metric_type: "electrolyte",
    category: "renal",
    defaultUnit: "mmol/L",
    refLow: 3.5,
    refHigh: 5.1,
    refText: "3.5 – 5.1 mmol/L",
    aliases: ["potassium", "k+"],
  },
];

export function parseReferenceBounds(refRange?: string | null): { low?: number; high?: number } {
  if (!refRange) return {};
  const rangeMatch = refRange.match(/(\d+(?:\.\d+)?)\s*[-–to]+\s*(\d+(?:\.\d+)?)/i);
  if (rangeMatch) {
    return { low: parseFloat(rangeMatch[1]), high: parseFloat(rangeMatch[2]) };
  }
  const ltMatch = refRange.match(/<\s*(\d+(?:\.\d+)?)/);
  if (ltMatch) {
    return { high: parseFloat(ltMatch[1]) };
  }
  const gtMatch = refRange.match(/>\s*(\d+(?:\.\d+)?)/);
  if (gtMatch) {
    return { low: parseFloat(gtMatch[1]) };
  }
  return {};
}

export function inferMetricFromTestName(
  testName: string,
  referenceRange?: string | null
): {
  metricType: MetricType;
  label: string;
  preset?: BiomarkerPreset;
  refLow?: number;
  refHigh?: number;
} {
  const cleanName = testName.trim();
  const lower = cleanName.toLowerCase();

  const matched = BIOMARKER_PRESETS.find((p) =>
    p.aliases.some((alias) => lower.includes(alias))
  );

  const parsedBounds = parseReferenceBounds(referenceRange);

  if (matched) {
    return {
      metricType: matched.metric_type,
      label: matched.label,
      preset: matched,
      refLow: parsedBounds.low ?? matched.refLow,
      refHigh: parsedBounds.high ?? matched.refHigh,
    };
  }

  return {
    metricType: "other",
    label: cleanName || "Custom Biomarker",
    refLow: parsedBounds.low,
    refHigh: parsedBounds.high,
  };
}

export interface NormalizedBiomarker {
  id: string;
  key: string;
  name: string;
  category: BiomarkerCategory;
  value: number;
  secondaryValue?: number;
  unit: string;
  referenceRange: string;
  refLow?: number;
  refHigh?: number;
  status: "optimal" | "borderline" | "abnormal";
  statusText: string;
  recordedAt: string;
  documentId?: string;
  documentTitle?: string;
  notes?: string;
}

export function normalizeMetricRow(
  m: HealthMetric,
  docTitle?: string
): NormalizedBiomarker {
  const notes = m.notes || "";
  const rawName = notes ? notes.split("(Ref:")[0].trim() : "";
  const refFromNotes = notes.includes("Ref:")
    ? notes.split("Ref:")[1].replace(/\)$/, "").trim()
    : "";

  const matched =
    BIOMARKER_PRESETS.find(
      (p) =>
        (rawName &&
          p.aliases.some((a) => rawName.toLowerCase().includes(a))) ||
        (p.metric_type !== "other" &&
          p.metric_type !== "renal_panel" &&
          p.metric_type !== "cbc" &&
          p.metric_type !== "lipid_panel" &&
          p.metric_type !== "hepatic_panel" &&
          p.metric_type !== "electrolyte" &&
          p.metric_type === m.metric_type)
    ) ||
    BIOMARKER_PRESETS.find((p) => p.metric_type === m.metric_type && m.metric_type !== "other");

  const name = rawName || matched?.label || m.metric_type.replace(/_/g, " ");
  const category: BiomarkerCategory =
    matched?.category ||
    (m.metric_type === "renal_panel"
      ? "renal"
      : m.metric_type === "cbc"
      ? "hematology"
      : m.metric_type === "lipid_panel"
      ? "lipid"
      : m.metric_type === "hepatic_panel"
      ? "hepatic"
      : m.metric_type === "electrolyte"
      ? "renal"
      : "other");

  const parsedNotesBounds = parseReferenceBounds(refFromNotes);
  const refLow = m.reference_low ?? parsedNotesBounds.low ?? matched?.refLow;
  const refHigh = m.reference_high ?? parsedNotesBounds.high ?? matched?.refHigh;
  const referenceRange =
    refFromNotes ||
    (refLow !== undefined && refHigh !== undefined
      ? `${refLow} – ${refHigh} ${m.unit || matched?.defaultUnit || ""}`.trim()
      : matched?.refText || "Custom / Clinician Target");

  let status: NormalizedBiomarker["status"] = "optimal";
  let statusText = "Normal";

  if (m.metric_type === "blood_pressure") {
    const sys = m.value_primary;
    const dia = m.value_secondary || 80;
    if (sys >= 140 || dia >= 90) {
      status = "abnormal";
      statusText = "Stage 2 HTN";
    } else if (sys >= 130 || dia >= 80) {
      status = "borderline";
      statusText = "Stage 1 HTN";
    } else if (sys >= 120 && dia < 80) {
      status = "borderline";
      statusText = "Elevated";
    } else {
      status = "optimal";
      statusText = "Optimal";
    }
  } else if (m.is_abnormal) {
    status = "abnormal";
    statusText = "Out of Range";
  } else if (
    (refLow !== undefined && m.value_primary < refLow) ||
    (refHigh !== undefined && m.value_primary > refHigh)
  ) {
    status = "abnormal";
    statusText = refHigh !== undefined && m.value_primary > refHigh ? "High" : "Low";
  }

  return {
    id: m.id,
    key: matched?.key || name.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
    name,
    category,
    value: m.value_primary,
    secondaryValue: m.value_secondary,
    unit: m.unit || matched?.defaultUnit || "",
    referenceRange,
    refLow,
    refHigh,
    status,
    statusText,
    recordedAt: m.recorded_at,
    documentId: m.document_id,
    documentTitle: docTitle,
    notes: m.notes,
  };
}

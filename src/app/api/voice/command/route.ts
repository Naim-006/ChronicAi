import { NextRequest, NextResponse } from "next/server";
import { createClient as createSupabaseAdmin } from "@supabase/supabase-js";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { executePatientActions, type CopilotActionInput } from "@/lib/assistant/executePatientActions";

export const runtime = "nodejs";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const SUPABASE_SERVICE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

const ALLOWED_ROUTES = new Set([
  "/dashboard",
  "/medications",
  "/metrics",
  "/chronic-care",
  "/assistant",
  "/vault",
  "/timeline",
  "/appointments",
  "/doctors",
  "/profile",
  "/notifications",
  "/settings",
  "/summaries",
]);

interface VoicePlan {
  transcript?: string;
  detected_language: "bn" | "en";
  spoken_reply: string;
  navigation?: { path: string; label?: string } | null;
  db_actions?: CopilotActionInput[];
  medication_log?: { name: string; taken: boolean } | null;
  find_doctor?: { query: string; specialty?: string } | null;
  ui_action?: {
    type: "toggle_theme" | "set_theme" | "set_language" | "mark_notifications_read";
    value?: string;
  } | null;
  copilot_handoff_query?: string | null;
}

function detectScriptLanguage(text: string): "bn" | "en" {
  if (/[\u0980-\u09FF]/.test(text)) return "bn";
  const banglishHints = /\b(koro|koren|dekhao|jao|khujo|daktar|oshudh|kheyechi|amar|tumi|bangla|rakhbo)\b/i;
  return banglishHints.test(text) ? "bn" : "en";
}

function fallbackDeterministicPlan(transcript: string): VoicePlan {
  const t = transcript.trim();
  const lower = t.toLowerCase();
  const lang = detectScriptLanguage(t);

  const navMap: Array<{ re: RegExp; path: string; label: string }> = [
    { re: /\b(home|dashboard|overview)\b|হোম|ড্যাশবোর্ড/i, path: "/dashboard", label: "Home Dashboard" },
    { re: /\b(med|meds|medication|medications|medicine|pill)\b|ওষুধ|মেডিসিন/i, path: "/medications", label: "Medications" },
    { re: /\b(vital|vitals|metric|metrics|analytics|glucose|sugar|pressure|bp|trend)\b|ভাইটাল|প্রেশার|সুগার/i, path: "/metrics", label: "Vitals & Analytics" },
    { re: /\b(chronic|care|condition)\b|ক্রনিক/i, path: "/chronic-care", label: "Chronic Care" },
    { re: /\b(copilot|assistant|ai|chat)\b|কোপাইলট|সহকারী/i, path: "/assistant", label: "Clinical Copilot" },
    { re: /\b(vault|record|records|document|prescription|scan)\b|ভল্ট|প্রেসক্রিপশন|রেকর্ড/i, path: "/vault", label: "Medical Records" },
    { re: /\b(timeline|history)\b|টাইমলাইন/i, path: "/timeline", label: "Medical Timeline" },
    { re: /\b(appointment|appointments|visit|visits)\b|অ্যাপয়েন্টমেন্ট|ভিজিট/i, path: "/appointments", label: "Appointments" },
    { re: /\b(doctor|doctors|specialist|physician)\b|ডাক্তার|চিকিৎসক/i, path: "/doctors", label: "Healthcare Providers" },
    { re: /\b(notification|notifications|alert|alerts)\b|নোটিফিকেশন|অ্যালার্ট/i, path: "/notifications", label: "Notifications" },
    { re: /\b(profile|qr|passport)\b|প্রোফাইল|কিউআর/i, path: "/profile", label: "Health Profile" },
    { re: /\b(setting|settings)\b|সেটিংস/i, path: "/settings", label: "Settings" },
    { re: /\b(summary|summaries|export|pdf)\b|সামারি/i, path: "/summaries", label: "Health Summary" },
  ];

  // Doctor search
  if (/(find|search|show|look for|খুঁজো|খোঁজ|দেখাও).*(doctor|cardiologist|nephrologist|specialist|ডাক্তার|চিকিৎসক)/i.test(t)) {
    const cleaned = t
      .replace(/(find|search|show|look for|me|a|the|doctor|doctors|ডাক্তার|খুঁজো|খোঁজ|দেখাও|আমাকে)/gi, " ")
      .trim();
    return {
      transcript: t,
      detected_language: lang,
      spoken_reply: lang === "bn" ? "আপনার জন্য ডাক্তার খুঁজে দেখাচ্ছি।" : "Searching for matching doctors.",
      navigation: { path: "/doctors", label: "Healthcare Providers" },
      find_doctor: { query: cleaned || "Specialist" },
    };
  }

  // Blood pressure
  const bpMatch = lower.match(/(?:bp|blood pressure|প্রেশার)[^\d]*(\d{2,3})\s*(?:\/|over|by)\s*(\d{2,3})/i);
  if (bpMatch) {
    return {
      transcript: t,
      detected_language: lang,
      spoken_reply:
        lang === "bn"
          ? `রক্তচাপ ${bpMatch[1]}/${bpMatch[2]} mmHg লগ করা হয়েছে।`
          : `Logged Blood Pressure ${bpMatch[1]}/${bpMatch[2]} mmHg.`,
      db_actions: [
        {
          type: "log_metric",
          payload: {
            metric_type: "blood_pressure",
            display_name: "Blood Pressure",
            value_primary: Number(bpMatch[1]),
            value_secondary: Number(bpMatch[2]),
            unit: "mmHg",
          },
        },
      ],
    };
  }

  // Glucose / sugar
  const glucoseMatch = lower.match(/(?:glucose|sugar|fbs|rbs|সুগার|গ্লুকোজ)[^\d]*(\d{2,3}(?:\.\d+)?)/i);
  if (glucoseMatch) {
    return {
      transcript: t,
      detected_language: lang,
      spoken_reply:
        lang === "bn"
          ? `ব্লাড সুগার ${glucoseMatch[1]} mg/dL লগ করা হয়েছে।`
          : `Logged Blood Glucose ${glucoseMatch[1]} mg/dL.`,
      db_actions: [
        {
          type: "log_metric",
          payload: {
            metric_type: "glucose",
            display_name: "Blood Glucose",
            value_primary: Number(glucoseMatch[1]),
            unit: "mg/dL",
          },
        },
      ],
    };
  }

  // Heart rate
  const hrMatch = lower.match(/(?:heart rate|pulse|hr|পালস)[^\d]*(\d{2,3})/i);
  if (hrMatch) {
    return {
      transcript: t,
      detected_language: lang,
      spoken_reply: lang === "bn" ? `পালস ${hrMatch[1]} bpm লগ করা হয়েছে।` : `Logged Heart Rate ${hrMatch[1]} bpm.`,
      db_actions: [
        {
          type: "log_metric",
          payload: {
            metric_type: "heart_rate",
            display_name: "Heart Rate",
            value_primary: Number(hrMatch[1]),
            unit: "bpm",
          },
        },
      ],
    };
  }

  // Weight
  const weightMatch = lower.match(/(?:weight|ওজন)[^\d]*(\d{2,3}(?:\.\d+)?)/i);
  if (weightMatch) {
    return {
      transcript: t,
      detected_language: lang,
      spoken_reply: lang === "bn" ? `ওজন ${weightMatch[1]} kg লগ করা হয়েছে।` : `Logged Weight ${weightMatch[1]} kg.`,
      db_actions: [
        {
          type: "log_metric",
          payload: {
            metric_type: "weight",
            display_name: "Body Weight",
            value_primary: Number(weightMatch[1]),
            unit: "kg",
          },
        },
      ],
    };
  }

  // Theme
  if (/(dark mode|light mode|theme|ডার্ক মোড|লাইট মোড)/i.test(t)) {
    const isDark = /dark|ডার্ক/i.test(t);
    const isLight = /light|লাইট/i.test(t);
    return {
      transcript: t,
      detected_language: lang,
      spoken_reply: lang === "bn" ? "থিম পরিবর্তন করা হয়েছে।" : "Updated your theme.",
      ui_action: {
        type: isDark || isLight ? "set_theme" : "toggle_theme",
        value: isDark ? "dark" : isLight ? "light" : undefined,
      },
    };
  }

  for (const item of navMap) {
    if (item.re.test(t)) {
      return {
        transcript: t,
        detected_language: lang,
        spoken_reply: lang === "bn" ? `${item.label}-এ নিয়ে যাচ্ছি।` : `Opening ${item.label}.`,
        navigation: { path: item.path, label: item.label },
      };
    }
  }

  return {
    transcript: t,
    detected_language: lang,
    spoken_reply:
      lang === "bn"
        ? "কমান্ডটি Clinical Copilot-এ পাঠানো হচ্ছে।"
        : "Opening Clinical Copilot for your request.",
    navigation: { path: "/assistant", label: "Clinical Copilot" },
    copilot_handoff_query: t,
  };
}

function parseJsonClean(raw: string): VoicePlan | null {
  try {
    const stripped = raw
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
    return JSON.parse(stripped) as VoicePlan;
  } catch {
    return null;
  }
}

async function generateVoicePlanWithGemini(opts: {
  transcript?: string;
  audioBase64?: string;
  mimeType?: string;
  currentPath: string;
}): Promise<VoicePlan | null> {
  const apiKey = process.env.GEMINI_API_KEY || "";
  if (!apiKey) return null;

  const systemPrompt = `You are ChronicAI's Agentic Voice Command Worker for the Patient Portal.
The user may speak or type in English, Bengali (বাংলা), or mixed Banglish.
If audio is provided, first transcribe accurately what the user said into "transcript" (preserving Bengali script for Bengali words and English for English words/medical names), detect "detected_language" ("bn" if Bengali/Banglish, "en" if English), and write "spoken_reply" in THAT SAME language.
CRITICAL FOR BANGLA SPEECH: When "detected_language" is "bn", write "spoken_reply" in natural, pure Bangladeshi Bengali script (for example: "আপনার রক্তচাপ ১২০ বাই ৮০ লগ করা হয়েছে", "ওষুধের তালিকায় নিয়ে যাচ্ছি", "আপনার জন্য হৃদরোগ বিশেষজ্ঞ খুঁজে দেখাচ্ছি") — avoid raw English abbreviations like "mmHg", "BP", or "/medications" inside Bangla "spoken_reply" so text-to-speech pronounces it naturally.

User's current page: ${opts.currentPath || "/dashboard"}
Allowed navigation paths:
- /dashboard (Home overview)
- /medications (Medications list & adherence)
- /metrics (Vitals, lab results & trends)
- /chronic-care (Chronic conditions management)
- /assistant (Clinical Copilot AI chat)
- /vault (Medical documents, prescriptions & OCR scan)
- /timeline (Medical timeline)
- /appointments (Doctor appointments & visits)
- /doctors (Care team & finding doctors)
- /profile (Health profile & QR share ID)
- /notifications (Notifications center)
- /settings (Theme, language, settings)
- /summaries (Printable health summary)

Allowed db_actions (use exact payload schemas):
1. {"type":"log_metric","payload":{"metric_type":"glucose"|"blood_pressure"|"heart_rate"|"weight"|"hba1c"|string,"display_name":string,"value_primary":number,"value_secondary":number|null,"unit":string}}
2. {"type":"add_medication","payload":{"name":string,"dosage":string,"frequency":string,"instructions":string|null}}
3. {"type":"update_medication","payload":{"name":string,"dosage":string,"frequency":string,"status":"active"|"discontinued"}}
4. {"type":"delete_medication","payload":{"name":string}}
5. {"type":"add_appointment","payload":{"doctor_name":string,"specialty":string,"hospital":string,"appointment_date":"YYYY-MM-DD","notes":string}}
6. {"type":"update_appointment","payload":{"doctor_name":string,"appointment_date":"YYYY-MM-DD","status":"upcoming"|"completed"|"cancelled"}}
7. {"type":"delete_appointment","payload":{"doctor_name":string}}
8. {"type":"add_condition","payload":{"condition":string}}
9. {"type":"delete_condition","payload":{"condition":string}}
10. {"type":"update_profile","payload":{"blood_group":string,"height_cm":number,"weight_kg":number,"allergies":string[]}}

Special actions:
- medication_log: {"name": string, "taken": boolean} when user says they took or skipped a medication today (e.g. "I took Metformin", "মেটফরমিন খেয়েছি").
- find_doctor: {"query": string, "specialty": string} when user wants to find a doctor or specialist. Also set navigation to {"path":"/doctors","label":"Healthcare Providers"}.
- ui_action: {"type": "toggle_theme"|"set_theme"|"set_language"|"mark_notifications_read", "value": "dark"|"light"|"en"|"bn"|"es"|optional}.
- If it's a medical question that needs clinical reasoning, set navigation to {"path":"/assistant","label":"Clinical Copilot"} and copilot_handoff_query to the user's question.

Return ONLY valid JSON:
{
  "transcript": string,
  "detected_language": "bn" | "en",
  "spoken_reply": string,
  "navigation": {"path": string, "label": string} | null,
  "db_actions": [...],
  "medication_log": {"name": string, "taken": boolean} | null,
  "find_doctor": {"query": string, "specialty": string} | null,
  "ui_action": {"type": string, "value": string} | null,
  "copilot_handoff_query": string | null
}`;

  const parts: any[] = [];
  if (opts.audioBase64 && opts.mimeType) {
    parts.push({
      inlineData: {
        mimeType: opts.mimeType.split(";")[0] || "audio/webm",
        data: opts.audioBase64,
      },
    });
    parts.push({
      text: opts.transcript
        ? `Listen to the audio (hint transcript: "${opts.transcript}") and output the JSON VoicePlan.`
        : "Listen carefully to the user's voice command in Bengali or English and output the JSON VoicePlan.",
    });
  } else if (opts.transcript) {
    parts.push({ text: opts.transcript });
  }

  const models = ["gemini-2.5-flash", "gemini-flash-latest"];
  for (const model of models) {
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: "user", parts }],
            generationConfig: {
              temperature: 0.1,
              responseMimeType: "application/json",
              ...(model.includes("2.5") ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
            },
          }),
        }
      );
      if (!resp.ok) continue;
      const data = await resp.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) continue;
      const parsed = parseJsonClean(rawText);
      if (parsed) return parsed;
    } catch {
      continue;
    }
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const sessionClient = await createServerClient();
    const {
      data: { user: sessionUser },
    } = await sessionClient.auth.getUser();

    if (!sessionUser) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const transcriptInput = String(body?.transcript || "").trim();
    const audioBase64 = typeof body?.audioBase64 === "string" ? body.audioBase64.trim() : "";
    const mimeType = typeof body?.mimeType === "string" ? body.mimeType.trim() : "audio/webm";
    const currentPath = String(body?.currentPath || "/dashboard");

    if (!transcriptInput && !audioBase64) {
      return NextResponse.json({ success: false, error: "Empty voice input" }, { status: 400 });
    }

    const aiPlan = await generateVoicePlanWithGemini({
      transcript: transcriptInput || undefined,
      audioBase64: audioBase64 || undefined,
      mimeType,
      currentPath,
    });

    const plan =
      aiPlan ||
      (transcriptInput
        ? fallbackDeterministicPlan(transcriptInput)
        : {
            transcript: "",
            detected_language: "en" as const,
            spoken_reply: "Could not transcribe audio clearly. Please try speaking again or type your command.",
          });

    const finalTranscript = (plan.transcript || transcriptInput).trim();

    const adminClient =
      SUPABASE_URL && SUPABASE_SERVICE_KEY
        ? createSupabaseAdmin(SUPABASE_URL, SUPABASE_SERVICE_KEY)
        : sessionClient;

    const executedActions = await executePatientActions(
      adminClient,
      sessionUser.id,
      Array.isArray(plan.db_actions) ? plan.db_actions : []
    );

    if (plan.medication_log?.name) {
      const medName = plan.medication_log.name.trim();
      const { data: med } = await adminClient
        .from("medications")
        .select("id, name")
        .eq("user_id", sessionUser.id)
        .ilike("name", `%${medName}%`)
        .limit(1)
        .maybeSingle();

      if (med?.id) {
        const todayStart = new Date();
        todayStart.setUTCHours(0, 0, 0, 0);
        if (plan.medication_log.taken) {
          const { error } = await adminClient.from("medication_logs").insert({
            user_id: sessionUser.id,
            medication_id: med.id,
            status: "taken",
            taken_at: new Date().toISOString(),
          });
          executedActions.push({
            type: "medication_log",
            label: error ? `Could not log ${med.name}` : `Marked ${med.name} as taken today`,
            status: error ? "skipped" : "done",
          });
        } else {
          await adminClient
            .from("medication_logs")
            .delete()
            .eq("user_id", sessionUser.id)
            .eq("medication_id", med.id)
            .gte("taken_at", todayStart.toISOString());
          executedActions.push({
            type: "medication_log",
            label: `Unmarked ${med.name} for today`,
            status: "done",
          });
        }
      }
    }

    let doctorsFound: Array<{
      name: string;
      specialty?: string | null;
      hospital?: string | null;
      source: string;
    }> = [];

    if (plan.find_doctor?.query || plan.find_doctor?.specialty) {
      const q = (plan.find_doctor.specialty || plan.find_doctor.query || "").trim();
      const term = `%${q}%`;
      const [{ data: dirDocs }, { data: portalDocs }] = await Promise.all([
        adminClient
          .from("directory_doctors")
          .select("full_name, specialty, hospital_name")
          .eq("is_active", true)
          .or(`full_name.ilike.${term},specialty.ilike.${term},hospital_name.ilike.${term}`)
          .limit(5),
        adminClient
          .from("doctor_profiles")
          .select("full_name, specialization, hospital_name")
          .eq("is_verified", true)
          .or(`full_name.ilike.${term},specialization.ilike.${term},hospital_name.ilike.${term}`)
          .limit(5),
      ]);

      doctorsFound = [
        ...(portalDocs || []).map((d: any) => ({
          name: d.full_name,
          specialty: d.specialization,
          hospital: d.hospital_name,
          source: "Verified ChronicAI Doctor",
        })),
        ...(dirDocs || []).map((d: any) => ({
          name: d.full_name,
          specialty: d.specialty,
          hospital: d.hospital_name,
          source: "Specialist Directory",
        })),
      ].slice(0, 6);
    }

    if (plan.ui_action?.type === "mark_notifications_read") {
      await adminClient
        .from("clinical_notifications")
        .update({ is_read: true })
        .eq("user_id", sessionUser.id)
        .eq("is_read", false);
      executedActions.push({
        type: "mark_notifications_read",
        label: "Marked all notifications as read",
        status: "done",
      });
    }

    const safeNavigation =
      plan.navigation?.path && ALLOWED_ROUTES.has(plan.navigation.path)
        ? plan.navigation
        : null;

    return NextResponse.json({
      success: true,
      transcript: finalTranscript,
      detected_language: plan.detected_language || detectScriptLanguage(finalTranscript),
      spoken_reply: plan.spoken_reply,
      navigation: safeNavigation,
      executed_actions: executedActions,
      doctors_found: doctorsFound,
      ui_action: plan.ui_action || null,
      copilot_handoff_query: plan.copilot_handoff_query || null,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Voice command failed" },
      { status: 500 }
    );
  }
}

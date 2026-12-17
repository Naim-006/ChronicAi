import { NextRequest, NextResponse } from "next/server";
import { executePatientActions } from "@/lib/assistant/executePatientActions";
import { requireUser } from "@/lib/api-auth";
import { parseGeminiAnswer } from "@/lib/gemini-json";
import { knowledgeModels, llmProvider, ollamaChatWithFallback } from "@/lib/ollama";
import {
  EVIDENCE_RULES,
  applyCitations,
  evidenceNotice,
  fetchGuidelines,
  formatGuidelines,
  guidelineSearchText,
} from "@/lib/guidelines";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      userId: claimedUserId,
      query,
      messages = [],
      attachedDocId,
      explanationDepth = "plain",
      apiKey: clientKey,
      userLanguage = "en",
    } = body;

    if (!query?.trim()) {
      return NextResponse.json(
        { success: false, error: "INVALID_REQUEST", message: "Missing query." },
        { status: 400 }
      );
    }
    const auth = await requireUser(req, claimedUserId);
    if (!auth.ok) return auth.response;
    const { supabase, userId, accessToken } = auth;

    // Emergency Triage Red Flags
    const redFlags = [
      "chest pain",
      "shortness of breath",
      "severe bleeding",
      "stroke",
      "loss of consciousness",
      "can't breathe",
      "heart attack",
      "coughing up blood",
      "anaphylaxis",
    ];
    const isEmergencyFlag = redFlags.some((rf) => query.toLowerCase().includes(rf));

    const headerKey = req.headers.get("x-gemini-api-key");
    const apiKey =
      clientKey ||
      headerKey ||
      process.env.GEMINI_API_KEY ||
      process.env.GOOGLE_API_KEY ||
      process.env.NEXT_PUBLIC_GEMINI_API_KEY;
    // "hybrid" or "ollama": the local model answers first (see src/lib/ollama.ts)
    const provider = llmProvider();

    // Fetch the signed-in user's own clinical records (RLS applies)
    const [profileRes, docsRes, metricsRes, medsRes, extRes, aptsRes] = await Promise.all([
      supabase.from("health_profiles").select("*").eq("user_id", userId).maybeSingle(),
      supabase
        .from("medical_documents")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(12),
      supabase
        .from("health_metrics")
        .select("*")
        .eq("user_id", userId)
        .order("recorded_at", { ascending: false })
        .limit(35),
      supabase
        .from("medications")
        .select("*")
        .eq("user_id", userId)
        .eq("status", "active"),
      supabase
        .from("extracted_records")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(12),
      supabase
        .from("appointments")
        .select("*")
        .eq("user_id", userId)
        .order("appointment_date", { ascending: true })
        .limit(12),
    ]);

    const profile = profileRes.data || null;
    const documents = docsRes.data || [];
    const metrics = metricsRes.data || [];
    const medications = medsRes.data || [];
    const allExtracted = extRes.data || [];
    const appointments = aptsRes.data || [];

    // Resolve Target Document (explicitly attached, reference in messages, or inferred from query)
    let targetDocId = attachedDocId;

    if (!targetDocId) {
      // Check if current query or recent message contains [Attached Reference: ...]
      const combinedHistoryText = `${query} ${(messages || []).map((m: any) => m.content || "").join(" ")}`;
      const refMatch = combinedHistoryText.match(/\[Attached Reference:\s*([^\]]+)\]/i);
      if (refMatch && refMatch[1]) {
        const refName = refMatch[1].trim().toLowerCase();
        const matched = documents.find(
          (d: any) =>
            d.file_name?.toLowerCase().includes(refName) ||
            refName.includes(d.file_name?.toLowerCase()) ||
            d.id === refMatch[1].trim()
        );
        if (matched) targetDocId = matched.id;
      }
    }

    if (!targetDocId && documents.length > 0) {
      const qLower = query.toLowerCase();
      if (
        qLower.includes("this") ||
        qLower.includes("report") ||
        qLower.includes("lab") ||
        qLower.includes("result") ||
        qLower.includes("document") ||
        qLower.includes("test") ||
        qLower.includes("panel") ||
        qLower.includes("blood") ||
        qLower.includes("prescription") ||
        qLower.includes("doctor")
      ) {
        targetDocId = documents[0].id;
      }
    }

    let attachedDocDetails: any = null;
    let attachedExtractedData: any = null;
    let attachedChunks: any[] = [];
    let attachedDocMetrics: any[] = [];

    if (targetDocId) {
      const targetExt = allExtracted.find((e: any) => e.document_id === targetDocId);
      const [docRes, extDetailRes, chunkRes, docMetricsRes] = await Promise.all([
        supabase.from("medical_documents").select("*").eq("id", targetDocId).eq("user_id", userId).maybeSingle(),
        targetExt ? Promise.resolve({ data: targetExt }) : supabase.from("extracted_records").select("*").eq("document_id", targetDocId).eq("user_id", userId).maybeSingle(),
        supabase
          .from("document_embeddings")
          .select("chunk_index, chunk_content, metadata")
          .eq("document_id", targetDocId)
          .eq("user_id", userId)
          .order("chunk_index", { ascending: true }),
        supabase.from("health_metrics").select("*").eq("document_id", targetDocId).eq("user_id", userId),
      ]);

      attachedDocDetails = docRes.data || null;
      attachedExtractedData = extDetailRes.data?.confirmed_data || extDetailRes.data?.raw_extracted || null;
      attachedChunks = chunkRes.data || [];
      attachedDocMetrics = docMetricsRes.data || [];
    }

    // If no Gemini key is provided and no local model is set up, return an honest, grounded summary of their actual DB data
    if (!apiKey && provider === "gemini") {
      let groundedFallback = "";

      if (isEmergencyFlag) {
        groundedFallback = `⚠️ **CRITICAL TRIAGE ALERT:** The symptoms described ("${query}") may indicate a medical emergency. Please call 911 or go to the nearest emergency department immediately.\n\n`;
      }

      groundedFallback += `**System Notice:** A Google Gemini API key has not been connected yet. Here is what is currently verified in your health database:\n\n`;

      if (profile?.chronic_conditions?.length) {
        const condList = (profile.chronic_conditions as any[])
          .map((c: any) => typeof c === "string" ? c : `${c.name} (${c.status || "active"})`)
          .join(", ");
        groundedFallback += `• **Documented Conditions:** ${condList}\n`;
      } else {
        groundedFallback += `• **Chronic Conditions:** None recorded.\n`;
      }

      if (medications.length) {
        const medList = medications.map((m: any) => `${m.name} ${m.dosage || ""} (${m.frequency || ""})`).join("; ");
        groundedFallback += `• **Active Medications:** ${medList}\n`;
      } else {
        groundedFallback += `• **Active Medications:** None active.\n`;
      }

      if (metrics.length) {
        const metricList = metrics.slice(0, 5).map((m: any) => `${m.metric_type.toUpperCase()}: ${m.value_primary} ${m.unit || ""} (${m.is_abnormal ? "Abnormal" : "Normal"})`).join(" | ");
        groundedFallback += `• **Recent Biomarkers:** ${metricList}\n`;
      } else {
        groundedFallback += `• **Recent Biomarkers:** No lab metrics recorded.\n`;
      }

      if (documents.length) {
        groundedFallback += `• **Health Records:** ${documents.length} verified records in vault (${documents.map((d: any) => d.file_name).slice(0, 3).join(", ")}).\n\n`;
      } else {
        groundedFallback += `• **Health Records:** 0 documents uploaded in Vault.\n\n`;
      }

      groundedFallback += `💡 *To enable full clinical dialogue, natural-language question answering, and OCR analysis, add your Gemini API key in **Settings → AI & Scanner Credentials**.*`;

      return NextResponse.json({
        success: true,
        reply: groundedFallback,
        citations: documents.slice(0, 2).map((d: any) => ({
          document_id: d.id,
          document_title: d.file_name,
          date: d.document_date || d.created_at,
          page: 1,
          snippet: d.summary || "Verified medical record in vault",
        })),
        is_emergency_flag: isEmergencyFlag,
        requires_api_key: true,
      });
    }

    // -------------------------------------------------------------
    // RAG Pipeline: Vector semantic search on patient docs & guidelines
    // -------------------------------------------------------------
    let retrievedDocChunks: any[] = [];
    const guidelinesPromise = fetchGuidelines(guidelineSearchText(query, messages), accessToken);

    // Document search embeds the query with Gemini; without a key (local model only) it is skipped.
    if (apiKey) try {
      // Formulate vector search term (augment with document summary if available)
      const searchQuery = attachedDocDetails?.summary
        ? `${query} ${attachedDocDetails.summary.slice(0, 300)}`
        : query;

      const embedUrl = `https://generativelanguage.googleapis.com/v1/models/gemini-embedding-001:embedContent?key=${apiKey}`;
      const embedRes = await fetch(embedUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "models/gemini-embedding-001",
          content: { parts: [{ text: searchQuery.slice(0, 1024) }] },
          outputDimensionality: 768,
        }),
      });

      if (embedRes.ok) {
        const embedData = await embedRes.json();
        const queryVector = embedData.embedding?.values;
        if (queryVector && queryVector.length === 768) {
          const docRpc = await supabase.rpc("match_patient_documents", {
            query_embedding: JSON.stringify(queryVector) as any,
            match_threshold: 0.25,
            match_count: 5,
            filter_document_id: targetDocId || null,
          });

          if (docRpc.error) console.error("match_patient_documents failed:", docRpc.error.message);

          if (docRpc.data && Array.isArray(docRpc.data)) {
            retrievedDocChunks = docRpc.data;
          }
        }
      }
    } catch (ragErr) {
      console.warn("RAG retrieval warning:", ragErr);
    }
    const guidelines = await guidelinesPromise;

    // Prepare rich patient dossier context for Gemini
    const patientDossier = {
      patient_name: profile?.full_name || "Patient",
      sex: profile?.sex || "Unspecified",
      age: profile?.date_of_birth ? `${new Date().getFullYear() - new Date(profile.date_of_birth).getFullYear()} years old` : "Adult",
      blood_group: profile?.blood_group || "Unknown",
      height_cm: profile?.height_cm,
      weight_kg: profile?.weight_kg,
      chronic_conditions: profile?.chronic_conditions || [],
      allergies: profile?.allergies || [],
      active_medications: medications.map((m: any) => ({
        id: m.id,
        name: m.name,
        dosage: m.dosage,
        frequency: m.frequency,
        instructions: m.instructions,
        prescribing_doctor: m.prescribing_doctor,
      })),
      recent_lab_metrics: metrics.map((m: any) => ({
        test_name: m.notes ? m.notes.replace(/\s*\(Ref:.*\)/i, "") : m.metric_type,
        full_details: m.notes || m.metric_type,
        value: m.value_primary,
        unit: m.unit,
        is_abnormal: m.is_abnormal,
        recorded_at: m.recorded_at,
      })),
      attached_document: attachedDocDetails
        ? {
            id: attachedDocDetails.id,
            file_name: attachedDocDetails.file_name,
            category: attachedDocDetails.category,
            facility: attachedDocDetails.facility_name,
            doctor: attachedDocDetails.doctor_name,
            document_date: attachedDocDetails.document_date,
            summary: attachedDocDetails.summary,
            lab_results:
              attachedExtractedData?.lab_results && attachedExtractedData.lab_results.length > 0
                ? attachedExtractedData.lab_results
                : attachedDocMetrics.map((m: any) => ({
                    test_name: m.notes ? m.notes.replace(/\s*\(Ref:.*\)/i, "") : m.metric_type,
                    value: m.value_primary,
                    unit: m.unit,
                    is_abnormal: m.is_abnormal,
                    reference_range: m.notes?.match(/\(Ref:\s*([^)]+)\)/i)?.[1] || "",
                  })),
            medications: attachedExtractedData?.medications || [],
            diagnoses: attachedExtractedData?.diagnoses || [],
            extracted_clinical_data: attachedExtractedData,
            document_text_chunks: attachedChunks.map((c) => c.chunk_content),
            associated_metrics: attachedDocMetrics.map((m: any) => ({
              test: m.notes || m.metric_type,
              value: m.value_primary,
              unit: m.unit,
              is_abnormal: m.is_abnormal,
            })),
          }
        : null,
      retrieved_semantic_evidence: retrievedDocChunks.map((c: any) => ({
        document_id: c.document_id,
        content: c.chunk_content,
        similarity: c.similarity,
        metadata: c.metadata,
      })),
      vault_documents: documents.map((d: any) => {
        const ext = allExtracted.find((e: any) => e.document_id === d.id);
        const docData = ext?.confirmed_data || ext?.raw_extracted || {};
        return {
          id: d.id,
          file_name: d.file_name,
          category: d.category,
          facility: d.facility_name,
          doctor: d.doctor_name,
          date: d.document_date,
          summary: d.summary,
          lab_results: docData.lab_results || [],
          medications: docData.medications || [],
          diagnoses: docData.diagnoses || [],
        };
      }),
      upcoming_appointments: appointments.map((a: any) => ({
        id: a.id,
        doctor_name: a.doctor_name,
        specialty: a.specialty,
        clinic_or_hospital: a.clinic_or_hospital,
        appointment_date: a.appointment_date,
        appointment_time: a.appointment_time,
        status: a.status,
      })),
    };

    const systemInstruction = `You are ChronicAI Copilot — a knowledgeable, caring health companion helping patients understand their medical records, lab results, and prescriptions.
You are assisting ${patientDossier.patient_name}.

COMMUNICATION STYLE & TONE:
- Write like a caring, experienced doctor speaking to a patient in clear, natural, everyday English.
- Avoid robotic AI jargon, pretentious filler, overly dense academic phrasing, or alarmist declarations.
- Explain lab values, medications, and health tips in plain, reassuring, actionable language.
- Be thoroughly grounded in the patient's verified health records and diagnostic reports.

YOUR CORE CLINICAL DUTIES:
1. MEDICAL REASONING & CLEAR EXPLANATIONS:
   - When a document is attached or asked about: Give a clear, structured breakdown. Mention the test name, value, unit, reference range, whether it is normal, what it means for their body, and practical daily health advice.
   - Answer health questions with clinical accuracy and clarity. Explain how treatments work and what lifestyle or dietary habits help.
   - GROUNDED DATA DIRECTIVE: NEVER tell the user their data is "not loaded" or ask them to scan again when documents or lab results exist in the vault. Always use the records in the dossier below to give an immediate, helpful answer.

2. GUIDELINE EVIDENCE RULES:
   ${EVIDENCE_RULES}
   - Interpret the patient's lab values with the reference range printed on their own report. If there is none, call the range you use a general one.

3. STRICT APPLICATION LANGUAGE ADAPTATION & ISOLATION:
   - The user's active application setting language is: "${userLanguage}".
   - MANDATORY LANGUAGE ENFORCEMENT:
     * When userLanguage is "en" (or any non-Bengali setting):
       You MUST formulate your ENTIRE clinical response STRICTLY and SOLELY in 100% ENGLISH.
       DO NOT output ANY Bengali (বাংলা) characters, words, sentences, or translations under ANY circumstances — even if the user query mentions Bengali words or attached documents/past transcripts contain Bengali text. Everything must be purely in professional, clear clinical English.
     * When userLanguage is "bn":
       Formulate your entire response in natural, fluent, empathetic Bengali (বাংলা). Keep medical terms clear with English in parentheses where helpful (e.g. "রক্তের অণুচক্রিকা বা প্লাটিলেট (Platelets)", "সিরাম ক্রিয়েটিনিন (Serum Creatinine)").
     * When userLanguage is "es":
       Formulate your entire response in professional Spanish.
   - Adapt to explanation depth:
     - "plain": Conversational, clear, empathetic, translating complex jargon into intuitive concepts.
     - "clinical": Precise medical terminology, pharmacological mechanisms, and quantitative clinical thresholds.

4. AGENTIC CAPABILITIES & STRUCTURED ACTION PLANS:
   Structure your clinical responses using clear markdown sections:
   - 📊 **Clinical Overview & Biomarker Analysis**: Clear interpretation of findings, exact numbers, normal vs abnormal status, and organ system context.
   - 💡 **Physiological Insights & Health Impact**: Deep medical reasoning, underlying pathophysiological mechanisms, and disease trajectory.
   - 🩺 **Guideline Alignment & Agent Action Plan**: Immediate, prioritized lifestyle, dietary, hydration, or monitoring recommendations based on the GUIDELINE PASSAGES, each with its tag. Without a matching passage, give only general healthy-living advice and say that it is general.
   - 📋 **Doctor Discussion Agenda**: 3-4 prioritized, high-yield questions for the patient to ask their physician at their next appointment.

5. PATIENT WORKSPACE ACTIONS (ADD / EDIT / DELETE):
   - You have direct permission to add, update, or delete ONLY this patient's own medications, vitals/metrics, appointments, chronic conditions, and health profile fields when they explicitly ask (e.g., "Add Metformin 500mg twice daily", "Log my BP 125/82", "Cancel my appointment with Dr. Karim", "Remove Metformin", "Add Diabetes to my conditions", "Update my weight to 72 kg").
   - When the user asks to perform an add/edit/delete action, include the exact operations in the "actions" array in your JSON response AND confirm clearly in "reply". If they are only asking a question, return "actions": [].
   - Supported action types:
     * add_medication: { name, dosage, frequency, schedule_times?, instructions? }
     * update_medication: { id?, name, dosage?, frequency?, instructions?, status? }
     * delete_medication: { id?, name }
     * log_metric: { metric_type ("blood_pressure"|"glucose"|"heart_rate"|"weight"|"hba1c"), value_primary, value_secondary?, unit?, context?, notes? }
     * delete_metric: { id?, metric_type }
     * add_appointment: { doctor_name, appointment_date (YYYY-MM-DD), appointment_time?, specialty?, clinic_or_hospital?, reason? }
     * update_appointment: { id?, doctor_name?, appointment_date?, appointment_time?, status?, reason? }
     * delete_appointment: { id?, doctor_name? }
     * add_condition: { name, status?, diagnosed_date?, notes? }
     * update_condition: { name, status?, notes? }
     * delete_condition: { name }
     * update_profile: { full_name?, blood_group?, height_cm?, weight_kg?, allergies?, emergency_contact_name?, emergency_contact_phone? }

6. SAFETY & CLINICAL GOVERNANCE:
   - Never tell the patient that a reading means they have, or may have, a condition that is not in their records. For example, do not write "prediabetes" about a fasting glucose of 118: write that it is above the reference range and that their doctor can explain what it means.
   - Remind the patient to discuss any dosage or treatment modifications with their licensed provider.
   - If emergency red-flag symptoms are noted (severe chest pain, acute shortness of breath, acute neurological signs, severe hypoglycemia), flag "is_emergency_flag": true and recommend immediate emergency evaluation.

GUIDELINE PASSAGES:
${formatGuidelines(guidelines)}

PATIENT CLINICAL DOSSIER & ATTACHED RECORDS:
${JSON.stringify(patientDossier, null, 2)}

RESPONSE FORMAT:
Return strictly a valid JSON object matching this schema:
{
  "reply": "Markdown formatted clinical explanation...",
  "actions": [],
  "citations": [
    {
      "document_id": "id of the patient document you used, exactly as in the dossier",
      "snippet": "short passage copied from that document"
    }
  ],
  "guideline_evidence": "sufficient if cited passages answer the question, partial if they answer part of it, insufficient if they do not, not_needed if the message needs no medical guideline (a greeting, or a question only about the patient's own records)",
  "is_emergency_flag": false
}
The "citations" list is for patient documents only: in "reply", call a document by its file name and never write its id. Guideline passages are cited with their tags inside "reply".`;

    // Format previous turns for Gemini API
    const formattedHistory = messages.slice(-8).map((m: any) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

    // Ensure the current user prompt is included
    formattedHistory.push({
      role: "user",
      parts: [{ text: query }],
    });

    const geminiPayload = {
      systemInstruction: {
        parts: [{ text: systemInstruction }],
      },
      contents: formattedHistory,
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.15,
      },
    };

    // Robust Multi-Model Fallback for high availability and low latency
    const candidateModels = [
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
      "gemini-3.5-flash",
      "gemini-flash-latest",
      "gemini-flash-lite-latest",
    ];

    let geminiRes: Response | null = null;
    let lastErrorText = "";
    let candidateText: string | undefined;
    let answeredLocally = false;
    let localModel = "";

    // Local model first ("hybrid" falls back to Gemini below; "ollama" does not)
    if (provider !== "gemini") {
      const fallback = provider === "hybrid" && Boolean(apiKey);
      try {
        // Records and guideline passages: the knowledge model, else the default local model
        const local = await ollamaChatWithFallback(knowledgeModels(), systemInstruction, formattedHistory, {
          json: true,
          temperature: 0.15,
          // In hybrid mode, leave time for Gemini when the local model is slow.
          timeoutMs: fallback ? Math.min((Number(process.env.OLLAMA_TIMEOUT) || 90) * 1000, 60000) : undefined,
        });
        candidateText = local.text;
        localModel = local.model;
        answeredLocally = true;
      } catch (localErr: any) {
        console.warn("Local model failed:", localErr?.message);
        if (!fallback) {
          return NextResponse.json(
            { success: false, error: "LOCAL_LLM_ERROR", message: `The local AI model could not answer. ${localErr?.message || ""}`.trim() },
            { status: 502 }
          );
        }
      }
    }

    if (!candidateText) for (const modelName of candidateModels) {
      try {
        const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`;
        const res = await fetch(geminiUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(geminiPayload),
          signal: AbortSignal.timeout(12000),
        });

        if (res.ok) {
          geminiRes = res;
          break;
        } else {
          lastErrorText = await res.text();
          console.warn(`Model ${modelName} returned status ${res.status}:`, lastErrorText.slice(0, 100));
        }
      } catch (fetchErr: any) {
        lastErrorText = fetchErr?.message || "Network error";
        console.warn(`Model ${modelName} fetch error:`, lastErrorText);
      }
    }

    if (!candidateText && (!geminiRes || !geminiRes.ok)) {
      return NextResponse.json(
        {
          success: false,
          error: "GEMINI_ERROR",
          message: `Gemini API returned error: ${lastErrorText.slice(0, 180)}`,
        },
        { status: 502 }
      );
    }

    if (!candidateText && geminiRes) {
      const geminiJson = await geminiRes.json();
      candidateText = geminiJson.candidates?.[0]?.content?.parts?.[0]?.text;
    }

    if (!candidateText) {
      return NextResponse.json(
        { success: false, error: "EMPTY_RESPONSE", message: "Gemini did not return a response." },
        { status: 502 }
      );
    }

    const parsedResponse = parseGeminiAnswer(candidateText) || {};

    // Execute any requested patient-scoped CRUD actions. A small local model may invent changes to
    // the patient's records, so only Gemini's are carried out.
    const requestedActions = Array.isArray(parsedResponse.actions) ? parsedResponse.actions : [];
    const executedActions = await executePatientActions(supabase, userId, answeredLocally ? [] : requestedActions);
    const skippedActionsNote =
      answeredLocally && requestedActions.length
        ? "\n\n_Nothing in your records was changed: changes made through chat need the cloud AI model. You can make them on the matching page._"
        : "";

    // The model may point to patient documents, but their details come from the database.
    const dossierText = JSON.stringify(patientDossier);
    let finalCitations: any[] = (Array.isArray(parsedResponse.citations) ? parsedResponse.citations : []).flatMap(
      (c: any) => {
        const doc =
          documents.find((d: any) => d.id === c?.document_id) ||
          (attachedDocDetails && attachedDocDetails.id === c?.document_id ? attachedDocDetails : null);
        if (!doc) return [];
        const quoted =
          typeof c.snippet === "string" && c.snippet && dossierText.includes(JSON.stringify(c.snippet).slice(1, -1));
        return [
          {
            document_id: doc.id,
            document_title: doc.file_name,
            date: doc.document_date || doc.created_at,
            snippet: quoted ? c.snippet : doc.summary || "Verified medical record in vault",
          },
        ];
      }
    );
    if (finalCitations.length === 0 && attachedDocDetails) {
      finalCitations = [
        {
          document_id: attachedDocDetails.id,
          document_title: attachedDocDetails.file_name,
          date: attachedDocDetails.document_date || attachedDocDetails.created_at,
          snippet: attachedDocDetails.summary || "Verified medical record in vault",
        },
      ];
    }

    const { reply: citedReply, cited } = applyCitations(
      // Document ids mean nothing to the reader
      String(parsedResponse.reply || "").replace(/\s*[[(][0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}[\])]/gi, ""),
      guidelines.passages
    );
    if (!citedReply.trim()) {
      return NextResponse.json(
        { success: false, error: "EMPTY_RESPONSE", message: "Gemini did not return a response." },
        { status: 502 }
      );
    }
    const notice = evidenceNotice(
      guidelines.status,
      cited.length,
      parsedResponse.guideline_evidence,
      userLanguage
    );
    finalCitations.push(
      ...cited.map((p) => ({
        document_id: `guideline:${p.source_path}`,
        document_title: `${p.citation}: ${p.title}`,
        date: p.year ? String(p.year) : undefined,
        page: p.page_number,
        snippet: p.text.length > 600 ? `${p.text.slice(0, 600)}...` : p.text,
      }))
    );

    return NextResponse.json({
      success: true,
      reply: (notice ? `> ${notice}\n\n${citedReply}` : citedReply) + skippedActionsNote,
      citations: finalCitations,
      executedActions,
      is_emergency_flag: parsedResponse.is_emergency_flag || isEmergencyFlag,
      model: answeredLocally ? `ollama:${localModel}` : "gemini",
    });
  } catch (err: any) {
    console.error("Clinical assistant chat error:", err);
    return NextResponse.json(
      {
        success: false,
        error: "INTERNAL_ERROR",
        message: err.message || "An error occurred while generating the clinical consultation.",
      },
      { status: 500 }
    );
  }
}

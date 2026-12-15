import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const DEFAULT_SCOPE = [
  "profile",
  "medications",
  "metrics",
  "documents",
  "adherence",
  "timeline",
  "consultations",
];

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const rawCode = String(body.patientCode || "").trim().toUpperCase();
    const requestedScope =
      Array.isArray(body.requestedScope) && body.requestedScope.length > 0
        ? body.requestedScope
        : DEFAULT_SCOPE;
    const message = typeof body.message === "string" ? body.message.trim() || null : null;

    if (!rawCode) {
      return NextResponse.json({ error: "Patient code is required." }, { status: 400 });
    }

    const admin = createAdminClient();

    // 1. Verify caller is a doctor
    const { data: doctor, error: docErr } = await admin
      .from("doctor_profiles")
      .select("id, full_name, specialty")
      .eq("user_id", user.id)
      .maybeSingle();

    if (docErr || !doctor) {
      return NextResponse.json({ error: "Doctor profile not found." }, { status: 403 });
    }

    // 2. Check if this is an Instant Access code: CA-DIRECT-<PATIENT_CODE>-<SUFFIX>
    const isInstant = rawCode.startsWith("CA-DIRECT-");
    let lookupCode = rawCode;
    if (isInstant) {
      // Format: CA-DIRECT-<PATIENT_CODE>-<SUFFIX> -> strip prefix and trailing -<SUFFIX>
      const withoutPrefix = rawCode.slice("CA-DIRECT-".length);
      const lastDash = withoutPrefix.lastIndexOf("-");
      lookupCode = lastDash > 0 ? withoutPrefix.slice(0, lastDash) : withoutPrefix;
    }

    const { data: identifier, error: idErr } = await admin
      .from("patient_identifiers")
      .select("user_id, patient_code")
      .eq("patient_code", lookupCode)
      .maybeSingle();

    if (idErr || !identifier) {
      return NextResponse.json(
        { error: "No patient found with this code." },
        { status: 404 }
      );
    }

    if (identifier.user_id === user.id) {
      return NextResponse.json(
        { error: "You cannot request access to your own records." },
        { status: 400 }
      );
    }

    // 3. Instant Access: grant immediately without approval
    if (isInstant) {
      const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      const { data: existingGrant } = await admin
        .from("access_grants")
        .select("id")
        .eq("patient_id", identifier.user_id)
        .eq("doctor_id", doctor.id)
        .maybeSingle();

      const grantPayload = {
        patient_id: identifier.user_id,
        doctor_id: doctor.id,
        scope: requestedScope,
        revoked_at: null,
        expires_at: expiresAt,
      };

      const { error: grantErr } = existingGrant
        ? await admin
            .from("access_grants")
            .update(grantPayload)
            .eq("id", existingGrant.id)
        : await admin.from("access_grants").insert(grantPayload);

      if (grantErr) {
        return NextResponse.json({ error: grantErr.message }, { status: 500 });
      }

      try {
        await admin.from("clinical_notifications").insert({
          user_id: identifier.user_id,
          type: "care_insight",
          title: "Instant QR Access Granted",
          message: `${doctor.full_name || "A verified doctor"} (${doctor.specialty || "Physician"}) accessed your health records using your Instant QR code.`,
          severity: "info",
          source_trigger: "instant_qr_access",
          link_href: "/profile",
          link_label: "Manage Access",
          is_read: false,
          is_dismissed: false,
        });
      } catch {
        // Notification insert should not block access grant
      }

      return NextResponse.json({ success: true, status: "instant_granted" });
    }

    // 4. Standard Approval Required: insert pending request
    const requestExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const { error: reqErr } = await admin.from("access_requests").insert({
      patient_id: identifier.user_id,
      doctor_id: doctor.id,
      requested_scope: requestedScope,
      message,
      status: "pending",
      expires_at: requestExpiresAt,
    });

    if (reqErr) {
      return NextResponse.json({ error: reqErr.message }, { status: 500 });
    }

    try {
      await admin.from("clinical_notifications").insert({
        user_id: identifier.user_id,
        type: "verification_required",
        title: "Doctor Access Request",
        message: `${doctor.full_name || "A verified doctor"} (${doctor.specialty || "Physician"}) requested permission to view your health records.`,
        severity: "warning",
        source_trigger: "doctor_access_request",
        link_href: "/profile",
        link_label: "Review & Approve",
        is_read: false,
        is_dismissed: false,
      });
    } catch {
      // Notification insert should not block request submission
    }

    return NextResponse.json({ success: true, status: "submitted" });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to process request";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

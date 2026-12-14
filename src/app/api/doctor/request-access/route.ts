import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const DEFAULT_SCOPE = ["summary", "conditions", "medications", "labs", "consultations"];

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
      .select("id")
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
        granted_scope: requestedScope,
        is_active: true,
        expires_at: expiresAt,
        updated_at: new Date().toISOString(),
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

    return NextResponse.json({ success: true, status: "submitted" });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to process request";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { authorizeAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  getRegistrationSettings,
  updateRegistrationSettings,
} from "@/lib/registration-settings";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const auth = await authorizeAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: "UNAUTHORIZED" }, { status: 401 });
  }

  try {
    const admin = createAdminClient();

    const { data: doctors, error } = await admin
      .from("doctor_profiles")
      .select(
        "id, user_id, full_name, bmdc_number, specialty, qualifications, chamber_info, verification_status, is_active, verified_at, rejection_reason, reviewed_at, created_at"
      )
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    // Attach emails from auth.users (admin client only).
    const emailById = new Map<string, string>();
    try {
      const { data: userList } = await admin.auth.admin.listUsers({
        page: 1,
        perPage: 1000,
      });
      (userList?.users || []).forEach((u: any) => {
        if (u?.id) emailById.set(u.id, u.email || "");
      });
    } catch {
      // Email enrichment is best-effort.
    }

    const rows = (doctors || []).map((d: any) => ({
      ...d,
      email: emailById.get(d.user_id) || null,
    }));

    const counts = rows.reduce(
      (acc: Record<string, number>, d: any) => {
        acc[d.verification_status] = (acc[d.verification_status] || 0) + 1;
        return acc;
      },
      { pending: 0, verified: 0, rejected: 0, suspended: 0 }
    );

    const regSettings = await getRegistrationSettings();

    return NextResponse.json({
      success: true,
      doctors: rows,
      counts,
      total: rows.length,
      doctorRegistrationPaused: regSettings.doctorRegistrationPaused,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await authorizeAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: "UNAUTHORIZED" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const fullName = String(body.fullName || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const bmdcNumber = String(body.bmdcNumber || "").trim().toUpperCase();
    const specialty = String(body.specialty || "").trim() || "General Physician";
    const qualifications = body.qualifications ? String(body.qualifications).trim() : null;

    if (!fullName || !email || password.length < 8 || !bmdcNumber) {
      return NextResponse.json(
        {
          success: false,
          error: "Full name, valid email, password (min 8 chars), and BMDC number are required.",
        },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        account_type: "doctor",
      },
    });

    if (error || !data?.user) {
      return NextResponse.json(
        { success: false, error: error?.message || "Failed to create doctor user" },
        { status: 400 }
      );
    }

    const userId = data.user.id;
    await admin
      .from("accounts")
      .upsert({ user_id: userId, account_type: "doctor" }, { onConflict: "user_id" });

    const now = new Date().toISOString();
    const { data: profile, error: profErr } = await admin
      .from("doctor_profiles")
      .insert({
        user_id: userId,
        full_name: fullName,
        bmdc_number: bmdcNumber,
        specialty,
        qualifications,
        chamber_info: {},
        verification_status: "verified",
        is_active: true,
        verified_at: now,
        reviewed_at: now,
        reviewed_by: auth.via === "session" ? auth.userId ?? null : null,
      })
      .select()
      .single();

    if (profErr) {
      return NextResponse.json({ success: false, error: profErr.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      doctor: { ...profile, email },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to create doctor" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await authorizeAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: "UNAUTHORIZED" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const paused = Boolean(body.doctorRegistrationPaused);
    const updated = await updateRegistrationSettings({ doctorRegistrationPaused: paused });
    return NextResponse.json({
      success: true,
      doctorRegistrationPaused: updated.doctorRegistrationPaused,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to update registration status" },
      { status: 500 }
    );
  }
}

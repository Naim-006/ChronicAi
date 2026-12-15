import { NextRequest, NextResponse } from "next/server";
import { authorizeAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  getRegistrationSettings,
  setPatientRegistrationPaused,
} from "@/lib/registration-settings";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await authorizeAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const admin = createAdminClient();
    const [usersRes, accountsRes, profilesRes, regSettings] = await Promise.all([
      admin.auth.admin.listUsers({ page: 1, perPage: 500 }),
      admin.from("accounts").select("user_id, account_type"),
      admin.from("health_profiles").select("user_id, full_name"),
      getRegistrationSettings(),
    ]);

    const accountTypeMap = new Map<string, string>();
    for (const a of accountsRes.data || []) {
      accountTypeMap.set(a.user_id, a.account_type);
    }

    const profileNameMap = new Map<string, string>();
    for (const p of profilesRes.data || []) {
      if (p.full_name) profileNameMap.set(p.user_id, p.full_name);
    }

    const usersList = (usersRes.data?.users || []) as Array<{
      id: string;
      email?: string;
      user_metadata?: Record<string, any>;
      created_at?: string;
      last_sign_in_at?: string | null;
    }>;

    const patients = usersList
      .filter((u) => {
        const acctType =
          accountTypeMap.get(u.id) ||
          (u.user_metadata?.account_type as string) ||
          "patient";
        return acctType === "patient";
      })
      .map((u) => ({
        id: u.id,
        email: u.email || "",
        full_name:
          profileNameMap.get(u.id) ||
          (u.user_metadata?.full_name as string) ||
          u.email?.split("@")[0] ||
          "Patient",
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at || null,
      }))
      .sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));

    return NextResponse.json({
      patients,
      patientRegistrationPaused: regSettings.patientRegistrationPaused,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to load patients" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await authorizeAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const fullName = String(body.fullName || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");

    if (!fullName || !email || password.length < 8) {
      return NextResponse.json(
        { error: "Full name, valid email, and password (min 8 chars) are required." },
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
        account_type: "patient",
      },
    });

    if (error || !data?.user) {
      return NextResponse.json(
        { error: error?.message || "Failed to create patient user" },
        { status: 400 }
      );
    }

    const userId = data.user.id;
    await admin
      .from("accounts")
      .upsert({ user_id: userId, account_type: "patient" }, { onConflict: "user_id" });

    await admin
      .from("health_profiles")
      .upsert({ user_id: userId, full_name: fullName }, { onConflict: "user_id" });

    return NextResponse.json({
      success: true,
      patient: {
        id: userId,
        email: data.user.email || email,
        full_name: fullName,
        created_at: data.user.created_at,
        last_sign_in_at: null,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to create patient" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await authorizeAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const paused = Boolean(body.patientRegistrationPaused);
    const updated = await setPatientRegistrationPaused(paused);
    return NextResponse.json({
      success: true,
      patientRegistrationPaused: updated.patientRegistrationPaused,
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to update registration status" },
      { status: 500 }
    );
  }
}

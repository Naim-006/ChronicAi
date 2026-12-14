import { NextRequest, NextResponse } from "next/server";
import { authorizeAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/admin";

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

    return NextResponse.json({ success: true, doctors: rows, counts, total: rows.length });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}

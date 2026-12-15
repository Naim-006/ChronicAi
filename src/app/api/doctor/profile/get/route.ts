import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/api-auth";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const auth = await requireUser(req, searchParams.get("userId"));
    if (!auth.ok) return auth.response;
    const { supabase, userId } = auth;

    // Fetch doctor profile
    const { data: profile, error: profileError } = await supabase
      .from("doctor_profiles")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    if (profileError) {
      return NextResponse.json({ success: false, error: profileError.message }, { status: 500 });
    }

    // Fetch clinic staff
    const { data: staff, error: staffError } = await supabase
      .from("clinic_staff")
      .select("*")
      .eq("user_id", userId)
      .eq("is_active", true);

    if (staffError) {
      return NextResponse.json({ success: false, error: staffError.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      profile: profile || null,
      clinics: staff || [],
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || "Internal server error" }, { status: 500 });
  }
}

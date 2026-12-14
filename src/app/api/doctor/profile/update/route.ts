import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function PATCH(req: NextRequest) {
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
    const {
      full_name,
      bmdc_number,
      specialty,
      qualifications,
      chamber_info,
    } = body;

    if (!full_name?.trim() || !bmdc_number?.trim() || !specialty?.trim()) {
      return NextResponse.json(
        { error: "Full name, BMDC number, and specialty are required." },
        { status: 400 }
      );
    }

    const { data, error } = await supabase
      .from("doctor_profiles")
      .update({
        full_name: full_name.trim(),
        bmdc_number: bmdc_number.trim(),
        specialty: specialty.trim(),
        qualifications: qualifications?.trim() || null,
        chamber_info: chamber_info || null,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.id)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ doctor: data });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update profile";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

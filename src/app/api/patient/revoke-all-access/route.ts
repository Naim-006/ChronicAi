import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const admin = createAdminClient();

    await Promise.all([
      admin
        .from("access_grants")
        .update({ is_active: false, updated_at: new Date().toISOString() })
        .eq("patient_id", user.id)
        .eq("is_active", true),
      admin
        .from("access_requests")
        .update({ status: "expired" })
        .eq("patient_id", user.id)
        .eq("status", "pending"),
    ]);

    return NextResponse.json({ success: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to revoke access";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { authorizeAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id: doctorProfileId } = await context.params;
    if (!doctorProfileId) {
      return NextResponse.json({ error: "Missing doctor id" }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data: profile } = await admin
      .from("doctor_profiles")
      .select("id, user_id")
      .eq("id", doctorProfileId)
      .maybeSingle();

    const targetUserId = profile?.user_id || doctorProfileId;

    if (auth.via === "session" && auth.userId === targetUserId) {
      return NextResponse.json(
        { error: "Cannot delete your own admin account." },
        { status: 400 }
      );
    }

    await Promise.allSettled([
      admin.from("doctor_profiles").delete().eq("user_id", targetUserId),
      admin.from("accounts").delete().eq("user_id", targetUserId),
    ]);

    const { error: deleteErr } = await admin.auth.admin.deleteUser(targetUserId);
    if (deleteErr) {
      return NextResponse.json({ error: deleteErr.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to delete doctor" },
      { status: 500 }
    );
  }
}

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
    const { id: targetUserId } = await context.params;
    if (!targetUserId) {
      return NextResponse.json({ error: "Missing user id" }, { status: 400 });
    }

    if (auth.via === "session" && auth.userId === targetUserId) {
      return NextResponse.json(
        { error: "Cannot delete your own admin account." },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { data: acct } = await admin
      .from("accounts")
      .select("account_type")
      .eq("user_id", targetUserId)
      .maybeSingle();

    if (acct?.account_type === "admin") {
      return NextResponse.json(
        { error: "Admin accounts cannot be deleted from patient directory." },
        { status: 403 }
      );
    }

    // Remove dependent records and delete auth user completely
    await Promise.allSettled([
      admin.from("health_profiles").delete().eq("user_id", targetUserId),
      admin.from("accounts").delete().eq("user_id", targetUserId),
    ]);

    const { error: deleteErr } = await admin.auth.admin.deleteUser(targetUserId);
    if (deleteErr) {
      return NextResponse.json({ error: deleteErr.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "Failed to delete patient" },
      { status: 500 }
    );
  }
}

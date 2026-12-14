import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authorizeAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const VerifySchema = z.object({
  doctorId: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
  status: z.enum(["verified", "pending", "rejected", "suspended"]).default("verified"),
  rejectionReason: z.string().max(500).optional(),
});

export async function POST(req: NextRequest) {
  try {
    // Accept an admin session (portal) OR the x-admin-secret header (scripts).
    const auth = await authorizeAdmin(req);
    if (!auth.ok) {
      return NextResponse.json(
        { success: false, error: "UNAUTHORIZED_ADMIN_ACTION" },
        { status: 401 }
      );
    }

    const body = await req.json();
    const parseResult = VerifySchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        { success: false, error: "INVALID_PARAMETERS", issues: parseResult.error.flatten() },
        { status: 400 }
      );
    }

    const { doctorId, userId, status, rejectionReason } = parseResult.data;
    if (!doctorId && !userId) {
      return NextResponse.json(
        { success: false, error: "Must provide either doctorId or userId" },
        { status: 400 }
      );
    }

    const now = new Date().toISOString();
    const update: Record<string, any> = {
      verification_status: status,
      reviewed_at: now,
      reviewed_by: auth.via === "session" ? auth.userId ?? null : null,
    };

    if (status === "verified") {
      update.verified_at = now;
      update.is_active = true;
      update.rejection_reason = null;
    } else if (status === "rejected") {
      update.verified_at = null;
      update.is_active = false;
      update.rejection_reason = rejectionReason?.trim() || "Application did not meet verification requirements.";
    } else if (status === "suspended") {
      update.is_active = false;
      update.rejection_reason = rejectionReason?.trim() || null;
    } else {
      // pending
      update.verified_at = null;
      update.is_active = true;
      update.rejection_reason = null;
    }

    const admin = createAdminClient();
    let query = admin.from("doctor_profiles").update(update);
    if (doctorId) {
      query = query.eq("id", doctorId);
    } else if (userId) {
      query = query.eq("user_id", userId);
    }

    const { data, error } = await query.select().single();
    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      message: `Doctor status updated to ${status}`,
      profile: data,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}

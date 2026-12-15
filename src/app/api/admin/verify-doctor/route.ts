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

    if (data?.user_id) {
      const statusMeta: Record<string, { title: string; message: string; severity: string }> = {
        verified: {
          title: "BMDC Verification Approved",
          message: "Your doctor credentials are verified. You now have full access to the Clinical Portal.",
          severity: "info",
        },
        rejected: {
          title: "Application Needs Attention",
          message: update.rejection_reason || "Your BMDC application was rejected. Review feedback and resubmit.",
          severity: "critical",
        },
        suspended: {
          title: "Clinical Account Suspended",
          message: update.rejection_reason || "Your clinical portal access has been suspended by an administrator.",
          severity: "critical",
        },
        pending: {
          title: "Application Under Review",
          message: "Your doctor application has been moved back to pending review.",
          severity: "warning",
        },
      };
      const meta = statusMeta[status];
      if (meta) {
        try {
          await admin.from("clinical_notifications").insert({
            user_id: data.user_id,
            type: "verification_required",
            title: meta.title,
            message: meta.message,
            severity: meta.severity,
            source_trigger: "admin_verify_doctor",
            link_href: status === "verified" ? "/doctor/dashboard" : "/doctor/pending",
            link_label: status === "verified" ? "Open Portal" : "View Status",
            is_read: false,
            is_dismissed: false,
          });
        } catch {
          // Do not block verification update if notification insert fails
        }
      }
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

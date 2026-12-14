import { NextResponse } from "next/server";
import { createClient as createServerClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

/**
 * Lets a rejected doctor account put its own application back into the review
 * queue. It can never self-verify — the service-role write only resets the
 * status to 'pending'.
 */
export async function POST() {
  try {
    const sessionClient = await createServerClient();
    const {
      data: { user },
    } = await sessionClient.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { success: false, error: "You must be signed in." },
        { status: 401 }
      );
    }

    const admin = createAdminClient();

    const { data: profile, error: fetchError } = await admin
      .from("doctor_profiles")
      .select("id, verification_status")
      .eq("user_id", user.id)
      .maybeSingle();

    if (fetchError) {
      return NextResponse.json(
        { success: false, error: fetchError.message },
        { status: 500 }
      );
    }

    if (!profile) {
      return NextResponse.json(
        { success: false, error: "No doctor application found for this account." },
        { status: 404 }
      );
    }

    if (profile.verification_status !== "rejected") {
      return NextResponse.json(
        {
          success: false,
          error:
            profile.verification_status === "suspended"
              ? "Suspended accounts cannot resubmit. Please contact support."
              : "Only rejected applications can be resubmitted.",
        },
        { status: 400 }
      );
    }

    const { error: updateError } = await admin
      .from("doctor_profiles")
      .update({
        verification_status: "pending",
        rejection_reason: null,
        reviewed_at: null,
        reviewed_by: null,
        verified_at: null,
        is_active: true,
      })
      .eq("id", profile.id);

    if (updateError) {
      return NextResponse.json(
        { success: false, error: updateError.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, status: "pending" });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}

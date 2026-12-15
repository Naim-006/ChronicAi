import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/api-auth";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, userId: claimedUserId, medicationId, scheduledTime, notes } = body;

    if (!medicationId) {
      return NextResponse.json(
        { success: false, message: "Missing medicationId" },
        { status: 400 }
      );
    }

    const auth = await requireUser(req, claimedUserId);
    if (!auth.ok) return auth.response;
    const { supabase, userId } = auth;

    // Logs may only be attached to the caller's own medication.
    const { data: medication } = await supabase
      .from("medications")
      .select("id")
      .eq("id", medicationId)
      .eq("user_id", userId)
      .maybeSingle();
    if (!medication) {
      return NextResponse.json({ success: false, message: "Medication not found" }, { status: 404 });
    }

    const now = new Date();
    // 24-hour cutoff window for today's logs to handle timezone differences
    const cutoff24h = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
    const todayIso = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();

    if (action === "untake") {
      // Delete today's taken/adherence logs for this medication
      const { error } = await supabase
        .from("medication_logs")
        .delete()
        .eq("user_id", userId)
        .eq("medication_id", medicationId)
        .or(`created_at.gte.${todayIso},recorded_time.gte.${todayIso},created_at.gte.${cutoff24h}`);

      if (error) {
        console.error("Error untaking medication log:", error);
        return NextResponse.json(
          { success: false, message: error.message },
          { status: 500 }
        );
      }

      return NextResponse.json({
        success: true,
        action: "untake",
        message: "Medication untaken successfully",
      });
    }

    // Default action: "take"
    // Delete any existing/conflicting logs for this medication today to guarantee single authoritative state
    await supabase
      .from("medication_logs")
      .delete()
      .eq("user_id", userId)
      .eq("medication_id", medicationId)
      .or(`created_at.gte.${todayIso},recorded_time.gte.${todayIso},created_at.gte.${cutoff24h}`);

    // Insert fresh authoritative taken log
    const { data: inserted, error: insertError } = await supabase
      .from("medication_logs")
      .insert({
        user_id: userId,
        medication_id: medicationId,
        scheduled_time: scheduledTime || now.toISOString(),
        recorded_time: now.toISOString(),
        status: "taken",
        notes: notes || undefined,
      })
      .select()
      .single();

    if (insertError) {
      return NextResponse.json(
        { success: false, message: insertError.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      action: "take",
      log: inserted,
    });
  } catch (err: any) {
    console.error("Medication log API error:", err);
    return NextResponse.json(
      { success: false, message: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/api-auth";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { id, userId, updates } = body;

    if (!id || !updates) {
      return NextResponse.json(
        { success: false, message: "Missing id or updates payload" },
        { status: 400 }
      );
    }

    const auth = await requireUser(req, userId);
    if (!auth.ok) return auth.response;

    const allowedFields = [
      "name",
      "generic_name",
      "strength",
      "dosage",
      "frequency",
      "route",
      "instructions",
      "start_date",
      "end_date",
      "prescribing_doctor",
      "related_condition",
      "status",
    ];

    const sanitizedUpdates: Record<string, any> = {};
    for (const key of allowedFields) {
      if (updates[key] !== undefined) {
        sanitizedUpdates[key] = updates[key];
      }
    }

    const { data, error } = await auth.supabase
      .from("medications")
      .update(sanitizedUpdates)
      .eq("id", id)
      .eq("user_id", auth.userId)
      .select()
      .maybeSingle();

    if (error) {
      console.error("Failed to update medication via admin route:", error);
      return NextResponse.json(
        { success: false, message: error.message },
        { status: 500 }
      );
    }

    if (!data) {
      return NextResponse.json({ success: false, message: "Medication not found" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      medication: data,
    });
  } catch (err: any) {
    console.error("Medication update route error:", err);
    return NextResponse.json(
      { success: false, message: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}

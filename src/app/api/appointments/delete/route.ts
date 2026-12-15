import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/api-auth";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { appointmentId, id, userId } = body;
    const targetId = appointmentId || id;

    if (!targetId) {
      return NextResponse.json(
        { success: false, error: "Missing appointmentId or id" },
        { status: 400 }
      );
    }

    const auth = await requireUser(req, userId);
    if (!auth.ok) return auth.response;

    const { data, error } = await auth.supabase
      .from("appointments")
      .delete()
      .eq("id", targetId)
      .eq("user_id", auth.userId)
      .select("id");

    if (error) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 }
      );
    }

    if (!data?.length) {
      return NextResponse.json({ success: false, error: "Appointment not found" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      message: "Appointment deleted successfully",
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Unknown error" },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/api-auth";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      documentId,
      id,
      userId,
      file_name,
      category,
      document_date,
      facility_name,
      doctor_name,
      summary,
      tags,
      status,
    } = body;

    const targetId = documentId || id;
    if (!targetId) {
      return NextResponse.json({ success: false, error: "Missing documentId or id" }, { status: 400 });
    }

    const auth = await requireUser(req, userId);
    if (!auth.ok) return auth.response;

    const updatePayload: Record<string, any> = {};
    if (file_name !== undefined) updatePayload.file_name = file_name.trim();
    if (category !== undefined) updatePayload.category = category;
    if (document_date !== undefined) updatePayload.document_date = document_date;
    if (facility_name !== undefined) updatePayload.facility_name = facility_name?.trim() || null;
    if (doctor_name !== undefined) updatePayload.doctor_name = doctor_name?.trim() || null;
    if (summary !== undefined) updatePayload.summary = summary?.trim() || null;
    if (tags !== undefined) updatePayload.tags = tags;
    if (status !== undefined) updatePayload.status = status;

    const { data, error } = await auth.supabase
      .from("medical_documents")
      .update(updatePayload)
      .eq("id", targetId)
      .eq("user_id", auth.userId)
      .select()
      .maybeSingle();

    if (error) {
      console.error("Document update DB error:", error);
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    if (!data) {
      return NextResponse.json({ success: false, error: "Document not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, document: data });
  } catch (err: any) {
    console.error("Document update error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to update document" },
      { status: 500 }
    );
  }
}

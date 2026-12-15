import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/api-auth";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { documentId, id, userId } = body;
    const targetId = documentId || id;

    if (!targetId) {
      return NextResponse.json({ success: false, error: "Missing documentId or id" }, { status: 400 });
    }

    const auth = await requireUser(req, userId);
    if (!auth.ok) return auth.response;
    const { supabase, userId: ownerId } = auth;

    // 1. Fetch document record to get file_path if stored in bucket
    const { data: docData } = await supabase
      .from("medical_documents")
      .select("id, file_path, user_id")
      .eq("id", targetId)
      .eq("user_id", ownerId)
      .maybeSingle();

    // Same answer for "missing" and "someone else's", so ids cannot be probed.
    if (!docData) {
      return NextResponse.json({ success: false, error: "Document not found" }, { status: 404 });
    }

    // 2. Cascade delete associated child records
    await Promise.allSettled([
      // Clean up extracted records
      supabase.from("extracted_records").delete().eq("document_id", targetId).eq("user_id", ownerId),
      // Clean up document embeddings
      supabase.from("document_embeddings").delete().eq("document_id", targetId).eq("user_id", ownerId),
      // Clean up health metrics generated from this document
      supabase.from("health_metrics").delete().eq("document_id", targetId).eq("user_id", ownerId),
      // Clean up timeline events if referenced
      supabase.from("timeline_events").delete().eq("document_id", targetId).eq("user_id", ownerId),
      // Remove file from storage bucket if file_path exists
      docData.file_path
        ? supabase.storage.from("medical-records").remove([docData.file_path])
        : Promise.resolve(),
    ]);

    // 3. Delete the medical_documents record
    const { error: delError } = await supabase
      .from("medical_documents")
      .delete()
      .eq("id", targetId)
      .eq("user_id", ownerId);

    if (delError) {
      console.error("Error deleting document record:", delError);
      return NextResponse.json({ success: false, error: delError.message }, { status: 500 });
    }

    return NextResponse.json({ success: true, message: "Document deleted successfully" });
  } catch (err: any) {
    console.error("Document delete error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Failed to delete document" },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { authorizeAdmin } from "@/lib/admin-auth";
import { ensureLegalBucket, getLegalDocUrls, LEGAL_BUCKET, LegalDocType } from "@/lib/legal-docs";

function isValidType(value: unknown): value is LegalDocType {
  return value === "terms" || value === "privacy";
}

export async function GET(req: NextRequest) {
  const auth = await authorizeAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const docs = await getLegalDocUrls();
  return NextResponse.json(docs);
}

export async function POST(req: NextRequest) {
  const auth = await authorizeAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const type = formData.get("type");
    const file = formData.get("file");

    if (!isValidType(type)) {
      return NextResponse.json({ error: "Invalid document type" }, { status: 400 });
    }
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: "File is required" }, { status: 400 });
    }

    const supabase = await ensureLegalBucket();

    // Remove any existing file in that folder first so only one active file exists
    const { data: existing } = await supabase.storage.from(LEGAL_BUCKET).list(type);
    if (existing && existing.length > 0) {
      const paths = existing.map((f: { name: string }) => `${type}/${f.name}`);
      await supabase.storage.from(LEGAL_BUCKET).remove(paths);
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `${type}/${safeName}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const { error: uploadError } = await supabase.storage
      .from(LEGAL_BUCKET)
      .upload(path, buffer, {
        contentType: file.type || "application/octet-stream",
        upsert: true,
      });

    if (uploadError) {
      return NextResponse.json({ error: uploadError.message }, { status: 500 });
    }

    const docs = await getLegalDocUrls();
    return NextResponse.json(docs);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Upload failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await authorizeAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { type } = await req.json();
    if (!isValidType(type)) {
      return NextResponse.json({ error: "Invalid document type" }, { status: 400 });
    }

    const supabase = await ensureLegalBucket();
    const { data: existing } = await supabase.storage.from(LEGAL_BUCKET).list(type);
    if (existing && existing.length > 0) {
      const paths = existing.map((f: { name: string }) => `${type}/${f.name}`);
      const { error: removeError } = await supabase.storage.from(LEGAL_BUCKET).remove(paths);
      if (removeError) {
        return NextResponse.json({ error: removeError.message }, { status: 500 });
      }
    }

    const docs = await getLegalDocUrls();
    return NextResponse.json(docs);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Delete failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

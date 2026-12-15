import { NextRequest, NextResponse } from "next/server";
import { authorizeAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/admin";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const body = await req.json();

    const updatePayload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    const fields = [
      "name",
      "alternate_name",
      "specialty",
      "city",
      "primary_hospital",
      "address",
      "phone",
      "fee",
      "bmdc_number",
    ];

    for (const field of fields) {
      if (field in body) {
        updatePayload[field] =
          typeof body[field] === "string" ? body[field].trim() || null : body[field];
      }
    }

    if (!updatePayload.name || !updatePayload.specialty) {
      return NextResponse.json(
        { error: "Name and specialty are required." },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { data, error } = await admin
      .from("directory_doctors")
      .update(updatePayload)
      .eq("id", id)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ doctor: data });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to update doctor";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeAdmin(req);
  if (!auth.ok) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const admin = createAdminClient();
    const { error } = await admin.from("directory_doctors").delete().eq("id", id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to delete doctor";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

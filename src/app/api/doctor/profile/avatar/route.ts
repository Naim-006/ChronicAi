import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const AVATAR_BUCKET = "avatars";

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: "Image file is required" }, { status: 400 });
    }

    const admin = createAdminClient();
    const { data: buckets } = await admin.storage.listBuckets();
    const exists = (buckets || []).some((b: { name: string }) => b.name === AVATAR_BUCKET);
    if (!exists) {
      await admin.storage.createBucket(AVATAR_BUCKET, {
        public: true,
        fileSizeLimit: 5 * 1024 * 1024,
      });
    }

    const ext = file.name.split(".").pop()?.toLowerCase() || "png";
    const path = `doctors/${user.id}-${Date.now()}.${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());

    const { error: uploadError } = await admin.storage
      .from(AVATAR_BUCKET)
      .upload(path, buffer, {
        contentType: file.type || "image/png",
        upsert: true,
      });

    if (uploadError) {
      return NextResponse.json({ error: uploadError.message }, { status: 500 });
    }

    const { data: urlData } = admin.storage.from(AVATAR_BUCKET).getPublicUrl(path);
    const avatarUrl = urlData.publicUrl;

    await admin.auth.admin.updateUserById(user.id, {
      user_metadata: { ...user.user_metadata, avatar_url: avatarUrl },
    });

    await admin
      .from("profiles")
      .update({ avatar_url: avatarUrl, updated_at: new Date().toISOString() })
      .eq("id", user.id);

    return NextResponse.json({ avatarUrl });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to upload avatar";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

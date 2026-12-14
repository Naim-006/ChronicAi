import { createAdminClient } from "@/lib/supabase/admin";

export const LEGAL_BUCKET = "legal-docs";
export type LegalDocType = "terms" | "privacy";

export async function ensureLegalBucket() {
  const supabase = createAdminClient();
  const { data: buckets } = await supabase.storage.listBuckets();
  const exists = (buckets || []).some((b: { name: string }) => b.name === LEGAL_BUCKET);
  if (!exists) {
    await supabase.storage.createBucket(LEGAL_BUCKET, {
      public: true,
      fileSizeLimit: 10 * 1024 * 1024, // 10MB
    });
  }
  return supabase;
}

export async function getLegalDocUrls(): Promise<{
  termsUrl: string | null;
  privacyUrl: string | null;
  termsName: string | null;
  privacyName: string | null;
}> {
  try {
    const supabase = await ensureLegalBucket();
    const [{ data: termsFiles }, { data: privacyFiles }] = await Promise.all([
      supabase.storage.from(LEGAL_BUCKET).list("terms", { limit: 1 }),
      supabase.storage.from(LEGAL_BUCKET).list("privacy", { limit: 1 }),
    ]);

    const termsFile = termsFiles?.[0];
    const privacyFile = privacyFiles?.[0];

    const termsUrl = termsFile
      ? supabase.storage.from(LEGAL_BUCKET).getPublicUrl(`terms/${termsFile.name}`).data.publicUrl
      : null;
    const privacyUrl = privacyFile
      ? supabase.storage.from(LEGAL_BUCKET).getPublicUrl(`privacy/${privacyFile.name}`).data.publicUrl
      : null;

    return {
      termsUrl,
      privacyUrl,
      termsName: termsFile?.name ?? null,
      privacyName: privacyFile?.name ?? null,
    };
  } catch {
    return { termsUrl: null, privacyUrl: null, termsName: null, privacyName: null };
  }
}

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { scrapeAndSaveDoctors, scrapeCustomWebUrl } from "@/lib/bd-doctors-scraper";

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));

    if (typeof body.customUrl === "string" && body.customUrl.trim()) {
      const result = await scrapeCustomWebUrl(body.customUrl.trim());
      return NextResponse.json(result);
    }

    const offset = Number(body.offset ?? 0);
    const limit = Math.min(100, Math.max(1, Number(body.limit ?? 25)));
    const onlyNew = Boolean(body.onlyNew);

    const result = await scrapeAndSaveDoctors({ offset, limit, concurrency: 5, onlyNew });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Sync failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

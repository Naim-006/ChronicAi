import { NextRequest, NextResponse } from "next/server";
import { authorizeAdmin } from "@/lib/admin-auth";
import { scrapeAndSaveDoctors, scrapeCustomWebUrl } from "@/lib/bd-doctors-scraper";

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeAdmin(req);
    if (!auth.ok) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));

    if (typeof body.customUrl === "string" && body.customUrl.trim()) {
      const maxPages = Math.min(30, Math.max(1, Number(body.maxPages ?? 10)));
      const result = await scrapeCustomWebUrl(body.customUrl.trim(), { maxPages, maxDoctors: 150 });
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

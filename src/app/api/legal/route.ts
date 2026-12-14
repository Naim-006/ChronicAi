import { NextResponse } from "next/server";
import { getLegalDocUrls } from "@/lib/legal-docs";

export async function GET() {
  const docs = await getLegalDocUrls();
  return NextResponse.json(docs);
}

import { NextResponse } from "next/server";
import { getSessionUser, isAdminEmail } from "@/lib/admin-auth";

export const runtime = "nodejs";

export async function GET() {
  const user = await getSessionUser();
  if (!user || !isAdminEmail(user.email)) {
    return NextResponse.json({ admin: false }, { status: 401 });
  }
  return NextResponse.json({ admin: true, email: user.email, userId: user.id });
}

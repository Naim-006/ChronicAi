import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Admin portal access is controlled by an email allowlist (env: ADMIN_EMAILS)
 * plus an optional shared secret (env: ADMIN_SECRET_KEY) for scripting.
 *
 * These helpers are server-only. Never import them into a client component.
 */

const FALLBACK_ADMIN_EMAILS = ["mrnaim.cse@gmail.com", "admin@chronic.com"];

export function getAdminEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS || "";
  const list = raw
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  return list.length > 0 ? list : FALLBACK_ADMIN_EMAILS.map((e) => e.toLowerCase());
}

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return getAdminEmails().includes(email.trim().toLowerCase());
}

export function hasValidAdminSecret(req: NextRequest): boolean {
  const expected =
    process.env.ADMIN_SECRET_KEY ||
    (process.env.NODE_ENV !== "production" ? "dev-admin-secret" : "");
  if (!expected) return false;
  const provided = req.headers.get("x-admin-secret");
  return !!provided && provided === expected;
}

export async function getSessionUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user as { id: string; email?: string | null } | null;
}

export type AdminAuthResult =
  | { ok: true; via: "secret" | "session"; email?: string | null; userId?: string }
  | { ok: false };

/**
 * Accept either a valid x-admin-secret header or a signed-in Supabase session
 * whose email is on the admin allowlist.
 */
export async function authorizeAdmin(req: NextRequest): Promise<AdminAuthResult> {
  if (hasValidAdminSecret(req)) {
    return { ok: true, via: "secret" };
  }

  const user = await getSessionUser();
  if (user && isAdminEmail(user.email)) {
    return { ok: true, via: "session", email: user.email, userId: user.id };
  }

  return { ok: false };
}

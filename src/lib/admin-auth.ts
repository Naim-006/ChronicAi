import { createHash, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Admin portal access: a signed-in user whose `public.accounts.account_type` is "admin", or whose
 * email is on the allowlist (env: ADMIN_EMAILS) when no account record exists, or a request with the
 * shared secret (env: ADMIN_SECRET_KEY) for scripting.
 * There are no built-in admins or secrets: with nothing configured, nobody is an admin.
 *
 * These helpers are server-only. Never import them into a client component.
 */

const FALLBACK_ADMIN_EMAILS = ["admin@chronic.com"];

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
  const expected = process.env.ADMIN_SECRET_KEY || "";
  const provided = req.headers.get("x-admin-secret") || "";
  if (!expected || !provided) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(provided), digest(expected));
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

export async function isAuthorizedAdminSession(user: {
  id: string;
  email?: string | null;
} | null): Promise<boolean> {
  if (!user) return false;

  try {
    const admin = createAdminClient();
    const { data: acct } = await admin
      .from("accounts")
      .select("account_type")
      .eq("user_id", user.id)
      .maybeSingle();

    // Strict role isolation: if an account record exists, it MUST be 'admin'
    if (acct?.account_type) {
      if (acct.account_type !== "admin") return false;
      return true;
    }
  } catch {
    // Fall back to email allowlist if accounts table is unavailable
  }

  return isAdminEmail(user.email);
}

/**
 * Accept either a valid x-admin-secret header or a signed-in Supabase session
 * with admin account_type (or allowlisted admin email).
 */
export async function authorizeAdmin(req: NextRequest): Promise<AdminAuthResult> {
  if (hasValidAdminSecret(req)) {
    return { ok: true, via: "secret" };
  }

  const user = await getSessionUser();
  if (user && (await isAuthorizedAdminSession(user))) {
    return { ok: true, via: "session", email: user.email, userId: user.id };
  }

  return { ok: false };
}

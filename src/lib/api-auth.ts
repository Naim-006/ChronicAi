import { NextResponse, type NextRequest } from "next/server";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient as createCookieClient } from "@/lib/supabase/server";

/**
 * Authentication for Route Handlers. Server-only: never import into a client component.
 *
 * The caller's identity always comes from a token verified by Supabase Auth, never
 * from a user id in the body, query string or a custom header.
 */

export type ApiAuthResult =
  | {
      ok: true;
      userId: string;
      /** The verified token, for calling the FastAPI backend as this user. */
      accessToken: string;
      /** Acts as the caller: Row Level Security applies and auth.uid() is set. */
      supabase: any;
    }
  | { ok: false; response: NextResponse };

function fail(status: number, error: string, message: string): ApiAuthResult {
  return {
    ok: false,
    response: NextResponse.json({ success: false, error, message }, { status }),
  };
}

/**
 * Requires a signed-in user, via `Authorization: Bearer <token>` or the session cookie.
 *
 * Pass `claimedUserId` when the request also names a user, so that a mismatch is
 * rejected instead of silently acting on the caller's own data.
 */
export async function requireUser(
  req: NextRequest,
  claimedUserId?: unknown
): Promise<ApiAuthResult> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  if (!url || !anonKey || url.includes("placeholder")) {
    return fail(503, "AUTH_NOT_CONFIGURED", "Sign-in is not configured on this server.");
  }

  const authHeader = req.headers.get("authorization");
  let supabase: any;
  let userId: string | undefined;
  let accessToken = "";

  if (authHeader) {
    const token = authHeader.match(/^Bearer\s+(\S+)$/i)?.[1];
    if (token) {
      supabase = createSupabaseClient(url, anonKey, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      });
      const { data } = await supabase.auth.getUser(token);
      userId = data?.user?.id;
      accessToken = token;
    }
  } else {
    supabase = await createCookieClient();
    const { data } = await supabase.auth.getUser();
    userId = data?.user?.id;
    // getUser() has verified this session above.
    if (userId) accessToken = (await supabase.auth.getSession()).data.session?.access_token || "";
  }

  if (!userId) {
    return fail(401, "NOT_AUTHENTICATED", "Please sign in to continue.");
  }
  if (claimedUserId && claimedUserId !== userId) {
    return fail(403, "FORBIDDEN", "You can only access your own data.");
  }

  return { ok: true, userId, accessToken, supabase };
}

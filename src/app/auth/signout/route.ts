import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Server-side sign out + redirect in a single request.
 *
 * Used by the "create a doctor account" action on a patient account: the
 * patient must finish their current session before the signup form is
 * reachable, and doing this server-side avoids a client-side redirect race.
 */
export async function GET(request: Request) {
  const { origin, searchParams } = new URL(request.url);
  const requestedNext = searchParams.get("next") || "/login";
  const next =
    requestedNext.startsWith("/") && !requestedNext.startsWith("//")
      ? requestedNext
      : "/login";

  const supabase = await createClient();
  await supabase.auth.signOut();

  return NextResponse.redirect(`${origin}${next}`);
}

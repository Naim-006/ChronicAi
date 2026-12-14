import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

function safeNext(value: string | null): string | null {
  if (!value) return null;
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  return value;
}

function redirectTo(request: Request, origin: string, path: string) {
  const forwardedHost = request.headers.get("x-forwarded-host");
  const isLocalEnv = process.env.NODE_ENV === "development";
  if (isLocalEnv) return NextResponse.redirect(`${origin}${path}`);
  if (forwardedHost) return NextResponse.redirect(`https://${forwardedHost}${path}`);
  return NextResponse.redirect(`${origin}${path}`);
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const requestedNext =
    safeNext(searchParams.get("redirectTo")) || safeNext(searchParams.get("next"));

  // Supabase can return OAuth/provider errors as query params (no code).
  const oauthError =
    searchParams.get("error_description") || searchParams.get("error");
  if (oauthError) {
    const message = /already|exists|registered/i.test(oauthError)
      ? "account_exists"
      : "oauth_failed";
    return NextResponse.redirect(`${origin}/login?error=${message}`);
  }

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=oauth_failed`);
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data?.user) {
    return NextResponse.redirect(`${origin}/login?error=oauth_failed`);
  }

  const userId = data.user.id;

  // Resolve account type so we never land a doctor in the patient area (or vice versa).
  let accountType: "patient" | "doctor" | null = null;
  let doctor: { verification_status: string; is_active: boolean } | null = null;

  try {
    const { data: acct } = await supabase
      .from("accounts")
      .select("account_type")
      .eq("user_id", userId)
      .maybeSingle();
    if (acct?.account_type === "doctor" || acct?.account_type === "patient") {
      accountType = acct.account_type;
    }
  } catch {
    // accounts table may not exist yet
  }

  try {
    const { data: dp } = await supabase
      .from("doctor_profiles")
      .select("verification_status, is_active")
      .eq("user_id", userId)
      .maybeSingle();
    doctor = (dp as any) ?? null;
  } catch {
    // doctor tables may not exist yet
  }

  if (!accountType) {
    accountType = doctor ? "doctor" : "patient";
  }

  // Compute the correct destination for this account.
  let destination: string;
  if (accountType === "doctor") {
    if (doctor?.verification_status === "verified" && doctor.is_active) {
      destination = "/doctor/dashboard";
    } else if (!doctor) {
      destination = "/doctor/register";
    } else {
      destination = "/doctor/pending";
    }
  } else {
    destination = "/dashboard";
  }

  // Honour the requested next path only when it matches the account's role.
  if (requestedNext) {
    const wantsDoctor = requestedNext.startsWith("/doctor");
    const wantsAdmin = requestedNext.startsWith("/admin");
    if (accountType === "doctor" && wantsDoctor) destination = requestedNext;
    if (accountType === "patient" && !wantsDoctor && !wantsAdmin) destination = requestedNext;
    if (wantsAdmin) destination = requestedNext; // admin layout enforces access
  }

  // If someone signed in with Google but this email belongs to a doctor account,
  // route them to the doctor portal (Google is fine for sign-in; it's just not a doctor signup path).
  return redirectTo(request, origin, destination);
}

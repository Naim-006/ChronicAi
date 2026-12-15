import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAdminEmail } from "@/lib/admin-auth";
import { getRegistrationSettings } from "@/lib/registration-settings";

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
  const portalParam = searchParams.get("portal");
  const isDoctorPortal =
    portalParam === "doctor" || (requestedNext?.startsWith("/doctor") ?? false);

  const loginErrorUrl = (errCode: string) =>
    isDoctorPortal
      ? `${origin}/login?redirectTo=${encodeURIComponent("/doctor/dashboard")}&error=${errCode}`
      : `${origin}/login?error=${errCode}`;

  // Supabase can return OAuth/provider errors as query params (no code).
  const oauthError =
    searchParams.get("error_description") || searchParams.get("error");
  if (oauthError) {
    const message = /already|exists|registered/i.test(oauthError)
      ? "account_exists"
      : "oauth_failed";
    return NextResponse.redirect(loginErrorUrl(message));
  }

  if (!code) {
    return NextResponse.redirect(loginErrorUrl("oauth_failed"));
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data?.user) {
    return NextResponse.redirect(loginErrorUrl("oauth_failed"));
  }

  const userId = data.user.id;
  const createdAtMs = data.user.created_at ? new Date(data.user.created_at).getTime() : 0;
  const isNewUser = createdAtMs > 0 && Date.now() - createdAtMs < 2 * 60 * 1000;

  // Resolve account type so we never land a doctor in the patient area (or vice versa).
  let accountType: "patient" | "doctor" | "admin" | null = null;
  let doctor: { verification_status: string; is_active: boolean } | null = null;

  try {
    const { data: acct } = await supabase
      .from("accounts")
      .select("account_type")
      .eq("user_id", userId)
      .maybeSingle();
    if (
      acct?.account_type === "doctor" ||
      acct?.account_type === "patient" ||
      acct?.account_type === "admin"
    ) {
      accountType = acct.account_type;
    }
  } catch {
    // accounts table may not exist yet
  }

  // Block admin accounts from signing in through patient/doctor Google OAuth.
  if (accountType === "admin" || isAdminEmail(data.user.email)) {
    await supabase.auth.signOut();
    return NextResponse.redirect(loginErrorUrl("wrong_portal"));
  }

  // Enforce admin pause on new patient or doctor registrations
  if (isNewUser) {
    const regSettings = await getRegistrationSettings();
    if (!isDoctorPortal && regSettings.patientRegistrationPaused) {
      try {
        const adminClient = createAdminClient();
        await adminClient.auth.admin.deleteUser(userId);
      } catch {}
      await supabase.auth.signOut();
      return NextResponse.redirect(loginErrorUrl("registration_paused"));
    }
    if (isDoctorPortal && regSettings.doctorRegistrationPaused) {
      try {
        const adminClient = createAdminClient();
        await adminClient.auth.admin.deleteUser(userId);
      } catch {}
      await supabase.auth.signOut();
      return NextResponse.redirect(loginErrorUrl("doctor_registration_paused"));
    }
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

  // If signing up/in with Google for the first time from the Doctor portal,
  // promote this brand-new account to `doctor` so BMDC registration succeeds.
  if (isDoctorPortal && accountType !== "doctor" && !doctor && isNewUser) {
    try {
      const adminClient = createAdminClient();
      await adminClient
        .from("accounts")
        .upsert({ user_id: userId, account_type: "doctor" }, { onConflict: "user_id" });
      await adminClient.auth.admin.updateUserById(userId, {
        user_metadata: {
          ...(data.user.user_metadata ?? {}),
          account_type: "doctor",
        },
      });
      accountType = "doctor";
    } catch {
      await supabase.auth.signOut();
      return NextResponse.redirect(loginErrorUrl("oauth_failed"));
    }
  }

  if (!accountType) {
    accountType = doctor ? "doctor" : "patient";
  }

  // Strict portal isolation: prevent patient accounts from entering doctor portal and vice versa.
  if (isDoctorPortal && accountType !== "doctor") {
    await supabase.auth.signOut();
    return NextResponse.redirect(loginErrorUrl("wrong_portal"));
  }
  if (!isDoctorPortal && accountType !== "patient") {
    await supabase.auth.signOut();
    return NextResponse.redirect(loginErrorUrl("wrong_portal"));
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

  return redirectTo(request, origin, destination);
}

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createClient as createServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

function getAdminClient() {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
}

const RegisterSchema = z.object({
  userId: z.string().uuid("Invalid user ID"),
  fullName: z.string().min(2, "Full name is required").max(100),
  bmdcNumber: z
    .string()
    .min(3, "BMDC registration number is required")
    .max(50)
    .regex(/^[A-Za-z0-9\-\/]+$/, "Invalid BMDC registration format"),
  specialty: z.string().min(2, "Specialty is required").max(100),
  qualifications: z.string().max(255).optional(),
  chamberInfo: z
    .object({
      clinic_name: z.string().optional(),
      room: z.string().optional(),
      visiting_hours: z.string().optional(),
      phone: z.string().optional(),
      address: z.string().optional(),
    })
    .optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parseResult = RegisterSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(
        {
          success: false,
          error: "VALIDATION_ERROR",
          issues: parseResult.error.flatten(),
        },
        { status: 400 }
      );
    }

    const { userId, fullName, bmdcNumber, specialty, qualifications, chamberInfo } =
      parseResult.data;

    // Only the signed-in user may register their own doctor profile.
    const sessionClient = await createServerClient();
    const {
      data: { user: sessionUser },
    } = await sessionClient.auth.getUser();
    if (!sessionUser || sessionUser.id !== userId) {
      return NextResponse.json(
        { success: false, error: "You can only register a doctor profile for your own account." },
        { status: 403 }
      );
    }

    // Account-type gate: only doctor accounts may apply.
    try {
      const { data: account } = await sessionClient
        .from("accounts")
        .select("account_type")
        .eq("user_id", userId)
        .maybeSingle();
      if (account && account.account_type !== "doctor") {
        return NextResponse.json(
          {
            success: false,
            error:
              "doctor_account_required: patient accounts cannot apply as doctors. Create a separate doctor account.",
          },
          { status: 403 }
        );
      }
    } catch {
      // If the account-roles migration has not run yet, the DB trigger still enforces this.
    }

    const supabase = getAdminClient();

    // Check if already registered
    const { data: existing } = await supabase
      .from("doctor_profiles")
      .select("id, verification_status")
      .eq("user_id", userId)
      .maybeSingle();

    if (existing) {
      return NextResponse.json({
        success: true,
        message: "Doctor profile already registered",
        profile: existing,
      });
    }

    // Insert new doctor profile. Note: trigger guard_doctor_profile ensures verification_status starts as 'pending'.
    const { data: newProfile, error: insertError } = await supabase
      .from("doctor_profiles")
      .insert({
        user_id: userId,
        full_name: fullName,
        bmdc_number: bmdcNumber.toUpperCase().trim(),
        specialty,
        qualifications: qualifications || null,
        chamber_info: chamberInfo || {},
        verification_status: "pending",
        is_active: true,
      })
      .select()
      .single();

    if (insertError) {
      return NextResponse.json(
        { success: false, error: insertError.message },
        { status: 500 }
      );
    }

    try {
      const { data: admins } = await supabase
        .from("accounts")
        .select("user_id")
        .eq("account_type", "admin");
      if (admins && admins.length > 0) {
        await supabase.from("clinical_notifications").insert(
          admins.map((a: { user_id: string }) => ({
            user_id: a.user_id,
            type: "verification_required",
            title: "New Doctor BMDC Application",
            message: `${fullName} (${specialty}, BMDC: ${bmdcNumber.toUpperCase().trim()}) submitted credentials for review.`,
            severity: "warning",
            source_trigger: "doctor_register",
            link_href: "/admin",
            link_label: "Review Application",
            is_read: false,
            is_dismissed: false,
          }))
        );
      }
    } catch {
      // Do not fail registration if admin notification insert fails
    }

    return NextResponse.json({
      success: true,
      profile: newProfile,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}

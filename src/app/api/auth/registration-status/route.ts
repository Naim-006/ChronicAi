import { NextResponse } from "next/server";
import { getRegistrationSettings } from "@/lib/registration-settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const settings = await getRegistrationSettings();
  return NextResponse.json({
    patientRegistrationPaused: settings.patientRegistrationPaused,
    doctorRegistrationPaused: settings.doctorRegistrationPaused,
  });
}

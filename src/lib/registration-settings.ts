import { createAdminClient } from "@/lib/supabase/admin";
import { ensureLegalBucket, LEGAL_BUCKET } from "@/lib/legal-docs";

const SETTINGS_PATH = "system/registration-settings.json";

export interface RegistrationSettings {
  patientRegistrationPaused: boolean;
  doctorRegistrationPaused: boolean;
  updatedAt?: string;
}

export async function getRegistrationSettings(): Promise<RegistrationSettings> {
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.storage
      .from(LEGAL_BUCKET)
      .download(SETTINGS_PATH);
    if (error || !data) {
      return { patientRegistrationPaused: false, doctorRegistrationPaused: false };
    }
    const text = await data.text();
    const parsed = JSON.parse(text);
    return {
      patientRegistrationPaused: Boolean(parsed?.patientRegistrationPaused),
      doctorRegistrationPaused: Boolean(parsed?.doctorRegistrationPaused),
      updatedAt: parsed?.updatedAt,
    };
  } catch {
    return { patientRegistrationPaused: false, doctorRegistrationPaused: false };
  }
}

export async function updateRegistrationSettings(
  patch: Partial<Pick<RegistrationSettings, "patientRegistrationPaused" | "doctorRegistrationPaused">>
): Promise<RegistrationSettings> {
  await ensureLegalBucket();
  const current = await getRegistrationSettings();
  const admin = createAdminClient();
  const payload: RegistrationSettings = {
    patientRegistrationPaused:
      patch.patientRegistrationPaused ?? current.patientRegistrationPaused,
    doctorRegistrationPaused:
      patch.doctorRegistrationPaused ?? current.doctorRegistrationPaused,
    updatedAt: new Date().toISOString(),
  };

  const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
  const { error } = await admin.storage
    .from(LEGAL_BUCKET)
    .upload(SETTINGS_PATH, blob, { upsert: true, contentType: "application/json" });

  if (error) {
    throw new Error(error.message);
  }
  return payload;
}

export async function setPatientRegistrationPaused(paused: boolean): Promise<RegistrationSettings> {
  return updateRegistrationSettings({ patientRegistrationPaused: paused });
}

"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Loader2,
  Save,
  ShieldCheck,
  Stethoscope,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/context/AuthContext";

export default function DoctorProfilePage() {
  const { user, profile, doctorProfile, refreshDoctorProfile, refreshProfile } = useAuth();
  const [fullName, setFullName] = useState("");
  const [bmdcNumber, setBmdcNumber] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [qualifications, setQualifications] = useState("");
  const [chamberName, setChamberName] = useState("");
  const [chamberAddress, setChamberAddress] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const currentAvatar =
    profile?.avatar_url || (user?.user_metadata?.avatar_url as string) || null;

  async function handleAvatarUpload(file: File | undefined) {
    if (!file) return;
    setError(null);
    setMessage(null);
    setUploadingAvatar(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/doctor/profile/avatar", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Failed to upload profile picture");
        return;
      }
      await refreshProfile();
      setMessage("Profile picture updated.");
    } catch {
      setError("Failed to upload profile picture.");
    } finally {
      setUploadingAvatar(false);
    }
  }

  useEffect(() => {
    if (doctorProfile) {
      setFullName(doctorProfile.full_name || "");
      setBmdcNumber(doctorProfile.bmdc_number || "");
      setSpecialty(doctorProfile.specialty || "");
      setQualifications(doctorProfile.qualifications || "");
      const chamber = (doctorProfile.chamber_info as Record<string, string> | null) || {};
      setChamberName(chamber.name || chamber.clinic_name || "");
      setChamberAddress(chamber.address || "");
    }
  }, [doctorProfile]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/doctor/profile/update", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName,
          bmdc_number: bmdcNumber,
          specialty,
          qualifications,
          chamber_info: {
            name: chamberName.trim() || undefined,
            address: chamberAddress.trim() || undefined,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Failed to update profile");
        return;
      }
      await refreshDoctorProfile();
      setMessage("Doctor profile and BMDC credentials updated.");
    } catch {
      setError("Failed to update profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="rounded-3xl border border-slate-200/80 bg-white/90 p-5 shadow-xs backdrop-blur-md dark:border-white/[0.08] dark:bg-slate-900/70 sm:p-6">
        <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white sm:text-2xl">
          Doctor Profile &amp; Credentials
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
          Manage your practitioner identity, BMDC registration, qualifications, and chamber details.
        </p>
      </div>

      <Card className="overflow-hidden rounded-3xl border-slate-200/80 bg-white/95 shadow-xs dark:border-white/[0.08] dark:bg-slate-900/70">
        <CardHeader className="border-b border-slate-100 pb-5 dark:border-white/[0.06]">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-4">
              <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm">
                {currentAvatar ? (
                  <img src={currentAvatar} alt="Doctor avatar" className="h-full w-full object-cover" />
                ) : (
                  <Stethoscope className="h-7 w-7" />
                )}
              </span>
              <div>
                <CardTitle className="font-display text-base font-bold">
                  {fullName || "Practitioner Information"}
                </CardTitle>
                <CardDescription className="mt-1 flex items-center gap-1.5 text-xs">
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold capitalize text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-950/60 dark:text-emerald-300">
                    <ShieldCheck className="h-3 w-3" />
                    {doctorProfile?.verification_status || "verified"}
                  </span>
                </CardDescription>
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:bg-slate-100 dark:border-white/10 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
              {uploadingAvatar ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Camera className="h-3.5 w-3.5" />
              )}
              <span>{uploadingAvatar ? "Uploading…" : "Update Photo"}</span>
              <input
                type="file"
                accept="image/*"
                disabled={uploadingAvatar}
                className="hidden"
                onChange={(e) => {
                  handleAvatarUpload(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        </CardHeader>

        <CardContent className="pt-6">
          <form onSubmit={handleSave} className="space-y-6">
            <div className="space-y-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Identity &amp; BMDC Registration
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Full Name
                  </label>
                  <Input
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Dr. Jane Doe"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    BMDC Registration Number
                  </label>
                  <Input
                    value={bmdcNumber}
                    onChange={(e) => setBmdcNumber(e.target.value)}
                    placeholder="A-12345"
                    required
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Specialty
                  </label>
                  <Input
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    placeholder="Internal Medicine"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Qualifications / Certificates
                  </label>
                  <Input
                    value={qualifications}
                    onChange={(e) => setQualifications(e.target.value)}
                    placeholder="MBBS, FCPS (Medicine)"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-4 border-t border-slate-100 pt-5 dark:border-white/[0.06]">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Practice &amp; Chamber Details
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Clinic / Chamber Name
                  </label>
                  <Input
                    value={chamberName}
                    onChange={(e) => setChamberName(e.target.value)}
                    placeholder="City Medical Center"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Chamber Address
                  </label>
                  <Input
                    value={chamberAddress}
                    onChange={(e) => setChamberAddress(e.target.value)}
                    placeholder="Dhaka, Bangladesh"
                  />
                </div>
              </div>
            </div>

            {error && (
              <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {message && (
              <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{message}</span>
              </div>
            )}

            <div className="flex justify-end">
              <Button
                type="submit"
                disabled={saving}
                className="cursor-pointer rounded-xl bg-emerald-600 px-5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                {saving ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Saving…
                  </>
                ) : (
                  <>
                    <Save className="mr-2 h-4 w-4" />
                    Save Changes
                  </>
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

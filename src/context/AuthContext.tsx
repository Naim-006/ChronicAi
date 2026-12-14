"use client";

import React, { createContext, useContext, useEffect, useState, useMemo } from "react";
import { User, Session } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { HealthProfile } from "@/types/medical";
import { getHealthProfile } from "@/lib/supabase/services/profile";
import {
  AccountType,
  DoctorProfile,
  DoctorVerificationStatus,
  ClinicStaff,
} from "@/types/doctor-portal";
import { getDoctorProfile, getClinicStaff } from "@/lib/supabase/services/doctor";

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: HealthProfile | null;
  isLoading: boolean;
  isConfigured: boolean;
  effectiveUserId: string;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;

  // Account / role model
  accountType: AccountType | null;
  isPatient: boolean;

  // Doctor Portal additions
  roles: string[];
  doctorProfile: DoctorProfile | null;
  doctorStatus: DoctorVerificationStatus | null;
  clinics: ClinicStaff[];
  isDoctor: boolean;
  isPendingDoctor: boolean;
  isRejectedDoctor: boolean;
  isSuspendedDoctor: boolean;
  hasDoctorApplication: boolean;
  isAssistant: boolean;
  refreshDoctorProfile: () => Promise<void>;
  refreshAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<HealthProfile | null>(null);
  const [accountType, setAccountType] = useState<AccountType | null>(null);
  const [doctorProfile, setDoctorProfile] = useState<DoctorProfile | null>(null);
  const [clinics, setClinics] = useState<ClinicStaff[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const isConfigured = isSupabaseConfigured();

  // If user is logged in, use their real Supabase auth uuid; otherwise empty string
  const effectiveUserId = user?.id || "";

  const loadUserProfile = async (userId: string) => {
    if (!userId) {
      setProfile(null);
      return;
    }
    try {
      const p = await getHealthProfile(userId);
      setProfile(p);
    } catch {
      setProfile(null);
    }
  };

  /**
   * Read the authoritative account type from public.accounts.
   * Falls back to inferring from an existing doctor profile while the
   * account-roles migration has not been applied yet.
   */
  const fetchAccountType = async (userId: string): Promise<AccountType> => {
    if (!userId || !isConfigured) return "patient";
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("accounts")
        .select("account_type")
        .eq("user_id", userId)
        .maybeSingle();
      if (!error && data?.account_type) {
        return data.account_type as AccountType;
      }
    } catch {
      // accounts table may not exist yet — fall through
    }

    // Backward-compatible fallback
    const dp = await getDoctorProfile(userId);
    return dp ? "doctor" : "patient";
  };

  const loadDoctorData = async (userId: string) => {
    if (!userId) {
      setDoctorProfile(null);
      setClinics([]);
      return;
    }
    try {
      const [dp, cl] = await Promise.all([
        getDoctorProfile(userId),
        getClinicStaff(userId),
      ]);
      setDoctorProfile(dp);
      setClinics(cl || []);
    } catch {
      setDoctorProfile(null);
      setClinics([]);
    }
  };

  const hydrateAccount = async (currentUserId: string) => {
    const [acct] = await Promise.all([
      fetchAccountType(currentUserId),
      loadDoctorData(currentUserId),
    ]);
    setAccountType(acct);

    // Patients own a health profile. Doctors do not.
    if (acct === "patient") {
      await loadUserProfile(currentUserId);
    } else {
      setProfile(null);
    }
  };

  useEffect(() => {
    if (!isConfigured) {
      setUser(null);
      setSession(null);
      setProfile(null);
      setAccountType(null);
      setDoctorProfile(null);
      setClinics([]);
      setIsLoading(false);
      return;
    }

    const supabase = createClient();

    // Check active session
    supabase.auth.getSession().then(({ data: { session } }: any) => {
      setSession(session);
      const currentUser = session?.user ?? null;
      setUser(currentUser);
      if (currentUser) {
        hydrateAccount(currentUser.id).finally(() => {
          setIsLoading(false);
        });
      } else {
        setProfile(null);
        setAccountType(null);
        setDoctorProfile(null);
        setClinics([]);
        setIsLoading(false);
      }
    });

    // Listen to auth state changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event: any, session: any) => {
      setSession(session);
      const currentUser = session?.user ?? null;
      setUser(currentUser);
      if (currentUser) {
        hydrateAccount(currentUser.id).finally(() => setIsLoading(false));
      } else {
        setProfile(null);
        setAccountType(null);
        setDoctorProfile(null);
        setClinics([]);
        setIsLoading(false);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isConfigured]);

  // Realtime profile listener
  useEffect(() => {
    if (!isConfigured || !user?.id) return;
    const supabase = createClient();
    const profileChannel = supabase
      .channel(`realtime_auth_profile_${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "health_profiles",
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          if (accountType === "patient") loadUserProfile(user.id);
        }
      )
      .subscribe();

    const doctorChannel = supabase
      .channel(`realtime_doctor_profile_${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "doctor_profiles",
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          loadDoctorData(user.id);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(profileChannel);
      supabase.removeChannel(doctorChannel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isConfigured, user?.id, accountType]);

  const signOut = async () => {
    if (isConfigured) {
      const supabase = createClient();
      await supabase.auth.signOut();
    }
    setUser(null);
    setSession(null);
    setProfile(null);
    setAccountType(null);
    setDoctorProfile(null);
    setClinics([]);
    router.push("/login");
    router.refresh();
  };

  const refreshProfile = async () => {
    if (effectiveUserId) {
      await loadUserProfile(effectiveUserId);
    }
  };

  const refreshDoctorProfile = async () => {
    if (effectiveUserId) {
      await loadDoctorData(effectiveUserId);
    }
  };

  const refreshAccount = async () => {
    if (effectiveUserId) {
      await hydrateAccount(effectiveUserId);
    }
  };

  const doctorStatus = useMemo<DoctorVerificationStatus | null>(
    () => doctorProfile?.verification_status ?? null,
    [doctorProfile]
  );

  const resolvedAccountType = accountType;

  // A doctor is ONLY a doctor when the account is a doctor account AND the
  // profile has been approved (verified) and is active.
  const isDoctor = useMemo(() => {
    return !!(
      resolvedAccountType === "doctor" &&
      doctorProfile &&
      doctorProfile.verification_status === "verified" &&
      doctorProfile.is_active
    );
  }, [resolvedAccountType, doctorProfile]);

  const isPendingDoctor = useMemo(() => {
    return !!(
      resolvedAccountType === "doctor" &&
      doctorProfile &&
      doctorProfile.verification_status === "pending"
    );
  }, [resolvedAccountType, doctorProfile]);

  const isRejectedDoctor = useMemo(() => {
    return !!(
      resolvedAccountType === "doctor" &&
      doctorProfile &&
      doctorProfile.verification_status === "rejected"
    );
  }, [resolvedAccountType, doctorProfile]);

  const isSuspendedDoctor = useMemo(() => {
    return !!(
      resolvedAccountType === "doctor" &&
      doctorProfile &&
      doctorProfile.verification_status === "suspended"
    );
  }, [resolvedAccountType, doctorProfile]);

  const hasDoctorApplication = useMemo(() => {
    return !!(resolvedAccountType === "doctor" && doctorProfile);
  }, [resolvedAccountType, doctorProfile]);

  const isPatient = resolvedAccountType === "patient";

  const isAssistant = useMemo(() => {
    return clinics.some(
      (c) => c.is_active && (c.role === "assistant" || c.role === "admin")
    );
  }, [clinics]);

  const roles = useMemo(() => {
    // Doctor accounts are a separate role; they are never patients.
    if (resolvedAccountType === "doctor") {
      return isDoctor ? ["doctor"] : [];
    }
    const r = ["patient"];
    if (isAssistant) r.push("assistant");
    return r;
  }, [resolvedAccountType, isDoctor, isAssistant]);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        isLoading,
        isConfigured,
        effectiveUserId,
        signOut,
        refreshProfile,

        // Account / role model
        accountType,
        isPatient,

        // Doctor Portal additions
        roles,
        doctorProfile,
        doctorStatus,
        clinics,
        isDoctor,
        isPendingDoctor,
        isRejectedDoctor,
        isSuspendedDoctor,
        hasDoctorApplication,
        isAssistant,
        refreshDoctorProfile,
        refreshAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

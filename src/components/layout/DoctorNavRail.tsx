"use client";

import React from "react";
import {
  BadgeCheck,
  Calendar,
  FileText,
  FolderHeart,
  Home,
  Settings,
  Users,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { PortalGlassSidebar } from "./PortalGlassSidebar";

export function DoctorNavRail() {
  const { user, profile, doctorProfile, isDoctor, signOut } = useAuth();

  const doctorName =
    doctorProfile?.full_name ||
    profile?.full_name ||
    user?.user_metadata?.full_name ||
    "Doctor";
  const doctorSpecialty = doctorProfile?.specialty || "General Physician";

  const initials = doctorName
    .replace(/^Dr\.\s+/i, "")
    .split(" ")
    .map((n: string) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const currentAvatar =
    profile?.avatar_url ||
    (user?.user_metadata?.avatar_url as string) ||
    null;

  return (
    <PortalGlassSidebar
      portalBadge="CLINICAL"
      homeHref="/doctor/dashboard"
      activePortal="doctor"
      layoutIdPrefix="clinical-pulse"
      navGroups={[
        [
          { name: "Doctor Dashboard", href: "/doctor/dashboard", icon: Home },
          { name: "Live Queue", href: "/doctor/queue", icon: Users, badge: "Live" },
        ],
        [
          { name: "Patients", href: "/doctor/patients", icon: FolderHeart },
          { name: "Prescriptions", href: "/doctor/consultations", icon: FileText },
          { name: "Follow-ups", href: "/doctor/follow-ups", icon: Calendar },
        ],
      ]}
      showPortalSwitch={true}
      userName={doctorName}
      userSubtitle={doctorSpecialty}
      userInitials={initials || "DR"}
      avatarUrl={currentAvatar}
      verified={Boolean(isDoctor)}
      popoverItems={[
        { name: "Account Settings", href: "/settings", icon: Settings },
        {
          name: "BMDC & Credentials",
          href: "/doctor/profile",
          icon: BadgeCheck,
          iconClassName: "text-emerald-500",
        },
      ]}
      onSignOut={signOut}
    />
  );
}
